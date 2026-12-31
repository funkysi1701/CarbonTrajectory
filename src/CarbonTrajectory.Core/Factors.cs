namespace CarbonTrajectory.Core;

// UK Government GHG Conversion Factors, flat file, "Factors by Category".
// Units and worksheet rows are fixed across these editions. Keep old versions available.
public sealed record Factors(int Year, string Version, decimal Electricity, decimal Gas,
    decimal Petrol, decimal Miles)
{
    public string Source => $"https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-{Year}";

    // Row 3066: Scope 2 UK generation per kWh. Scope 1 rows 83: natural gas
    // per gross kWh, 283: blended petrol per litre, 1832: average petrol car per mile.
    private static readonly Factors[] Editions =
    [
        new(2025, "1",   0.17700m, 0.18296m, 2.06916m, 0.26187m),
        new(2026, "1.2", 0.13096m, 0.18231m, 2.07500m, 0.25993m)
    ];

    public static Factors For(int year) => Editions.LastOrDefault(f => f.Year <= year) ?? Editions[0];
}
