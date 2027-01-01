using Xunit;

namespace CarbonTrajectory.Core.Tests;

public class LedgerTests
{
    private static readonly DateOnly End = new(2026, 12, 1);
    private static readonly Factors Fixture = new(2026, "test", .2m, .2m, 2.3m, .3m);
    private static readonly Statement[] Year = Enumerable.Range(0, 12).Select(i =>
        Statement.Calculate(new(End.AddMonths(-i), 200, 500, 40, 300, .25m, .06m, 1.5m), Fixture)).ToArray();
    private static readonly Change[] Changes = [new("driving", 10, 120, 0), new("electricity", 10, 0, 0)];
    private static readonly Change Cycle = new("driving", null, 120, 0, 360, "miles", "Moderate");
    private static readonly Change Power = new("electricity", null, 0, 0, 240, "kWh");

    [Fact]
    public void RanksReturnTripsAndScreenSleepIndependentlyForOneMonth()
    {
        var month = Statement.Calculate(new(End, Electricity: 200, Petrol: 480, Miles: 3600,
            ElectricityPrice: .25m, PetrolPrice: 1.5m), Fixture);
        var comparison = Comparison.Calculate([month], End, 0,
            [new("electricity", null, 0, 0, 5, "kWh"), new("driving", null, 0, 0, 30, "miles")]);
        Assert.Equal(1, comparison.Months);
        var journey = comparison.Options[0];
        Assert.Equal("driving", journey.Change.Category);
        Assert.Equal(476, journey.After.Activities.Single(a => a.Category == "driving").Quantity);
        Assert.Equal(9.2m, journey.ReductionKg);
        Assert.Equal(6, journey.NetSavings);
        var screens = comparison.Options[1];
        Assert.Equal(1, screens.ReductionKg);
        Assert.Equal(1.25m, screens.NetSavings);
    }

    [Fact]
    public void UsesLitresOnlyWhenBothDrivingInputsProvided()
    {
        Assert.Equal(2784, Year.Sum(s => s.Kg));
        Assert.Equal(1680, Year.Sum(s => s.Cost));
        Assert.Equal("litres", Year[0].Lines.Last().Unit);
    }

    [Fact]
    public void PublishedFactorsMatchManualBill()
    {
        var s = Statement.Calculate(new(End, 200, 500, 40, 300, .25m, .06m, 1.5m));
        Assert.Equal(26.192m + 91.155m + 83, s.Kg);
        Assert.Equal(140, s.Cost);
        Assert.False(s.Fallback);
        var old = Statement.Calculate(s.Usage with { Month = End.AddYears(-1) });
        Assert.Equal(35.4m + 91.48m + 82.7664m, old.Kg);
        Assert.True(Statement.Calculate(new(End.AddYears(1), 1)).Fallback);
    }

    [Fact]
    public void HistoricalEditionsPreserveReportingYearAndFallback()
    {
        for (var year = 2016; year <= 2026; year++)
            Assert.Equal(year, Factors.For(year).Year);
        Assert.Equal(2016, Factors.For(2015).Year);
        Assert.Equal(.19338m, Factors.For(2022).Electricity);
        Assert.Equal(.18290m, Factors.For(2024).Gas);
        Assert.Equal(2.19352m, Factors.For(2021).Petrol);
        Assert.Equal(.29103m, Factors.For(2019).Miles);
    }

    [Fact]
    public void MileageFallbackHasNoLitresCost()
    {
        var s = Statement.Calculate(new(End, Miles: 100, PetrolPrice: 1.5m));
        Assert.Equal(25.993m, s.Kg);
        Assert.True(s.Lines.Single().Estimated);
        Assert.Null(s.Cost);
    }

    [Fact]
    public void EachReadingHasItsOwnOriginAndOnlyOneDrivingLine()
    {
        var usage = new Usage(End, 200, 500, 40, 300, ElectricityOrigin: new("Bill", false),
            GasOrigin: new("Meter", true), PetrolOrigin: new("Receipts", false),
            MilesOrigin: new("Odometer", false), Vehicle: new("Car", "Petrol"));
        var s = Statement.Calculate(usage, Fixture);
        Assert.Equal(new[] { false, true, true }, s.Lines.Select(l => l.Estimated));
        Assert.True(s.Usage.PurchasedFuel);
        Assert.Equal(Statement.Calculate(usage with { Miles = null }, Fixture).Kg, s.Kg);
        var mileage = Statement.Calculate(usage with { Petrol = null }, Fixture);
        Assert.False(mileage.Usage.MilesOrigin!.Estimated);
        Assert.True(mileage.Lines.Last().Estimated);
        Assert.Throws<ArgumentException>(() =>
            Statement.Calculate(usage with { Vehicle = new("Car", "Diesel") }));
    }

