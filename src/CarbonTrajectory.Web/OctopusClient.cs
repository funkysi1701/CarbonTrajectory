using System.Net;
using System.Text;
using System.Text.Json;

namespace CarbonTrajectory.Web;

public sealed class OctopusRequest
{
    public required string Account { get; init; }
    public required string ApiKey { get; init; }
    public DateOnly EndMonth { get; init; }
    public int Months { get; init; }
    public required string GasUnit { get; init; }
    public decimal? CalorificValue { get; init; }
    public string PaymentMethod { get; init; } = "DIRECT_DEBIT";
}

public sealed record OctopusGap(DateTimeOffset From, DateTimeOffset Until);
public sealed record OctopusCoverage(string Status, decimal? Kwh = null, int Covered = 0, int Expected = 0,
    decimal? UnitPrice = null, bool Weighted = false, OctopusGap[]? Gaps = null);
public sealed record OctopusMonth(DateOnly Month, OctopusCoverage ElectricityCoverage, OctopusCoverage GasCoverage)
{
    // Older previews automatically select any numeric total. Keep partials out of those fields.
    public decimal? Electricity => ElectricityCoverage.Status == "complete" ? ElectricityCoverage.Kwh : null;
    public decimal? Gas => GasCoverage.Status == "complete" ? GasCoverage.Kwh : null;
}
public sealed class OctopusException(string message) : Exception(message);

