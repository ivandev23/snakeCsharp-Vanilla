using Culebrita.Web.Services.Tenis;
using Microsoft.AspNetCore.SignalR;

namespace Culebrita.Web.Hubs;

/// <summary>
/// Hub del tenis online. Es solo la "puerta": toda la lógica vive en <see cref="SalaTenisService"/>.
///
/// Cliente → servidor: CrearSala, UnirseSala, Reconectar, SalirSala, Listo, Configurar,
///                     Visibilidad, Posicion (~30/s), Accion (golpes), Latencia.
/// Servidor → cliente: "Estado" (foto del partido ~30/s), "Sala" (lobby), "RivalSalio", "SalaCerrada".
/// </summary>
public sealed class TenisHub(SalaTenisService salas) : Hub
{
    public Task<RespuestaSala> CrearSala(string? nombre, string? playerId) =>
        salas.CrearAsync(Context.ConnectionId, nombre, playerId);

    public Task<RespuestaSala> UnirseSala(string? codigo, string? nombre, string? playerId) =>
        salas.UnirseAsync(Context.ConnectionId, codigo, nombre, playerId);

    public Task<RespuestaSala> Reconectar(string? codigo, string? token) =>
        salas.ReconectarAsync(Context.ConnectionId, codigo, token);

    public Task SalirSala() => salas.SalirAsync(Context.ConnectionId);

    public Task Listo(bool listo) => salas.MarcarListoAsync(Context.ConnectionId, listo);

    public Task Configurar(string? cancha, string? ambiente, int juegos) =>
        salas.ConfigurarAsync(Context.ConnectionId, cancha, ambiente, juegos);

    public Task Visibilidad(bool oculta) => salas.VisibilidadAsync(Context.ConnectionId, oculta);

    public void Posicion(int seq, double x, double y, double vx, double vy) =>
        salas.Posicion(Context.ConnectionId, seq, x, y, vx, vy);

    public void Accion(int id, double tx, double ty, bool potente, double bx, double by, double bz) =>
        salas.Accion(Context.ConnectionId, id, tx, ty, potente, bx, by, bz);

    /// <summary>El cliente mide su RTT con esta llamada y lo reporta en la siguiente.</summary>
    public long Latencia(int rttMs)
    {
        if (rttMs > 0) salas.Latencia(Context.ConnectionId, rttMs);
        return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await salas.DesconectadoAsync(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }
}
