namespace CarbonTrajectory.Core;

public sealed record AnnualEstimate(decimal Quantity, decimal? Miles = null);

public sealed record Change(string Category, decimal? Percent, decimal Upfront, decimal ExtraMonthly,
    decimal? Quantity = null, string? Unit = null, string Difficulty = "Unspecified",
    AnnualEstimate? Estimate = null);

public sealed record Activity(string Category, string Unit, decimal Quantity, decimal? Miles,
    decimal Kg, decimal? Cost, bool Estimated);

public sealed record Scenario(Activity[] Activities)
{
    public decimal Kg => Activities.Sum(a => a.Kg);
    public decimal? Cost => Activities.Any(a => a.Cost is null) ? null : Activities.Sum(a => a.Cost);
}

public sealed record Option(Change Change, bool Affordable, decimal ReductionKg,
    decimal? NetSavings, decimal? PaybackMonths, decimal? FirstYearBenefit,
    decimal EffectivePercent, Scenario After);

public sealed record Comparison(int Months, Option[] Options, Scenario Baseline, bool HouseholdEstimate)
{
    public static Comparison Calculate(Statement[] history, DateOnly end, decimal budget, Change[] changes)
    {
        var current = history.SingleOrDefault(s => s.Usage.Month == end)
            ?? throw new ArgumentException("Choose a month with usage.");
        var complete = current.Lines.Where(l => l.Coverage == null).ToArray();
        if (budget is < 0 or > 1000000 || changes.Length is < 1 or > 3 ||
            changes.Any(c => c is null || c.Upfront is < 0 or > 1000000 || c.ExtraMonthly is < 0 or > 1000000 ||
                c.Difficulty is not ("Unspecified" or "Easy" or "Moderate" or "Hard") ||
                !complete.Any(l => l.Category == c.Category)) ||
            changes.DistinctBy(c => c.Category).Count() != changes.Length)
            throw new ArgumentException("Check your budget, costs and selected activities.");

        var year = history.Where(s => s.Usage.Month > end.AddMonths(-12) && s.Usage.Month <= end).ToArray();
        var annual = year.Length == 12 && year.DistinctBy(s => s.Usage.Month).Count() == 12
            ? complete.Where(l => year.All(s => s.Lines.Any(x =>
                x.Category == l.Category && x.Unit == l.Unit && x.Coverage == null))).ToArray()
            : [];
        var fullYear = changes.All(c => annual.Any(l => l.Category == c.Category));
        var estimate = changes.Any(c => c.Estimate != null);
        if (estimate && (fullYear || changes.Any(c => c.Estimate == null)))
            throw new ArgumentException("Use estimates for all selected changes only when a full year is unavailable.");

        var months = fullYear || estimate ? 12 : 1;
        // Keep unchanged comparable categories in the totals. Never mix estimates with recorded totals.
        var baseline = new Scenario(estimate
            ? changes.Select(c => Estimated(complete.Single(l => l.Category == c.Category), c.Estimate!)).ToArray()
            : (fullYear ? annual : complete).Select(l => Recorded(l, fullYear ? year : [current])).ToArray());
        var options = changes.Select(c => Apply(baseline, c, months, budget))
            .OrderByDescending(o => o.Affordable).ThenByDescending(o => o.ReductionKg).ToArray();
        return new(months, options, baseline, estimate);
    }

    private static Activity Recorded(Line line, Statement[] period)
    {
        var lines = period.Select(s => s.Lines.Single(l => l.Category == line.Category)).ToArray();
        decimal? miles = line.Unit == "litres" && period.All(s => s.Usage.Miles != null)
            ? period.Sum(s => s.Usage.Miles) : null;
        return new(line.Category, line.Unit, lines.Sum(l => l.Quantity), miles,
            lines.Sum(l => l.Kg), lines.Any(l => l.Cost == null) ? null : lines.Sum(l => l.Cost),
            lines.Any(l => l.Estimated));
    }

    private static Activity Estimated(Line line, AnnualEstimate estimate)
    {
        if (estimate.Quantity is <= 0 or > 12000000 || estimate.Miles is < 0 or > 12000000 ||
            (estimate.Miles != null && line.Unit != "litres"))
            throw new ArgumentException("Check your annual usage estimates.");
        var annual = line with { Quantity = estimate.Quantity };
        return new(line.Category, line.Unit, annual.Quantity, estimate.Miles, annual.Kg, annual.Cost, true);
    }

    private static Option Apply(Scenario baseline, Change change, int months, decimal budget)
    {
        var activity = baseline.Activities.Single(a => a.Category == change.Category);
        decimal amount, total;
        if (change.Percent is decimal percent)
        {
            if (percent is <= 0 or > 100 || change.Quantity != null || change.Unit != null)
                throw new ArgumentException("Choose a positive percentage up to 100% or enter a quantity.");
            amount = percent;
            total = 100;
        }
        else
        {
            if (change.Quantity is not > 0 || (change.Unit != activity.Unit &&
                !(activity.Unit == "litres" && change.Unit == "miles")))
                throw new ArgumentException("Enter a positive reduction in the displayed unit.");
            amount = change.Quantity.Value;
            total = change.Unit == activity.Unit ? activity.Quantity : activity.Miles ?? 0;
            if (change.Unit == "miles" && total <= 0)
                throw new ArgumentException("Record mileage for the whole period or use a percentage instead.");
            if (amount > total)
                throw new ArgumentException($"The {change.Category} reduction exceeds the baseline of {total:G29} {change.Unit}.");
        }

        // Apply the same share throughout the period, preserving each month's factor and price.
        // For journeys this gives total litres × miles avoided / total miles for the same car.
        decimal Avoided(decimal value) => value * amount / total;
        var kg = Avoided(activity.Kg);
        decimal? saved = activity.Cost is decimal cost ? Avoided(cost) : null;
        var after = activity with
        {
            Quantity = activity.Quantity - Avoided(activity.Quantity),
            Miles = activity.Miles is decimal miles ? miles - Avoided(miles) : null,
            Kg = activity.Kg - kg,
            Cost = amount == total ? 0 : activity.Cost - saved,
        };
        var net = saved - change.ExtraMonthly * months;
        decimal? payback = months == 12 && net > 0 ? change.Upfront * 12 / net : null;
        return new(change, change.Upfront <= budget, kg, net, payback,
            months == 12 ? net - change.Upfront : null, Avoided(100),
            new Scenario(baseline.Activities.Select(a => a == activity ? after : a).ToArray()));
    }
}
