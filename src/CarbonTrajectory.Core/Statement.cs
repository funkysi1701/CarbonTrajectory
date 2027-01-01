namespace CarbonTrajectory.Core;

// One calendar month per household. Prices are pounds per kWh or litre.
public sealed record Usage(DateOnly Month, decimal? Electricity = null, decimal? Gas = null,
    decimal? Petrol = null, decimal? Miles = null, decimal? ElectricityPrice = null,
    decimal? GasPrice = null, decimal? PetrolPrice = null, bool Estimated = false,
    bool PurchasedFuel = false, decimal? GasCalorificValue = null,
    Coverage? ElectricityCoverage = null, Coverage? GasCoverage = null,
    ReadingOrigin? ElectricityOrigin = null, ReadingOrigin? GasOrigin = null,
    ReadingOrigin? PetrolOrigin = null, ReadingOrigin? MilesOrigin = null,
    Vehicle? Vehicle = null, bool OctopusElectricity = false, bool OctopusGas = false);

public sealed record ReadingOrigin(string Source, bool Estimated);
public sealed record Vehicle(string Type, string Fuel);

// Only stored for partial or aggregated readings without verified half-hourly coverage.
public sealed record Coverage(int Covered, int Expected);

public sealed record Line(string Category, decimal Quantity, string Unit, decimal Factor,
    decimal? UnitPrice, bool Estimated, Coverage? Coverage = null)
{
    // JSON numbers can lose digits when parsed by the browser. Keep the decimal text for audit and display.
    public string FactorValue => Factor.ToString(System.Globalization.CultureInfo.InvariantCulture);
    public decimal Kg => Quantity * Factor;
    public decimal? Cost => Quantity == 0 ? 0 : Quantity * UnitPrice;
}

public sealed record Statement(Usage Usage, Factors Factors, Line[] Lines)
{
    public bool Incomplete => Lines.Any(x => x.Coverage != null);
    public decimal Kg => Lines.Sum(x => x.Kg);
    public decimal? Cost => Lines.Any(x => x.Cost is null) ? null : Lines.Sum(x => x.Cost);
    public bool Fallback => Factors.Year != Usage.Month.Year;

    public static Statement Calculate(Usage input, Factors? factors = null)
    {
        if (input.Month.Day != 1 || input.Month.Year < 1900)
            throw new ArgumentException("Use the first day of the statement month.");
        decimal?[] quantities = [input.Electricity, input.Gas, input.Petrol, input.Miles];
        // Time-of-use electricity tariffs can pay the customer to consume.
        if (quantities.Any(x => x is < 0 or > 1000000) || input.ElectricityPrice is < -10000 or > 10000 ||
            input.GasPrice is < 0 or > 10000 || input.PetrolPrice is < 0 or > 10000)
            throw new ArgumentException("Check that usage and prices are in range.");
        if (quantities.All(x => x is null))
            throw new ArgumentException("Enter at least one usage figure.");
        if (input.Petrol == 0 && input.Miles > 0)
            throw new ArgumentException("Leave litres blank to estimate petrol driving from mileage.");
        if (input.Vehicle is not (null or { Type: "Car", Fuel: "Petrol" }))
            throw new ArgumentException("Only one petrol car is supported.");

        // Older records had a shared estimate flag. Resolve each reading independently without
        // changing the original record or treating mileage-based emissions as measured.
        ReadingOrigin Origin(ReadingOrigin? origin, bool imported = false) =>
            new(imported ? "Octopus" : origin?.Source ?? "Unknown", origin?.Estimated ?? input.Estimated);
        var gasOrigin = Origin(input.GasOrigin, input.OctopusGas || input.GasCalorificValue.HasValue);
        var receipts = input.PurchasedFuel || input.PetrolOrigin?.Source == "Receipts";
        input = input with
        {
            ElectricityOrigin = input.Electricity == null ? null : Origin(input.ElectricityOrigin, input.OctopusElectricity),
            GasOrigin = input.Gas == null ? null : input.GasCalorificValue.HasValue
                ? gasOrigin with { Estimated = true } : gasOrigin,
            PurchasedFuel = input.Petrol != null && receipts,
            PetrolOrigin = input.Petrol == null ? null : receipts
                ? new("Receipts", true) : Origin(input.PetrolOrigin),
            MilesOrigin = input.Miles == null ? null : Origin(input.MilesOrigin),
            Vehicle = input.Petrol != null || input.Miles != null ? new("Car", "Petrol") : null,
        };

        var f = factors ?? Factors.For(input.Month.Year);
        List<Line> lines = [];
        if (input.Electricity is decimal power)
            lines.Add(new("electricity", power, "kWh", f.Electricity, input.ElectricityPrice,
                input.ElectricityOrigin!.Estimated, input.ElectricityCoverage));
        if (input.Gas is decimal gas)
            lines.Add(new("gas", gas, "kWh", f.Gas, input.GasPrice,
                input.GasOrigin!.Estimated, input.GasCoverage));
        if (input.Petrol is decimal petrol)
            lines.Add(new("driving", petrol, "litres", f.Petrol, input.PetrolPrice,
                input.PetrolOrigin!.Estimated));
        else if (input.Miles is decimal miles)
            lines.Add(new("driving", miles, "miles", f.Miles, null, true));
        return new(input, f, lines.ToArray());
    }
}
