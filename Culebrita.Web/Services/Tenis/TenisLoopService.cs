using System.Diagnostics;

namespace Culebrita.Web.Services.Tenis;

/// <summary>
/// Reloj del tenis online: hace avanzar la simulación de todas las salas (~60 ticks/s, con
/// paso fijo interno de 1/120 s) y cada pocos segundos limpia salas abandonadas.
/// </summary>
public sealed class TenisLoopService(SalaTenisService salas, ILogger<TenisLoopService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(15));
        var reloj = Stopwatch.StartNew();
        var anterior = reloj.Elapsed.TotalSeconds;
        var proximaLimpieza = anterior + 5;

        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            var ahora = reloj.Elapsed.TotalSeconds;
            var dt = ahora - anterior;
            anterior = ahora;

            try
            {
                salas.Tick(dt);

                if (ahora >= proximaLimpieza)
                {
                    proximaLimpieza = ahora + 5;
                    await salas.LimpiarAsync();
                }
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Error en el bucle del tenis online");
            }
        }
    }
}
