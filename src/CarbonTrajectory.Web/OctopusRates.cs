using System.Text.Json;

namespace CarbonTrajectory.Web;

public sealed partial class OctopusClient
{
    private sealed record Agreement(string? TariffCode, DateTimeOffset? ValidFrom, DateTimeOffset? ValidTo);
    private sealed record Rate(decimal? ValueIncVat, DateTimeOffset? ValidFrom, DateTimeOffset? ValidTo,
        string? PaymentMethod);

    private sealed class RateSchedule
    {
        // A year of half hours fits in under 18,000 slots. DateTimeOffset compares absolute instants.
        private readonly Dictionary<DateTimeOffset, decimal?> prices = [];

        public void Add(DateTimeOffset start, DateTimeOffset end, decimal price)
        {
            // Only assign a price to a slot wholly covered by the rate and the account agreement.
            var step = TimeSpan.FromMinutes(30);
            var offset = start.UtcTicks % step.Ticks;
            if (offset != 0) start = start.AddTicks(step.Ticks - offset);
            for (var slot = start; slot + step <= end; slot += step)
            {
                if (!prices.TryAdd(slot, price) && prices[slot] != price)
                    prices[slot] = null;
            }
        }

        public decimal? ConstantPrice(DateTimeOffset start, DateTimeOffset end)
        {
            var price = prices.GetValueOrDefault(start);
            if (price == null) return null;
            for (var slot = start.AddMinutes(30); slot < end; slot = slot.AddMinutes(30))
                if (prices.GetValueOrDefault(slot) != price) return null;
            return price;
        }
    }

    private async Task<RateSchedule> ReadRates(Agreement[]? agreements, string fuel, DateTimeOffset from,
        DateTimeOffset until, string payment, CancellationToken cancellation)
    {
        var schedule = new RateSchedule();
        if (payment == "skip") return schedule;

        foreach (var agreement in agreements ?? [])
        {
            if (agreement.ValidFrom is not { } first) continue;
            var start = first > from ? first : from;
            var end = agreement.ValidTo is { } last && last < until ? last : until;
            if (start >= end) continue;

            // Single-register codes wrap the product code, e.g. E-1R-VAR-22-11-01-A.
            // Day/night registers need the customer's switching times to allocate usage.
            var code = agreement.TariffCode;
            var prefix = fuel == "gas" ? "G-1R-" : "E-1R-";
            if (code == null || !code.StartsWith(prefix, StringComparison.Ordinal) ||
                code.Length <= prefix.Length + 2 || code[^2] != '-' ||
                code.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_'))) continue;
            var product = code[prefix.Length..^2];
            var path = $"products/{product}/{fuel}-tariffs/{code}/standard-unit-rates/" +
                $"?period_from={start.UtcDateTime:yyyy-MM-ddTHH:mm:ssZ}&period_to={end.UtcDateTime:yyyy-MM-ddTHH:mm:ssZ}" +
                "&page_size=1500";
            HashSet<Rate> rates;
            try
            {
                // The product feed is public. Never send account credentials to it.
                rates = await ReadPages<Rate>(path, null, cancellation);
            }
            catch (Exception error) when (!cancellation.IsCancellationRequested &&
                error is HttpRequestException or TaskCanceledException or JsonException or OctopusException)
            {
                // A missing or unavailable tariff should not prevent usage import.
                continue;
            }
            foreach (var rate in rates)
            {
                if (rate.PaymentMethod != null && rate.PaymentMethod != payment) continue;
                if (rate.ValidFrom is not { } since || rate.ValueIncVat is not { } pence ||
                    pence is < -1000000 or > 1000000 || fuel == "gas" && pence < 0) continue;
                var effectiveFrom = since > start ? since : start;
                var effectiveTo = rate.ValidTo is { } to && to < end ? to : end;
                if (effectiveFrom < effectiveTo)
                    schedule.Add(effectiveFrom, effectiveTo, pence / 100m);
            }
        }
        return schedule;
    }
}
