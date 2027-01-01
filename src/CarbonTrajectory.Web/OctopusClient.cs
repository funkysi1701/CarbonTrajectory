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
    public bool AllHistory { get; init; }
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
    private sealed record Reading(DateTimeOffset IntervalStart, DateTimeOffset IntervalEnd, decimal? Consumption)
    {
        public bool Grouped { get; init; }
    }
    private sealed record MeterData(string Status, Reading[] Readings, Agreement[]? Agreements = null);

    private static DateTimeOffset Start(DateOnly month) =>
        TimeZoneInfo.ConvertTimeToUtc(month.ToDateTime(TimeOnly.MinValue), London);

    public async Task<OctopusMonth[]> Preview(OctopusRequest request, CancellationToken cancellation)
    {
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, London).DateTime);
        if (request.EndMonth.Day != 1 || request.EndMonth.Year < 2000 ||
            request.EndMonth >= today.AddDays(1 - today.Day) ||
            (!request.AllHistory && (request.Months is < 1 or > 60 ||
                request.EndMonth.AddMonths(1 - request.Months).Year < 2000)))
            throw new OctopusException("Choose up to 60 completed months from January 2000 or all available history.");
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

        var home = homes[0];
        var first = request.AllHistory ? new DateOnly(2000, 1, 1) : request.EndMonth.AddMonths(1 - request.Months);
        if (request.AllHistory && home.MovedInAt is { } movedIn && movedIn > Start(first))
        {
            var local = TimeZoneInfo.ConvertTime(movedIn, London);
            first = new DateOnly(local.Year, local.Month, 1);
        }
        if (first > request.EndMonth) throw new OctopusException("Choose a period after moving in.");
        if (request.AllHistory)
        {
            var from = Start(first);
            var until = Start(request.EndMonth.AddMonths(1));
            var earliest = await FirstReading(home.ElectricityMeterPoints, "electricity", from, until, token, cancellation);
            if (request.GasUnit != "skip")
            {
                var gas = await FirstReading(home.GasMeterPoints, "gas", from, until, token, cancellation);
                if (gas < earliest) earliest = gas;
            }
            if (earliest == until) throw new OctopusException("No readings found through the selected month.");
            var local = TimeZoneInfo.ConvertTime(earliest, London);
            first = new DateOnly(local.Year, local.Month, 1);
        }

        // Bound memory and rate lookups to one year, even for a decade of half-hourly readings.
        var rows = new List<OctopusMonth>();
        for (var start = first; start <= request.EndMonth; start = start.AddMonths(12))
        {
            cancellation.ThrowIfCancellationRequested();
            var count = Math.Min(12, (request.EndMonth.Year - start.Year) * 12 + request.EndMonth.Month - start.Month + 1);
            rows.AddRange(await ReadPeriod(request, home, token, start, count, cancellation));
        }
        return rows.ToArray();
    }

    private async Task<OctopusMonth[]> ReadPeriod(OctopusRequest request, Property home, string token,
        DateOnly first, int count, CancellationToken cancellation)
    {
        var boundaries = Enumerable.Range(0, count + 1).Select(i => Start(first.AddMonths(i))).ToArray();
        var electricity = await ReadMeters(home.ElectricityMeterPoints, "electricity", boundaries, token, cancellation);
        var gas = request.GasUnit == "skip" ? new MeterData("skipped", []) :
            await ReadMeters(home.GasMeterPoints, "gas", boundaries, token, cancellation);
        var powerRates = await ReadRates(electricity.Agreements, "electricity", boundaries[0], boundaries[^1], request.PaymentMethod, cancellation);
        var gasRates = await ReadRates(gas.Agreements, "gas", boundaries[0], boundaries[^1], request.PaymentMethod, cancellation);

        return Enumerable.Range(0, count).Select(i =>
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

    private static Point? ImportPoint(Point[]? points, string fuel)
    {
        var imports = points?.Where(p => !p.IsExport).ToArray() ?? [];
        if (imports.Length > 1)
            throw new OctopusException($"More than one {fuel} supply found. Enter this household’s usage manually.");

        if (imports.Length == 0) return null;
        var point = imports[0];
        var id = fuel == "gas" ? point.Mprn : point.Mpan;
        if (string.IsNullOrEmpty(id) || !id.All(char.IsAsciiDigit))
            throw new OctopusException("Octopus did not return a valid meter point.");

        return point;
    }

    private static string[] MeterPaths(Point point, string fuel) =>
        (point.Meters ?? []).Select(m => m.SerialNumber)
            .Where(s => !string.IsNullOrWhiteSpace(s) && s is not ("." or "..")).Distinct()
            .Select(serial => $"{fuel}-meter-points/{(fuel == "gas" ? point.Mprn : point.Mpan)}/meters/{Uri.EscapeDataString(serial)}/consumption/")
            .ToArray();

    private async Task<DateTimeOffset> FirstReading(Point[]? points, string fuel, DateTimeOffset from,
        DateTimeOffset until, string token, CancellationToken cancellation)
    {
        var point = ImportPoint(points, fuel);
        if (point == null) return until;
        var earliest = until;
        foreach (var path in MeterPaths(point, fuel))
        {
            foreach (var grouping in new[] { "", "&group_by=day" })
            {
                var page = await Get<Page<Reading>>(path +
                    $"?period_from={from.UtcDateTime:yyyy-MM-ddTHH:mm:ssZ}&period_to={until.UtcDateTime:yyyy-MM-ddTHH:mm:ssZ}" +
                    $"&order_by=period&page_size=1{grouping}", token, cancellation);
                if (page.Results is not [var reading, ..]) continue;
                if (reading.IntervalStart < earliest) earliest = reading.IntervalStart < from ? from : reading.IntervalStart;
                if (earliest == from) return earliest;
            }
        }
        return earliest;
    }

    private async Task<MeterData> ReadMeters(Point[]? points, string fuel,
        DateTimeOffset[] boundaries, string token, CancellationToken cancellation)
    {
        var point = ImportPoint(points, fuel);
        if (point == null) return new("noMeter", []);
        var paths = MeterPaths(point, fuel);
        if (paths.Length == 0) return new("noMeter", []);

        var readings = new List<Reading>();
        for (var i = 0; i < boundaries.Length - 1; i++)
        {
            var from = boundaries[i];
            var until = boundaries[i + 1];
            var initialCount = readings.Count;
            // Older months may only have daily totals. Never mix them with individual
            // readings from any meter on the same supply within that month.
            foreach (var grouping in new[] { "", "&group_by=day" })
            {
                foreach (var meterPath in paths)
                {
                    // A UK month has at most 1,490 half hours, so fits on one page.
                    var path = meterPath +
                        $"?period_from={from.UtcDateTime:yyyy-MM-ddTHH:mm:ssZ}&period_to={until.UtcDateTime:yyyy-MM-ddTHH:mm:ssZ}" +
                        $"&page_size=1500{grouping}";
                    var batch = await ReadPages<Reading>(path, token, cancellation);
                    // Octopus can include the first interval of the next window.
                    foreach (var reading in batch.Where(r => r.IntervalStart >= from && r.IntervalStart < until))
                        readings.Add(grouping == "" ? reading : reading with { Grouped = true });
                }
                if (readings.Count > initialCount) break;
            }
        }
        return new("meter", readings.OrderBy(r => r.IntervalStart).ToArray(), point.Agreements);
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
        var aggregate = false;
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
            aggregate |= reading.Grouped || slots > 1;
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
