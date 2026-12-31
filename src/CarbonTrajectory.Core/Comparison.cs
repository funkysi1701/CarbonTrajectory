namespace CarbonTrajectory.Core;

public sealed record Change(string Category, decimal Percent, decimal Upfront, decimal ExtraMonthly);

public sealed record Option(Change Change, bool Affordable, decimal ReductionKg,
    decimal? NetSavings, decimal? PaybackMonths);

public sealed record Comparison(int Months, Option[] Options)
{
    // Use a full rolling year only when every month covers the selected categories.
    // Otherwise compare one month, without extrapolating a seasonal bill.
    public static Comparison Calculate(Statement[] history, DateOnly end, decimal budget, Change[] changes)
    {
        var current = history.SingleOrDefault(s => s.Usage.Month == end)
            ?? throw new ArgumentException("Choose a month with usage.");
        if (budget is < 0 or > 1000000 || changes.Length is < 1 or > 3 ||
            changes.Any(c => c is null || c.Percent is <= 0 or > 100 ||
                c.Upfront is < 0 or > 1000000 || c.ExtraMonthly is < 0 or > 1000000 ||
                !current.Lines.Any(l => l.Category == c.Category && l.Coverage == null)))
            throw new ArgumentException("Check your budget, costs and reductions.");
        var period = history.Where(s => s.Usage.Month > end.AddMonths(-12) && s.Usage.Month <= end).ToArray();
        if (period.Length != 12 || period.Any(s => changes.Any(c =>
            !s.Lines.Any(l => l.Category == c.Category && l.Coverage == null))))
            period = [current];

        var results = changes.Select(c =>
        {
            var lines = period.Select(s => s.Lines.Single(l => l.Category == c.Category)).ToArray();
            var fraction = c.Percent / 100;
            decimal? net = lines.Any(l => l.Cost is null) ? null :
                lines.Sum(l => l.Cost) * fraction - c.ExtraMonthly * period.Length;
            decimal? payback = net > 0 ? c.Upfront * period.Length / net : null;
            return new Option(c, c.Upfront <= budget, lines.Sum(l => l.Kg) * fraction, net, payback);
        });
        return new(period.Length, results.OrderByDescending(o => o.Affordable)
            .ThenByDescending(o => o.ReductionKg).ToArray());
    }
}