public sealed partial class OctopusClient(HttpClient http)
{
    private static readonly TimeZoneInfo London = TimeZoneInfo.FindSystemTimeZoneById("Europe/London");
    private static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };

    private sealed record Account(Property[] Properties);
    private sealed record Property(DateTimeOffset? MovedInAt, DateTimeOffset? MovedOutAt,
        Point[]? ElectricityMeterPoints, Point[]? GasMeterPoints);
    private sealed record Point(string? Mpan, string? Mprn, bool IsExport, Meter[]? Meters, Agreement[]? Agreements);
    private sealed record Meter(string SerialNumber);
    private sealed record Page<T>(string? Next, T[] Results);
    private sealed record Reading(DateTimeOffset IntervalStart, DateTimeOffset IntervalEnd, decimal? Consumption);
    private sealed record MeterData(string Status, Reading[] Readings, Agreement[]? Agreements = null);

    private static DateTimeOffset Start(DateOnly month) =>
        TimeZoneInfo.ConvertTimeToUtc(month.ToDateTime(TimeOnly.MinValue), London);

    public async Task<OctopusMonth[]> Preview(OctopusRequest request, CancellationToken cancellation)
    {
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, London).DateTime);
        if (request.EndMonth.Day != 1 || request.EndMonth.Year < 2000 ||
            request.EndMonth >= today.AddDays(1 - today.Day) || request.Months is < 1 or > 12)
            throw new OctopusException("Choose up to 12 completed months.");
        if (string.IsNullOrWhiteSpace(request.Account) || request.Account.Length > 64 ||
            request.Account.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-') ||
            string.IsNullOrWhiteSpace(request.ApiKey) || request.ApiKey.Length > 512 || request.ApiKey.Contains(':'))
            throw new OctopusException("Check your Octopus account number and API key.");
        if (request.GasUnit is not ("kWh" or "m3" or "skip") ||
            request.GasUnit == "m3" && request.CalorificValue is null or < 30 or > 50)
            throw new OctopusException("Check the gas unit and calorific value.");
        if (request.PaymentMethod is not ("DIRECT_DEBIT" or "NON_DIRECT_DEBIT" or "skip"))
            throw new OctopusException("Choose a payment method or skip prices.");

        var token = Convert.ToBase64String(Encoding.UTF8.GetBytes(request.ApiKey + ":"));
        var account = await Get<Account>($"accounts/{request.Account}/", token, cancellation);
        var homes = account.Properties?.Where(p =>
            (p.MovedInAt == null || p.MovedInAt <= now) && (p.MovedOutAt == null || p.MovedOutAt > now)).ToArray();
        if (homes?.Length != 1)
            throw new OctopusException("The import needs one current property on your Octopus account.");

        var first = request.EndMonth.AddMonths(1 - request.Months);
        var boundaries = Enumerable.Range(0, request.Months + 1).Select(i => Start(first.AddMonths(i))).ToArray();
        var home = homes[0];
        var electricity = await ReadMeters(home.ElectricityMeterPoints, "electricity", boundaries, token, cancellation);
        var gas = request.GasUnit == "skip" ? new MeterData("skipped", []) :
            await ReadMeters(home.GasMeterPoints, "gas", boundaries, token, cancellation);
        var powerRates = await ReadRates(electricity.Agreements, "electricity", boundaries[0], boundaries[^1], request.PaymentMethod, cancellation);
        var gasRates = await ReadRates(gas.Agreements, "gas", boundaries[0], boundaries[^1], request.PaymentMethod, cancellation);

        return Enumerable.Range(0, request.Months).Select(i =>
        {
            var month = first.AddMonths(i);
            var start = boundaries[i];
            var end = boundaries[i + 1];
            var power = Total(electricity, start, end, home.MovedInAt, powerRates);
            var usage = Total(gas, start, end, home.MovedInAt, gasRates);
            if (request.GasUnit == "m3")
                usage = usage with { Kwh = usage.Kwh * 1.02264m * request.CalorificValue / 3.6m };
            return new OctopusMonth(month, power, usage);
        }).ToArray();
    }

    private async Task<MeterData> ReadMeters(Point[]? points, string fuel,
        DateTimeOffset[] boundaries, string token, CancellationToken cancellation)
    {
        var imports = points?.Where(p => !p.IsExport).ToArray() ?? [];
        if (imports.Length > 1)
            throw new OctopusException($"More than one {fuel} supply found. Enter this household’s usage manually.");

        if (imports.Length == 0) return new("noMeter", []);
        var point = imports[0];
        var id = fuel == "gas" ? point.Mprn : point.Mpan;
        if (string.IsNullOrEmpty(id) || !id.All(char.IsAsciiDigit))
            throw new OctopusException("Octopus did not return a valid meter point.");

        var serials = (point.Meters ?? []).Select(m => m.SerialNumber)
            .Where(s => !string.IsNullOrWhiteSpace(s) && s is not ("." or "..")).Distinct().ToArray();
        if (serials.Length == 0) return new("noMeter", []);

        // Never mix daily aggregates with individual readings for the same supply.
        foreach (var grouping in new[] { "", "&group_by=day" })
        {
            var readings = new List<Reading>();
            foreach (var serial in serials)
            {
                // A UK month has at most 1,490 half hours. Keep each query on one page
                // so changes in ordering across requests cannot drop random intervals.
                // A year of daily totals already fits on one page.
                var step = grouping == "" ? 1 : boundaries.Length - 1;
                for (var i = 0; i < boundaries.Length - 1; i += step)
                {
                    var from = boundaries[i];
                    var until = boundaries[i + step];
                    var path = $"{fuel}-meter-points/{id}/meters/{Uri.EscapeDataString(serial)}/consumption/" +
                        $"?period_from={from.UtcDateTime:yyyy-MM-ddTHH:mm:ssZ}&period_to={until.UtcDateTime:yyyy-MM-ddTHH:mm:ssZ}" +
                        $"&page_size=1500{grouping}";
                    var batch = await ReadPages<Reading>(path, token, cancellation);
                    // Octopus can include the first interval of the next window.
                    readings.AddRange(batch.Where(r => r.IntervalStart >= from && r.IntervalStart < until));
                }
            }
            if (readings.Count > 0)
                return new(grouping == "" ? "raw" : "daily", readings.OrderBy(r => r.IntervalStart).ToArray(), point.Agreements);
        }
        return new("empty", [], point.Agreements);
    }

    private async Task<HashSet<T>> ReadPages<T>(string path, string? token, CancellationToken cancellation)
    {
        // Ignore exact repeats across pages of one meter. Overlaps across meters remain ambiguous.
        var results = new HashSet<T>();
        for (var page = 1; page <= 200; page++)
        {
            // Rebuild pages on the trusted host. Never send credentials to a returned URL.
            var batch = await Get<Page<T>>($"{path}&page={page}", token, cancellation);
            if (batch.Results is null) break;
            results.UnionWith(batch.Results);
            if (batch.Next == null) return results;
        }
        throw new OctopusException("Unexpected meter data from Octopus.");
    }

    private static OctopusCoverage Total(MeterData meter, DateTimeOffset start, DateTimeOffset end,
        DateTimeOffset? movedIn, RateSchedule rates)
    {
        if (meter.Status is "skipped" or "noMeter") return new(meter.Status);
        if (movedIn >= end) return new("beforeMove");

        // Count elapsed half hours between UK midnights, including both clock changes.
        const long halfHour = 30 * TimeSpan.TicksPerMinute;
        var expected = (int)((end - start).Ticks / halfHour);
        var covered = 0;
        var previousEnd = start;
        var gaps = new List<OctopusGap>();
        var total = 0m;
        var flatPrice = rates.ConstantPrice(start, end);
        decimal? cost = 0;
        var aggregate = meter.Status == "daily";
        var invalid = false;
        foreach (var reading in meter.Readings)
        {
            var (from, until, value) = reading;
            if (from < start || from >= end || from < movedIn) continue;
            if (from < previousEnd) return new("overlap", UnitPrice: flatPrice);
            if (value is null or < 0 || until <= from || until > end ||
                (from - start).Ticks % halfHour != 0 || (until - from).Ticks % halfHour != 0)
            {
                invalid = true;
                continue;
            }
            if (from > previousEnd) gaps.Add(new(previousEnd, from));
            previousEnd = until;
            var slots = (int)((until - from).Ticks / halfHour);
            aggregate |= slots > 1;
            covered += slots;
            total += value.Value;
            if (value > 0 && flatPrice == null)
                cost += value * rates.ConstantPrice(from, until);
        }
        if (covered == 0) return new(invalid ? "invalid" : "empty", UnitPrice: flatPrice);
        if (previousEnd < end) gaps.Add(new(previousEnd, end));
        // The same monthly conversion factor applies to every m³, so it cancels in the average.
        var price = flatPrice ?? (total > 0 ? cost / total : null);
        var status = covered < expected ? "partial" : aggregate ? "aggregate" : "complete";
        return new(status, total, covered, expected, price, price.HasValue && flatPrice == null,
            gaps.Count == 0 ? null : gaps.ToArray());
    }

    private async Task<T> Get<T>(string path, string? token, CancellationToken cancellation)
    {
        using var message = new HttpRequestMessage(HttpMethod.Get, path);
        if (token != null) message.Headers.Authorization = new("Basic", token);
        using var response = await http.SendAsync(message, cancellation);
        if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden or HttpStatusCode.NotFound)
            throw new OctopusException("Check your Octopus account number, API key and meter access.");
        if (response.StatusCode == HttpStatusCode.TooManyRequests)
            throw new OctopusException("Octopus has temporarily limited requests. Try again later.");
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<T>(Json, cancellation)
            ?? throw new OctopusException("Octopus returned an empty response.");
    }
}
