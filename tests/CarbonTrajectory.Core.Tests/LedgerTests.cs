using Xunit;

namespace CarbonTrajectory.Core.Tests;

public class LedgerTests
{
    private static readonly DateOnly End = new(2026, 12, 1);
    private static readonly Factors Fixture = new(2026, "test", .2m, .2m, 2.3m, .3m);
    private static readonly Statement[] Year = Enumerable.Range(0, 12).Select(i =>
        Statement.Calculate(new(End.AddMonths(-i), 200, 500, 40, 300, .25m, .06m, 1.5m), Fixture)).ToArray();
    private static readonly Change[] Changes = [new("driving", 10, 120, 0), new("electricity", 10, 0, 0)];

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
}
