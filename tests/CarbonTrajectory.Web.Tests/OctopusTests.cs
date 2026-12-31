using System.Net;
using System.Net.Http.Json;
using CarbonTrajectory.Core;
using Xunit;

namespace CarbonTrajectory.Web.Tests;

public class OctopusTests
{
    private static OctopusRequest Request(string gasUnit = "skip", int month = 3, int months = 1) => new()
    {
        Account = "A-TEST",
        ApiKey = "fake",
        EndMonth = new DateOnly(2025, month, 1),
        Months = months,
        GasUnit = gasUnit,
        CalorificValue = gasUnit == "m3" ? 39.2m : null
    };

    private const string Account = """
        {"properties":[
          {"moved_out_at":"2020-01-01T00:00:00Z"},
          {"electricity_meter_points":[
            {"mpan":"123","is_export":false,"meters":[{"serial_number":"E1"}]},
            {"mpan":"456","is_export":true,"meters":[{"serial_number":"E2"}]}],
           "gas_meter_points":[{"mprn":"789","meters":[{"serial_number":"G1"}]}]}
        ]}
        """;

    private static object[] Readings(DateTimeOffset start, int count, decimal usage = 1) =>
        Enumerable.Range(0, count).Select(i => new
        {
            interval_start = start.AddMinutes(i * 30),
            interval_end = start.AddMinutes((i + 1) * 30),
            consumption = usage
        }).ToArray();

    private static HttpResponseMessage Page(object[] results, string? next = null) =>
        new(HttpStatusCode.OK) { Content = JsonContent.Create(new { results, next }) };

