using CarbonTrajectory.Core;
using CarbonTrajectory.Web;
using System.Net;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddHealthChecks();
builder.Services.AddHttpClient<OctopusClient>(client =>
{
    client.BaseAddress = new Uri("https://api.oegb-kraken.energy/v1/");
    client.Timeout = TimeSpan.FromSeconds(30);
}).RemoveAllLoggers().ConfigurePrimaryHttpMessageHandler(() =>
    new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();
app.MapHealthChecks("/healthz");

app.MapPost("/api/octopus/preview", async (OctopusRequest request, OctopusClient octopus, HttpContext context) =>
{
    context.Response.Headers.CacheControl = "no-store";
    if (context.Connection.RemoteIpAddress is not { } ip || !IPAddress.IsLoopback(ip) ||
        context.Request.Host.Host is not ("localhost" or "127.0.0.1" or "[::1]"))
        return Results.BadRequest("Open Carbon Trajectory on localhost to use Octopus.");

    try
    {
        return Results.Ok(await octopus.Preview(request, context.RequestAborted));
    }
    catch (OctopusException error)
    {
        return Results.BadRequest(error.Message);
    }
    catch (Exception error) when (error is HttpRequestException or TaskCanceledException
        or System.Text.Json.JsonException or OverflowException)
    {
        return Results.Json("Could not read data from Octopus. Please try again later.", statusCode: 502);
    }
});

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
