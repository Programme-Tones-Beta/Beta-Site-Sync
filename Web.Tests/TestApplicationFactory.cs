using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace SiteSyncTracker.Web.Tests;

public sealed class TestApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _databaseDirectory = Path.Combine(Path.GetTempPath(), "SiteSyncTrackerTests", Guid.NewGuid().ToString("N"));

    public bool Subscribed { get; set; } = true;
    private sealed class TestAccess(TestApplicationFactory factory) : ICloudAccess
    {
        public bool Ready => true;
        public Task<bool> Allowed(HttpContext ctx) => Task.FromResult(factory.Subscribed);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        Directory.CreateDirectory(_databaseDirectory);
        builder.UseEnvironment("Testing");
        builder.ConfigureServices(services => services.AddSingleton<ICloudAccess>(new TestAccess(this)));
        builder.ConfigureAppConfiguration((_, configuration) =>
        {
            configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:Inventory"] = $"Data Source={Path.Combine(_databaseDirectory, "inventory.db")}",
                ["ConnectionStrings:Identity"] = $"Data Source={Path.Combine(_databaseDirectory, "identity.db")}",
                ["Admin:Email"] = "",
                ["Admin:Password"] = ""
            });
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try
        {
            if (Directory.Exists(_databaseDirectory)) Directory.Delete(_databaseDirectory, recursive: true);
        }
        catch (IOException)
        {
        }
    }
}
