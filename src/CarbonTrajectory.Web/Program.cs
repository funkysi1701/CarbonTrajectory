using CarbonTrajectory.Core;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapPost("/api/ledger", (LedgerRequest request) =>
{
    try
    {
        if (request.Entries is null || request.Entries.Length > 1200 ||
            request.Entries.Any(u => u is null) ||
            request.Entries.DistinctBy(u => u.Month).Count() != request.Entries.Length)
            return Results.BadRequest("Supply one entry per calendar month.");

        var statements = request.Entries.Select(u => Statement.Calculate(u))
            .OrderBy(s => s.Usage.Month).ToArray();
        var comparison = request.Changes is { } changes
            ? Comparison.Calculate(statements, request.End, request.Budget, changes) : null;
        return Results.Ok(new { statements, comparison });
    }
    catch (ArgumentException error)
    {
        return Results.BadRequest(error.Message);
    }
});

app.Run();

record LedgerRequest(Usage[] Entries, DateOnly End, decimal Budget, Change[]? Changes);
