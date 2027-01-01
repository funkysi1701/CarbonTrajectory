FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Directory.Build.props ./
COPY src/CarbonTrajectory.Core/*.csproj src/CarbonTrajectory.Core/
COPY src/CarbonTrajectory.Web/*.csproj src/CarbonTrajectory.Web/
RUN dotnet restore src/CarbonTrajectory.Web
COPY src/ src/
RUN dotnet publish src/CarbonTrajectory.Web -c Release --no-restore -o /out -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /out/ ./
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "CarbonTrajectory.Web.dll"]