    [Fact]
    public void LegacyFlagsRemainAvailableWithoutOverridingNewReadings()
    {
        var old = Statement.Calculate(new(End, 200, 500, 40, 300, Estimated: true, PurchasedFuel: true,
            GasCalorificValue: 39.2m, ElectricityCoverage: new(1400, 1488), OctopusElectricity: true,
            ElectricityOrigin: new("Octopus", false)));
        Assert.Equal(new ReadingOrigin("Unknown", true), old.Usage.MilesOrigin);
        Assert.Equal(new ReadingOrigin("Receipts", true), old.Usage.PetrolOrigin);
        Assert.Equal(new ReadingOrigin("Octopus", true), old.Usage.GasOrigin);
        Assert.Equal(new Vehicle("Car", "Petrol"), old.Usage.Vehicle);
        Assert.False(old.Lines[0].Estimated);
        Assert.Equal(1400, old.Lines[0].Coverage!.Covered);
        var converted = Statement.Calculate(new(End, Gas: 20, GasCalorificValue: 39.2m));
        Assert.True(converted.Lines.Single().Estimated);
    }

    [Theory]
    [InlineData(2016, 1658, 54, 238, 918)]
    [InlineData(2017, 1930, 54, 238, 1110)]
    [InlineData(2018, 1930, 54, 238, 1110)]
    [InlineData(2019, 1930, 54, 238, 1110)]
    [InlineData(2020, 1930, 54, 238, 1110)]
    [InlineData(2021, 1974, 70, 270, 1154)]
    [InlineData(2022, 2854, 82, 282, 1612)]
    [InlineData(2023, 2850, 83, 283, 1616)]
    [InlineData(2024, 3066, 83, 283, 1832)]
    [InlineData(2025, 3066, 83, 283, 1832)]
    [InlineData(2026, 3066, 83, 283, 1832)]
    public void EditionsIdentifyPublishedWorksheetRows(int year, int power, int gas, int petrol, int miles)
    {
        var factors = Factors.For(year);
        Assert.Equal(new FactorRows(power, gas, petrol, miles), factors.Rows);
        Assert.Equal("Factors by Category", factors.Worksheet);
        Assert.EndsWith($"conversion-factors-{year}", factors.Source);
    }

    [Fact]
    public void DecimalFactorTextAndFallbackSurviveCatalogueChanges()
    {
        var historical = Statement.Calculate(new(new(2023, 8, 1), 200));
        Assert.Equal("0.20707428859060403", historical.Lines.Single().FactorValue);
        Assert.Equal(41.414857718120806m, historical.Kg);
        var saved = Statement.Calculate(new(End.AddYears(1), 200));
        var updated = Statement.Calculate(saved.Usage, new(2027, "test", .1m, .2m, 2m, .3m));
        Assert.False(updated.Fallback);
        Assert.True(saved.Fallback);
        Assert.Equal(2026, saved.Factors.Year);
        Assert.Equal("1.2", saved.Factors.Version);
        Assert.Equal("0.13096", saved.Lines.Single().FactorValue);
    }

    [Fact]
    public void MissingPriceIsDifferentFromFreeOrZeroUsage()
    {
        Assert.Null(Statement.Calculate(new(End, 2)).Cost);
        Assert.Equal(0, Statement.Calculate(new(End, 2, ElectricityPrice: 0)).Cost);
        Assert.Equal(0, Statement.Calculate(new(End, 0)).Cost);
        Assert.Throws<ArgumentException>(() => Statement.Calculate(new(End)));
        Assert.Throws<ArgumentException>(() => Statement.Calculate(new(End, -1)));
        Assert.Throws<ArgumentException>(() => Statement.Calculate(new(End, Petrol: 0, Miles: 42)));
    }

