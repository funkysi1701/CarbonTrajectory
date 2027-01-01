using System.Net;

namespace CarbonTrajectory.Web;

public static class OctopusAccess
{
    public static bool Allowed(HttpContext context, string? httpsHost)
    {
        var request = context.Request;
        if (request.Host.Host is "localhost" or "127.0.0.1" or "[::1]")
            return context.Connection.RemoteIpAddress is { } ip && IPAddress.IsLoopback(ip);

        // Only the LAN deployment opts in. Its NetworkPolicy admits traffic solely
        // from Traefik, which terminates TLS and sets X-Forwarded-Proto.
        return !string.IsNullOrEmpty(httpsHost) &&
            string.Equals(request.Host.Host, httpsHost, StringComparison.OrdinalIgnoreCase) &&
            request.Host.Port is null or 443 &&
            (request.IsHttps || request.Headers["X-Forwarded-Proto"] == "https") &&
            (request.Headers.Origin.Count == 0 || request.Headers.Origin == $"https://{httpsHost}");
    }
}
