using System.Text.Json;
using Culebrita.Web.Services.Culebrita;
using Microsoft.AspNetCore.SignalR;

namespace Culebrita.Web.Hubs;

/// <summary>
/// Hub de la culebrita online. Cliente → servidor: CrearSala, UnirseSala, Reconectar, SalirSala,
/// Listo, Configurar, Estado (tablero propio en cada paso), Muerte.
/// Servidor → cliente: "Sala", "Comienza", "Rival" (tablero del rival), "Fin", "RivalSalio", "SalaCerrada".
/// </summary>
public sealed class CulebritaHub(SalaCulebritaService salas) : Hub
{
    public Task<RespuestaSalaCulebrita> CrearSala(string? nombre, string? playerId) =>
        salas.CrearAsync(Context.ConnectionId, nombre, playerId);

    public Task<RespuestaSalaCulebrita> UnirseSala(string? codigo, string? nombre, string? playerId) =>
        salas.UnirseAsync(Context.ConnectionId, codigo, nombre, playerId);

    public Task<RespuestaSalaCulebrita> Reconectar(string? codigo, string? token) =>
        salas.ReconectarAsync(Context.ConnectionId, codigo, token);

    public Task SalirSala() => salas.SalirAsync(Context.ConnectionId);

    public Task Listo(bool listo) => salas.MarcarListoAsync(Context.ConnectionId, listo);

    public Task Configurar(string? dificultad) => salas.ConfigurarAsync(Context.ConnectionId, dificultad);

    public Task Estado(JsonElement estado) => salas.EstadoAsync(Context.ConnectionId, estado);

    public Task Muerte(int puntos, string? motivo) => salas.MuerteAsync(Context.ConnectionId, puntos, motivo);

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await salas.DesconectadoAsync(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }
}
