using System.Text.Json;
using Culebrita.Web.Services.Buscaminas;
using Microsoft.AspNetCore.SignalR;

namespace Culebrita.Web.Hubs;

/// <summary>
/// Hub del buscaminas online. Cliente → servidor: CrearSala, UnirseSala, Reconectar, SalirSala,
/// Listo, Configurar, Progreso (casillas abiertas), Resultado (gano | mina | recarga).
/// Servidor → cliente: "Sala", "Comienza", "Rival", "Fin", "RivalSalio", "SalaCerrada".
/// </summary>
public sealed class BuscaminasHub(SalaBuscaminasService salas) : Hub
{
    public Task<RespuestaSalaBuscaminas> CrearSala(string? nombre, string? playerId) =>
        salas.CrearAsync(Context.ConnectionId, nombre, playerId);

    public Task<RespuestaSalaBuscaminas> UnirseSala(string? codigo, string? nombre, string? playerId) =>
        salas.UnirseAsync(Context.ConnectionId, codigo, nombre, playerId);

    public Task<RespuestaSalaBuscaminas> Reconectar(string? codigo, string? token) =>
        salas.ReconectarAsync(Context.ConnectionId, codigo, token);

    public Task SalirSala() => salas.SalirAsync(Context.ConnectionId);

    public Task Listo(bool listo) => salas.MarcarListoAsync(Context.ConnectionId, listo);

    public Task Configurar(string? dificultad) => salas.ConfigurarAsync(Context.ConnectionId, dificultad);

    public Task Progreso(JsonElement progreso) => salas.ProgresoAsync(Context.ConnectionId, progreso);

    public Task Resultado(int partida, string? resultado, int tiempoMs) =>
        salas.ResultadoAsync(Context.ConnectionId, partida, resultado, tiempoMs);

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await salas.DesconectadoAsync(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }
}