    private sealed class Handler(Func<Uri, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage message, CancellationToken cancellation)
        {
            Assert.Equal("Basic ZmFrZTo=", message.Headers.Authorization?.ToString());
            var uri = message.RequestUri!;
            Assert.Equal("octopus.test", uri.Host);
            Assert.DoesNotContain("fake", uri.ToString());
            if (uri.AbsolutePath == "/v1/accounts/A-TEST/")
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Account) });
            Assert.DoesNotContain("E2", uri.AbsolutePath);
            return Task.FromResult(respond(uri));
        }
    }

    private static OctopusClient Client(Func<Uri, HttpResponseMessage> respond) =>
        new(new HttpClient(new Handler(respond)) { BaseAddress = new Uri("https://octopus.test/v1/") });

    [Theory]
    [InlineData(3, "2025-03-01T00:00:00Z", "2025-03-31T23:00:00Z", 1486)]
    [InlineData(10, "2025-09-30T23:00:00Z", "2025-11-01T00:00:00Z", 1490)]
    public async Task PaginatesAcrossClockChangeWithoutFollowingExternalLinks(int month, string start, string end, int count)
    {
        var readings = Readings(DateTimeOffset.Parse(start), count);
        var client = Client(uri =>
        {
            Assert.Equal("/v1/electricity-meter-points/123/meters/E1/consumption/", uri.AbsolutePath);
            Assert.Contains("period_from=" + start[..19], uri.Query);
            Assert.Contains("period_to=" + end[..19], uri.Query);
            return uri.Query.Contains("&page=1") ? Page(readings[..100], "https://untrusted.test/") : Page(readings[100..]);
        });
        var row = Assert.Single(await client.Preview(Request(month: month), default));
        Assert.Equal(count, row.Electricity);
        Assert.Null(row.Gas);
    }

    [Theory]
    [InlineData("kWh")]
    [InlineData("m3")]
    public async Task PreservesZeroAndConvertsOnlyVolume(string unit)
    {
        var start = DateTimeOffset.Parse("2025-03-01T00:00:00Z");
        var client = Client(uri => Page(Readings(start, 1486, uri.AbsolutePath.Contains("/gas-") ? .01m : 0)));
        var request = Request(unit);
        var row = Assert.Single(await client.Preview(request, default));
        Assert.Equal(0, row.Electricity);
        Assert.Equal(unit == "m3" ? 14.86m * 1.02264m * 39.2m / 3.6m : 14.86m, row.Gas);
        var statement = Statement.Calculate(new(row.Month, row.Electricity, row.Gas,
            GasCalorificValue: request.CalorificValue));
        Assert.False(statement.Lines[0].Estimated);
        Assert.Equal(unit == "m3", statement.Lines[1].Estimated);
    }

    [Fact]
    public async Task SeparatesSummerMonthsAtLocalMidnightAndSkipsOnlyIncompleteFuel()
    {
        var start = DateTimeOffset.Parse("2025-04-30T23:00:00Z");
        var may = Readings(start, 31 * 48, .1m);
        var june = Readings(start.AddDays(31), 30 * 48, .2m);
        var client = Client(uri => uri.AbsolutePath.Contains("/gas-")
            ? Page([..may, ..june[1..]]) : Page([..may, ..june]));
        var rows = await client.Preview(Request("kWh", 6, 2), default);
        Assert.Equal(new DateOnly(2025, 5, 1), rows[0].Month);
        Assert.Equal(148.8m, rows[0].Electricity);
        Assert.Equal(148.8m, rows[0].Gas);
        Assert.Equal(288m, rows[1].Electricity);
        Assert.Null(rows[1].Gas);
        Assert.Equal(new OctopusCoverage("partial", 287.8m, 1439, 1440), rows[1].GasCoverage);
    }

    [Fact]
    public async Task MissingOrOverlappingReadingsAreNotMonthlyTotals()
    {
        var readings = Readings(DateTimeOffset.Parse("2025-03-01T00:00:00Z"), 1486);
        var conflict = Readings(DateTimeOffset.Parse("2025-03-01T00:00:00Z"), 1, 5);
        var client = Client(uri => uri.AbsolutePath.Contains("/gas-") ? Page(readings[1..]) : Page([..readings, ..conflict]));
        var row = Assert.Single(await client.Preview(Request("kWh"), default));
        Assert.Null(row.Electricity);
        Assert.Null(row.Gas);
        Assert.Equal("overlap", row.ElectricityCoverage.Status);
        Assert.Equal(new OctopusCoverage("partial", 1485, 1485, 1486), row.GasCoverage);
    }

    [Fact]
    public async Task IdenticalPageBoundaryRepeatIsCountedOnce()
    {
        var readings = Readings(DateTimeOffset.Parse("2025-03-01T00:00:00Z"), 1486);
        var client = Client(uri => uri.Query.Contains("&page=1")
            ? Page(readings[..100], "next") : Page(readings[99..]));
        var row = Assert.Single(await client.Preview(Request(), default));
        Assert.Equal(1486, row.Electricity);
        Assert.Equal("skipped", row.GasCoverage.Status);
    }

    [Fact]
    public async Task EmptySupplyRetriesDailyAndFlagsAggregatesForReview()
    {
        var start = DateTimeOffset.Parse("2025-02-01T00:00:00Z");
        var days = Enumerable.Range(0, 28).Select(i => new
        {
            interval_start = start.AddDays(i),
            interval_end = start.AddDays(i + 1),
            consumption = 2m
        }).ToArray();
        var client = Client(uri => uri.Query.Contains("group_by=day") && uri.AbsolutePath.Contains("/gas-")
            ? Page(days) : Page([]));
        var row = Assert.Single(await client.Preview(Request("kWh", 2), default));
        Assert.Equal("empty", row.ElectricityCoverage.Status);
        Assert.Equal(new OctopusCoverage("aggregate", 56, 1344, 1344), row.GasCoverage);
        Assert.Null(row.Gas);
    }

    [Fact]
    public async Task PartialZeroIsVisibleAndGasVolumeIsConvertedWithoutFillingGaps()
    {
        var start = DateTimeOffset.Parse("2025-03-01T00:00:00Z");
        var client = Client(uri => Page(Readings(start, 2, uri.AbsolutePath.Contains("/gas-") ? .5m : 0)));
        var row = Assert.Single(await client.Preview(Request("m3"), default));
        Assert.Equal(new OctopusCoverage("partial", 0, 2, 1486), row.ElectricityCoverage);
        Assert.Equal(new OctopusCoverage("partial", 1.02264m * 39.2m / 3.6m, 2, 1486), row.GasCoverage);
    }

    [Fact]
    public async Task InvalidGasUnitRejectedBeforeSendingCredentials()
    {
        var client = Client(_ => throw new InvalidOperationException());
        await Assert.ThrowsAsync<OctopusException>(() => client.Preview(Request("unknown"), default));
    }

    [Fact]
    public async Task AccessFailureDoesNotExposeAccountOrResponse()
    {
        var client = Client(_ => new(HttpStatusCode.Unauthorized) { Content = new StringContent("private") });
        var error = await Assert.ThrowsAsync<OctopusException>(() => client.Preview(Request(), default));
        Assert.DoesNotContain("private", error.Message);
        Assert.DoesNotContain("A-TEST", error.Message);
    }
}
