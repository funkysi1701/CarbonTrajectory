using System.Net;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace CarbonTrajectory.Web.Tests;

public class OctopusAccessTests
{
    private const string Host = "carbontrajectory.funkysi1701.com";

    [Theory]
    [InlineData("localhost:5187", "127.0.0.1", true)]
    [InlineData("127.0.0.1", "127.0.0.1", true)]
    [InlineData("[::1]:5187", "::1", true)]
    [InlineData("localhost", "192.168.1.2", false)]
    [InlineData("other.example", "127.0.0.1", false)]
    public void LocalImportsRequireLoopback(string host, string ip, bool allowed)
    {
        var context = new DefaultHttpContext();
        context.Request.Host = new HostString(host);
        context.Connection.RemoteIpAddress = IPAddress.Parse(ip);
        Assert.Equal(allowed, OctopusAccess.Allowed(context, null));
    }

    [Theory]
    [InlineData(Host, "https", "https://" + Host, true)]
    [InlineData(Host + ":443", "https", "https://" + Host, true)]
    [InlineData(Host, "http", "https://" + Host, false)]
    [InlineData(Host, "https", "https://other.example", false)]
    [InlineData(Host + ".example", "https", "https://" + Host, false)]
    [InlineData(Host + ":8080", "https", "https://" + Host, false)]
    public void LanImportsRequireConfiguredHttpsSite(string host, string proto, string origin, bool allowed)
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse("10.42.1.2");
        context.Request.Scheme = "http";
        context.Request.Host = new HostString(host);
        context.Request.Headers["X-Forwarded-Proto"] = proto;
        context.Request.Headers.Origin = origin;
        Assert.False(OctopusAccess.Allowed(context, null));
        Assert.Equal(allowed, OctopusAccess.Allowed(context, Host));
    }
}