    [Theory]
    [InlineData(500, true)]
    [InlineData(120, true)]
    [InlineData(100, false)]
    public void ComparesAffordableActionsFirst(int budget, bool cycling)
    {
        var result = Comparison.Calculate(Year, End, budget, Changes);
        Assert.Equal(12, result.Months);
        Assert.Equal(cycling ? "driving" : "electricity", result.Options.First().Change.Category);
        var drive = result.Options.Single(o => o.Change.Category == "driving");
        Assert.Equal(cycling, drive.Affordable);
        Assert.Equal(110.4m, drive.ReductionKg);
        Assert.Equal(72, drive.NetSavings);
        Assert.Equal(20, drive.PaybackMonths);
        var power = result.Options.Single(o => o.Change.Category == "electricity");
        Assert.Equal(48, power.ReductionKg);
        Assert.Equal(60, power.NetSavings);
        Assert.Equal(0, power.PaybackMonths);
        Assert.Equal(2784, Year.Sum(s => s.Kg));
    }

    [Fact]
    public void IncompleteYearUsesOnlyCurrentMonthAndNoPaybackForLoss()
    {
        var result = Comparison.Calculate(Year[..11], End, 500, [new("electricity", 10, 10, 6)]);
        Assert.Equal(1, result.Months);
        Assert.Equal(4, result.Options.Single().ReductionKg);
        Assert.Equal(-1, result.Options.Single().NetSavings);
        Assert.Null(result.Options.Single().PaybackMonths);
    }

    [Fact]
    public void PartialReadingsDoNotBecomeSavingsBaselines()
    {
        var history = Year.ToArray();
        history[4] = Statement.Calculate(history[4].Usage with { ElectricityCoverage = new(1487, 1488) });
        Assert.True(history[4].Incomplete);
        Assert.Equal(1, Comparison.Calculate(history, End, 500, Changes).Months);
        Assert.Equal(12, Comparison.Calculate(history, End, 500, [new("gas", 10, 0, 0)]).Months);
        Assert.Throws<ArgumentException>(() => Comparison.Calculate(history, history[4].Usage.Month, 500, Changes));
    }

    [Fact]
    public void MissingCategoryDisablesAnnualComparison()
    {
        var history = Year.ToArray();
        history[4] = Statement.Calculate(new(End.AddMonths(-4), 200));
        Assert.Equal(1, Comparison.Calculate(history, End, 500, Changes).Months);
        Assert.Throws<ArgumentException>(() => Comparison.Calculate(history, End, 500, [new("gas", 101, 0, 0)]));
    }

    [Theory]
    [InlineData(500, true)]
    [InlineData(120, true)]
    [InlineData(100, false)]
    public void QuantitiesMatchPercentagesAndLeaveTheBaselineIntact(int budget, bool affordable)
    {
        var result = Comparison.Calculate(Year, End, budget, [Power, Cycle]);
        var percentages = Comparison.Calculate(Year, End, budget, Changes);
        Assert.Equal(2784, result.Baseline.Kg);
        Assert.Equal(1680, result.Baseline.Cost);
        Assert.Equal(affordable ? Cycle : Power, result.Options.First().Change);
        foreach (var (option, percent) in result.Options.Zip(percentages.Options))
        {
            Assert.Equal(10, option.EffectivePercent);
            Assert.Equal(percent.After.Activities, option.After.Activities);
            Assert.Equal(percent.ReductionKg, option.ReductionKg);
            Assert.Equal(percent.NetSavings, option.NetSavings);
            Assert.Equal(percent.PaybackMonths, option.PaybackMonths);
        }
        var drive = result.Options.Single(o => o.Change == Cycle);
        Assert.Equal(affordable, drive.Affordable);
        Assert.Equal(-48, drive.FirstYearBenefit);
        Assert.Equal(2673.6m, drive.After.Kg);
        Assert.Equal(1608, drive.After.Cost);
        Assert.Equal(432, drive.After.Activities.Last().Quantity);
        Assert.Equal(3240, drive.After.Activities.Last().Miles);
        var power = result.Options.Single(o => o.Change == Power);
        Assert.Equal(60, power.FirstYearBenefit);
        Assert.Equal(2736, power.After.Kg);
        Assert.Equal(1620, power.After.Cost);
        Assert.Equal(480, power.After.Activities.Last().Quantity);
        Assert.Equal(2784, Year.Sum(s => s.Kg));
        Assert.Equal(1680, Year.Sum(s => s.Cost));
    }

