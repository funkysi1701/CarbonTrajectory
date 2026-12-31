var builder = DistributedApplication.CreateBuilder(args);

builder.AddDotnetProject("web", "../CarbonTrajectory.Web/CarbonTrajectory.Web.csproj")
    .WithHttpHealthCheck("/");

builder.Build().Run();
