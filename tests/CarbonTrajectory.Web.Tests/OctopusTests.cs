using System.Net;
using System.Net.Http.Json;
using CarbonTrajectory.Core;
using Xunit;

namespace CarbonTrajectory.Web.Tests;

public class OctopusTests
{
    private static OctopusRequest Request(string gasUnit = "skip", int month = 3, int months = 1,
        string payment = "DIRECT_DEBIT", bool allHistory = false) => new()
    {
        Account = "A-TEST",
        ApiKey = "fake",
        EndMonth = new DateOnly(2025, month, 1),
        Months = months,
        AllHistory = allHistory,
        GasUnit = gasUnit,
        PaymentMethod = payment,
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

    private const string PricedAccount = """
        {"properties":[{"electricity_meter_points":[
          {"mpan":"123","meters":[{"serial_number":"E1"}],"agreements":[
            {"tariff_code":"E-1R-VAR-22-11-01-A","valid_from":"2024-04-01T00:00:00Z","valid_to":null}]}],
          "gas_meter_points":[
          {"mprn":"789","meters":[{"serial_number":"G1"}],"agreements":[
            {"tariff_code":"G-1R-TRACKER-A","valid_from":"2024-05-01T00:00:00Z","valid_to":null}]}]}]}
        """;

    private static object Rate(decimal pence, string? method = null, string from = "2024-01-01T00:00:00Z",
        string? to = null) => new { value_inc_vat = pence, payment_method = method, valid_from = from, valid_to = to };

    private sealed class Handler(Func<Uri, HttpResponseMessage> respond, string account) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage message, CancellationToken cancellation)
        {
            var uri = message.RequestUri!;
            Assert.Equal("octopus.test", uri.Host);
            Assert.DoesNotContain("fake", uri.ToString());
            if (uri.AbsolutePath.StartsWith("/v1/products/"))
                Assert.Null(message.Headers.Authorization);
            else
                Assert.Equal("Basic ZmFrZTo=", message.Headers.Authorization?.ToString());
            if (uri.AbsolutePath == "/v1/accounts/A-TEST/")
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(account) });
            Assert.DoesNotContain("E2", uri.AbsolutePath);
            return Task.FromResult(respond(uri));
        }
    }

    private static OctopusClient Client(Func<Uri, HttpResponseMessage> respond, string account = Account) =>
        new(new HttpClient(new Handler(respond, account)) { BaseAddress = new Uri("https://octopus.test/v1/") });

    [Theory]
    [InlineData("DIRECT_DEBIT")]
    [InlineData("NON_DIRECT_DEBIT")]
    public async Task UsesVatInclusivePoundsForPaymentMethodAndGas(string method)
    {
        var client = Client(uri => uri.AbsolutePath switch
        {
            "/v1/products/VAR-22-11-01/electricity-tariffs/E-1R-VAR-22-11-01-A/standard-unit-rates/" =>
                Page([Rate(25.57485m, "DIRECT_DEBIT"), Rate(26.315625m, "NON_DIRECT_DEBIT")]),
            "/v1/products/TRACKER/gas-tariffs/G-1R-TRACKER-A/standard-unit-rates/" => Page([Rate(6.25968m)]),
            _ => Page(Readings(DateTimeOffset.Parse("2025-03-01T00:00:00Z"), 1486))
        }, PricedAccount);
        var row = Assert.Single(await client.Preview(Request("m3", payment: method), default));
        Assert.Equal(method == "DIRECT_DEBIT" ? .2557485m : .26315625m, row.ElectricityCoverage.UnitPrice);
        Assert.Equal(.0625968m, row.GasCoverage.UnitPrice);
        Assert.False(row.GasCoverage.Weighted);
    }

    [Fact]
    public async Task WeightsVariablePricesByConsumptionAcrossPagesIncludingNegativeSlots()
    {
        const string change = "2025-03-01T00:30:00Z";
        var start = DateTimeOffset.Parse(change);
        var client = Client(uri =>
        {
            if (uri.AbsolutePath.EndsWith("/consumption/"))
                return Page([..Readings(start.AddMinutes(-30), 1, 1), ..Readings(start, 1, 3)]);
            Assert.DoesNotContain("order_by", uri.Query);
            return uri.Query.Contains("&page=1")
                ? Page([Rate(30, from: change)], "https://untrusted.test/")
                : Page([Rate(-10, to: change)]);
        }, PricedAccount);
        var row = Assert.Single(await client.Preview(Request(), default));
        Assert.Equal(new OctopusCoverage("partial", 4, 2, 1486, .20m, true), row.ElectricityCoverage with { Gaps = null });
        Assert.Equal(new OctopusGap(start.AddMinutes(30), DateTimeOffset.Parse("2025-03-31T23:00Z")),
            Assert.Single(row.ElectricityCoverage.Gaps!));
    }

    [Fact]
    public async Task ClipsPublishedPricesToAgreementDatesAndHonoursZeroRate()
    {
        var account = PricedAccount.Replace("\"valid_to\":null", """
            "valid_to":"2025-03-16T00:00:00Z"},
            {"tariff_code":"E-1R-NEW-A","valid_from":"2025-03-16T00:00:00Z","valid_to":null
            """);
        var client = Client(uri => uri.AbsolutePath.EndsWith("/consumption/")
            ? Page(Readings(DateTimeOffset.Parse("2025-03-15T23:30:00Z"), 2))
            : Page([Rate(uri.AbsolutePath.Contains("/NEW/") ? 0 : 40)]), account);
        var result = await client.Preview(Request(month: 4, months: 2), default);
        Assert.Equal(.20m, result[0].ElectricityCoverage.UnitPrice);
        Assert.Equal("empty", result[1].ElectricityCoverage.Status);
        Assert.Equal(0m, result[1].ElectricityCoverage.UnitPrice);
    }

    [Theory]
    [InlineData("failure")]
    [InlineData("gap")]
    [InlineData("conflict")]
    [InlineData("split")]
    public async Task KeepsUsageWhenNoReliableRateIsAvailable(string problem)
    {
        const string change = "2025-03-01T00:30:00Z";
        var client = Client(uri =>
        {
            if (uri.AbsolutePath.EndsWith("/consumption/"))
                return Page([new { consumption = 12, interval_start = "2025-03-01T00:00:00Z",
                    interval_end = "2025-03-02T00:00:00Z" }]);
            return problem switch
            {
                "failure" => new(HttpStatusCode.NotFound),
                "gap" => Page([Rate(25, to: change)]),
                "conflict" => Page([Rate(25), Rate(30)]),
                _ => Page([Rate(25, to: change), Rate(30, from: change)])
            };
        }, PricedAccount);
        var row = Assert.Single(await client.Preview(Request(), default));
        Assert.Equal(12m, row.ElectricityCoverage.Kwh);
        Assert.Null(row.ElectricityCoverage.UnitPrice);
    }

    [Theory]
    [InlineData("skip", "E-1R-")]
    [InlineData("DIRECT_DEBIT", "E-2R-")]
    public async Task DoesNotFetchSkippedOrDualRegisterPrices(string payment, string prefix)
    {
        var client = Client(uri =>
        {
            Assert.EndsWith("/consumption/", uri.AbsolutePath);
            return Page(Readings(DateTimeOffset.Parse("2025-03-01T00:00:00Z"), 1));
        }, PricedAccount.Replace("E-1R-", prefix));
        var row = Assert.Single(await client.Preview(Request(payment: payment), default));
        Assert.Null(row.ElectricityCoverage.UnitPrice);
    }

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
        var client = Client(uri =>
        {
            if (uri.Query.Contains("period_from=2025-04-30T23:00:00Z"))
            {
                Assert.Contains("period_to=2025-05-31T23:00:00Z", uri.Query);
                return Page([..may, june[0]]);
            }
            Assert.Contains("period_from=2025-05-31T23:00:00Z", uri.Query);
            return uri.AbsolutePath.Contains("/gas-") ? Page(june[1..]) : Page(june);
        });
        var rows = await client.Preview(Request("kWh", 6, 2), default);
        Assert.Equal(new DateOnly(2025, 5, 1), rows[0].Month);
        Assert.Equal(148.8m, rows[0].Electricity);
        Assert.Equal(148.8m, rows[0].Gas);
        Assert.Equal(288m, rows[1].Electricity);
        Assert.Null(rows[1].Gas);
        Assert.Equal(new OctopusCoverage("partial", 287.8m, 1439, 1440), rows[1].GasCoverage with { Gaps = null });
        Assert.Equal(new OctopusGap(start.AddDays(31), start.AddDays(31).AddMinutes(30)),
            Assert.Single(rows[1].GasCoverage.Gaps!));
    }

    [Fact]
    public async Task AnnualImportUsesSinglePageMonthsAndHandlesUnorderedReadings()
    {
        var calls = 0;
        var client = Client(uri =>
        {
            var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
            var start = DateTimeOffset.Parse(query["period_from"]!);
            var end = DateTimeOffset.Parse(query["period_to"]!);
            var slots = (int)((end - start).TotalMinutes / 30);
            Assert.InRange(slots, 28 * 48, 1490);
            Assert.Equal("1500", query["page_size"]);
            Assert.Equal("1", query["page"]);
            calls++;
            return Page(Readings(start, slots, .1m).Reverse().ToArray());
        });
        var rows = await client.Preview(Request("kWh", 12, 12), default);
        Assert.Equal(24, calls);
        Assert.Equal(1752m, rows.Sum(r => r.Electricity));
        Assert.Equal(1752m, rows.Sum(r => r.Gas));
        Assert.All(rows, row => Assert.Null(row.ElectricityCoverage.Gaps));
    }

    [Theory]
    [InlineData(24)]
    [InlineData(36)]
    [InlineData(60)]
    public async Task HistoricalPeriodsIncludeEveryMonthAndKeepGaps(int months)
    {
        var client = Client(uri =>
        {
            var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
            var start = DateTimeOffset.Parse(query["period_from"]!);
            var end = DateTimeOffset.Parse(query["period_to"]!);
            if (start == DateTimeOffset.Parse("2024-02-01T00:00:00Z")) return Page([]);
            return Page(Readings(start, (int)((end - start).TotalMinutes / 30), .1m));
        });
        var rows = await client.Preview(Request(month: 12, months: months), default);
        Assert.Equal(months, rows.Length);
        Assert.Equal(new DateOnly(2026 - months / 12, 1, 1), rows.First().Month);
        Assert.Equal("empty", rows[^23].ElectricityCoverage.Status);
        Assert.Equal(148.8m, rows.Last().Electricity);
        Assert.Equal(149m, rows[^15].Electricity);
    }

    [Fact]
    public async Task OlderDailyMonthStaysUnverifiedBesideACompleteMonth()
    {
        var client = Client(uri =>
        {
            var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
            var start = DateTimeOffset.Parse(query["period_from"]!);
            if (start.Month == 3)
            {
                Assert.Null(query["group_by"]);
                return Page(Readings(start, 1486));
            }
            if (query["group_by"] != "day") return Page([]);
            return Page(Enumerable.Range(0, 28).Select(i => new
            {
                interval_start = start.AddDays(i),
                interval_end = start.AddDays(i + 1),
                consumption = 1m
            }).ToArray());
        });
        var rows = await client.Preview(Request(months: 2), default);
        Assert.Equal("aggregate", rows[0].ElectricityCoverage.Status);
        Assert.Equal(28, rows[0].ElectricityCoverage.Kwh);
        Assert.Equal("complete", rows[1].ElectricityCoverage.Status);
    }

    [Fact]
    public async Task AllHistoryUsesEarliestSelectedSupplyInLondonTime()
    {
        var client = Client(uri =>
        {
            var gas = uri.AbsolutePath.Contains("/gas-");
            var start = DateTimeOffset.Parse(gas ? "2023-07-31T23:00:00Z" : "2025-03-01T00:00:00Z");
            if (uri.Query.Contains("order_by=period"))
            {
                Assert.Contains("page_size=1", uri.Query);
                return Page(Readings(start, 1), "more");
            }
            return Page(Readings(start, 1));
        });
        var rows = await client.Preview(Request("kWh", allHistory: true), default);
        Assert.Equal(20, rows.Length);
        Assert.Equal(new DateOnly(2023, 8, 1), rows[0].Month);
        Assert.Equal("partial", rows[0].GasCoverage.Status);
        Assert.Equal("empty", rows[0].ElectricityCoverage.Status);
        Assert.Single(await client.Preview(Request(allHistory: true), default));
        await Assert.ThrowsAsync<OctopusException>(() => client.Preview(Request(months: 61), default));
    }

    [Fact]
    public async Task GroupsConsecutiveGapsAndDistinguishesRepeatedHour()
    {
        var start = DateTimeOffset.Parse("2025-09-30T23:00:00Z");
        var readings = Readings(start, 1490);
        var first = DateTimeOffset.Parse("2025-10-26T01:00:00+01:00");
        var slot = (int)((first - start).TotalMinutes / 30);
        var client = Client(_ => Page([..readings[..slot], ..readings[(slot + 2)..^1]]));
        var row = Assert.Single(await client.Preview(Request(month: 10), default));
        Assert.Equal(1487, row.ElectricityCoverage.Covered);
        Assert.Collection(row.ElectricityCoverage.Gaps!,
            gap => Assert.Equal(new OctopusGap(first, first.AddHours(1)), gap),
            gap => Assert.Equal(new OctopusGap(start.AddMinutes(1489 * 30), start.AddMinutes(1490 * 30)), gap));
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
        Assert.Equal(new OctopusCoverage("partial", 1485, 1485, 1486), row.GasCoverage with { Gaps = null });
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
        Assert.Equal(new OctopusCoverage("partial", 0, 2, 1486), row.ElectricityCoverage with { Gaps = null });
        Assert.Equal(new OctopusCoverage("partial", 1.02264m * 39.2m / 3.6m, 2, 1486), row.GasCoverage with { Gaps = null });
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
