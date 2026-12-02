using Culebrita.Web.Components;
using Culebrita.Web.Hubs;
using Culebrita.Web.Services;
using Culebrita.Web.Services.Tenis;
using Culebrita.Web.Services.Culebrita;
using Culebrita.Web.Services.Buscaminas;
using Microsoft.AspNetCore.HttpOverrides;

CargarArchivoEnv();

var builder = WebApplication.CreateBuilder(args);

var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port) && string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("ASPNETCORE_URLS")))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

// Add services to the container.
builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();
builder.Services.AddSignalR(options =>
{
    options.MaximumReceiveMessageSize = 256 * 1024;
})
.AddHubOptions<TenisHub>(options =>
{
    // Tenis online: detectar caídas rápido (el cliente manda keep-alive cada 4 s y espera 12 s)
    options.KeepAliveInterval = TimeSpan.FromSeconds(5);
    options.ClientTimeoutInterval = TimeSpan.FromSeconds(15);
    options.MaximumReceiveMessageSize = 16 * 1024;
})
.AddHubOptions<CulebritaHub>(options =>
{
    options.KeepAliveInterval = TimeSpan.FromSeconds(5);
    options.ClientTimeoutInterval = TimeSpan.FromSeconds(15);
    options.MaximumReceiveMessageSize = 64 * 1024; // el tablero crece con la culebra
})
.AddHubOptions<BuscaminasHub>(options =>
{
    options.KeepAliveInterval = TimeSpan.FromSeconds(5);
    options.ClientTimeoutInterval = TimeSpan.FromSeconds(15);
    options.MaximumReceiveMessageSize = 16 * 1024;
});
builder.Services.AddSingleton<RankingService>();
builder.Services.AddSingleton<SalaTenisService>();
builder.Services.AddHostedService<TenisLoopService>();
builder.Services.AddSingleton<SalaCulebritaService>();
builder.Services.AddHostedService<CulebritaLimpiezaService>();
builder.Services.AddSingleton<SalaBuscaminasService>();
builder.Services.AddHostedService<BuscaminasLimpiezaService>();

var app = builder.Build();

var forwardedOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
};
forwardedOptions.KnownIPNetworks.Clear();
forwardedOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedOptions);

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error", createScopeForErrors: true);
    app.UseHsts();
}

var runningInContainer = string.Equals(
    Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER"),
    "true",
    StringComparison.OrdinalIgnoreCase);

if (!runningInContainer && string.IsNullOrWhiteSpace(port))
{
    app.UseHttpsRedirection();
}

app.UseStatusCodePagesWithReExecute("/not-found", createScopeForStatusCodePages: true);
app.UseAntiforgery();

app.MapGet("/health", () => Results.Ok("ok"));

app.MapStaticAssets();
app.MapHub<TenisHub>("/hubs/tenis");
app.MapHub<CulebritaHub>("/hubs/culebrita");
app.MapHub<BuscaminasHub>("/hubs/buscaminas");
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

app.Run();

static void CargarArchivoEnv()
{
    var directorio = new DirectoryInfo(Directory.GetCurrentDirectory());
    while (directorio is not null)
    {
        var rutaEnv = Path.Combine(directorio.FullName, ".env");
        if (File.Exists(rutaEnv))
        {
            foreach (var linea in File.ReadAllLines(rutaEnv))
            {
                var limpia = linea.Trim();
                if (limpia.Length == 0 || limpia.StartsWith('#'))
                    continue;

                var idx = limpia.IndexOf('=');
                if (idx <= 0)
                    continue;

                var clave = limpia[..idx].Trim();
                var valor = limpia[(idx + 1)..].Trim().Trim('"');

                if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(clave)))
                    Environment.SetEnvironmentVariable(clave, valor);
            }
            break;
        }

        directorio = directorio.Parent;
    }
}