    [Fact]
    public void EnforcesQuantityAndUnitBoundaries()
    {
        var invalid = new[] { Power with { Quantity = 2401 }, Cycle with { Quantity = 3601 },
            Power with { Quantity = 0 }, Cycle with { Percent = 10 }, Power with { Unit = "miles" },
            Cycle with { Unit = "kWh" }, Power with { Quantity = null } };
        foreach (var change in invalid)
            Assert.Throws<ArgumentException>(() => Comparison.Calculate(Year, End, 500, [change]));
        var all = Comparison.Calculate(Year, End, 500, [Cycle with { Quantity = 480, Unit = "litres" }]);
        Assert.Equal(1104, all.Options.Single().ReductionKg);
        Assert.Equal(0, all.Options.Single().After.Activities.Last().Quantity);
    }

    [Fact]
    public void DrivingRequiresMatchingMileageOrUsesMileageOnlyEstimates()
    {
        foreach (var miles in new decimal?[] { null, 0 })
        {
            var fuel = Statement.Calculate(new(End, Petrol: 40, Miles: miles), Fixture);
            Assert.Throws<ArgumentException>(() =>
                Comparison.Calculate([fuel], End, 500, [Cycle with { Quantity = 1 }]));
            Assert.Equal(9.2m, Comparison.Calculate([fuel], End, 500, [Changes[0]]).Options.Single().ReductionKg);
        }
        var history = Year.ToArray();
        history[1] = Statement.Calculate(history[1].Usage with { Miles = null }, Fixture);
        Assert.Throws<ArgumentException>(() => Comparison.Calculate(history, End, 500, [Cycle]));
        history[1] = Statement.Calculate(history[1].Usage with { Petrol = null }, Fixture);
        Assert.Equal(1, Comparison.Calculate(history, End, 500, [Changes[0]]).Months);

        var mileage = Statement.Calculate(new(End, Miles: 500, PetrolPrice: 1.5m), Fixture);
        var result = Comparison.Calculate([mileage], End, 500, [Cycle]);
        Assert.True(result.Baseline.Activities.Single().Estimated);
        Assert.Equal(108, result.Options.Single().ReductionKg);
        Assert.Null(result.Options.Single().NetSavings);
        Assert.Null(result.Options.Single().After.Cost);
    }

    [Fact]
    public void AnnualFinancialResultsDistinguishLossZeroUnknownAndMonthlySavings()
    {
        foreach (var extra in new[] { 5, 6 })
        {
            var paid = Power with { Upfront = 20, ExtraMonthly = extra };
            var option = Comparison.Calculate(Year, End, 500, [paid]).Options.Single();
            Assert.Equal(60 - 12 * extra, option.NetSavings);
            Assert.Equal(40 - 12 * extra, option.FirstYearBenefit);
            Assert.Null(option.PaybackMonths);
        }
        var history = Year.ToArray();
        history[1] = Statement.Calculate(history[1].Usage with { ElectricityPrice = null }, Fixture);
        var result = Comparison.Calculate(history, End, 500, [Power, Cycle]);
        Assert.Null(result.Baseline.Cost);
        Assert.Equal(72, result.Options.First().NetSavings);
        Assert.Null(result.Options.Last().NetSavings);
        Assert.Null(result.Options.Last().FirstYearBenefit);
        Assert.Null(result.Options.Last().PaybackMonths);
        var monthly = Comparison.Calculate(Year[..1], End, 500, [Changes[0]]).Options.Single();
        Assert.Equal(6, monthly.NetSavings);
        Assert.Null(monthly.FirstYearBenefit);
        Assert.Null(monthly.PaybackMonths);
    }

    [Fact]
    public void AnnualEstimatesUseExplicitInputsAndLeaveTheStatementAlone()
    {
        var estimate = Cycle with { Estimate = new(480, 3600) };
        var result = Comparison.Calculate(Year[..1], End, 500, [estimate]);
        Assert.True(result.HouseholdEstimate);
        Assert.Equal(12, result.Months);
        Assert.Equal(480, result.Baseline.Activities.Single().Quantity);
        Assert.Equal(110.4m, result.Options.Single().ReductionKg);
        Assert.Equal(20, result.Options.Single().PaybackMonths);
        Assert.Equal(40, Year[0].Usage.Petrol);
        Assert.Throws<ArgumentException>(() => Comparison.Calculate(Year[..1], End, 500, [estimate, Power]));
        Assert.Throws<ArgumentException>(() => Comparison.Calculate(Year, End, 500, [estimate]));
    }
}
