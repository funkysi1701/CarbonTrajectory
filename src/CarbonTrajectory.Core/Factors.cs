namespace CarbonTrajectory.Core;

// UK Government GHG Conversion Factors, flat file, "Factors by Category".
public sealed record FactorRows(int Electricity, int Gas, int Petrol, int Miles);

public sealed record Factors(int Year, string Version, decimal Electricity, decimal Gas,
    decimal Petrol, decimal Miles, FactorRows? Rows = null)
{
    public string Worksheet => "Factors by Category";
    public string Source => $"https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-{Year}";

    // Scope 2 UK generation per kWh. Scope 1 natural gas per gross kWh,
    // blended petrol per litre, average petrol car per mile.
    private static readonly Factors[] Editions =
    [
        new(2016, "1.01", 0.41205m, 0.1839968181812754m, 2.1969738770453207m, 0.30875m, new(1658, 54, 238, 918)),
        new(2017, "1",    0.35156m, 0.1841639890773745m, 2.1983536074047074m, 0.29881m, new(1930, 54, 238, 1110)),
        new(2018, "1.01", 0.28307m, 0.18396m, 2.20307m, 0.29561m, new(1930, 54, 238, 1110)),
        new(2019, "1.03", 0.25560m, 0.18385m, 2.20904m, 0.29103m, new(1930, 54, 238, 1110)),
        new(2020, "1",    0.23314m, 0.18387m, 2.16802m, 0.28052m, new(1930, 54, 238, 1110)),
        new(2021, "3",    0.21233m, 0.18316m, 2.19352m, 0.28053m, new(1974, 70, 270, 1154)),
        new(2022, "3",    0.19338m, 0.18254m, 2.16185m, 0.27436m, new(2854, 82, 282, 1612)),
        new(2023, "1.1", 0.20707428859060403m, 0.18292892617449666m, 2.097473127516779m, 0.2637869718120805m, new(2850, 83, 283, 1616)),
        new(2024, "1.1", 0.20705m, 0.18290m, 2.08440m, 0.26473m, new(3066, 83, 283, 1832)),
        new(2025, "1",   0.17700m, 0.18296m, 2.06916m, 0.26187m, new(3066, 83, 283, 1832)),
        new(2026, "1.2", 0.13096m, 0.18231m, 2.07500m, 0.25993m, new(3066, 83, 283, 1832))
    ];

    public static Factors For(int year) => Editions.LastOrDefault(f => f.Year <= year) ?? Editions[0];
}
