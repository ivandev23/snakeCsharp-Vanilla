using System.Text.Json;
using Culebrita.Web.Services;
using Microsoft.AspNetCore.SignalR;

namespace Culebrita.Web.Hubs;

/// <summary>
/// Hub del tenis online. El servidor NO simula el partido: solo empareja por código y
/// reenvía mensajes entre los dos navegadores.
///   - Anfitrión → invitado: "Estado" (foto del partido ~30 veces por segundo).
///   - Invitado → anfitrión: "Entrada" (posición de su jugadora y golpes).
/// </summary>
public sealed class TenisHub(SalaTenisService salas, ILogger<TenisHub> logger) : Hub
{
    private const int MaxNombre = 24;

    public sealed record RespuestaUnion(bool Ok, string? Error, string? Codigo, string? RivalNombre);

    public async Task<string> CrearSala(string? nombre)
    {
        await SalirInternoAsync();
        var sala = salas.Crear(Context.ConnectionId, LimpiarNombre(nombre));
        logger.LogInformation("Sala de tenis {Codigo} creada", sala.Codigo);
        return sala.Codigo;
    }

    public async Task<RespuestaUnion> UnirseSala(string? codigo, string? nombre)
    {
        var codigoLimpio = SalaTenisService.NormalizarCodigo(codigo);
        if (codigoLimpio.Length == 0)
            return new(false, "Escribe el código de la sala.", null, null);

        var actual = salas.ObtenerPorConexion(Context.ConnectionId);
        if (actual is not null && !string.Equals(actual.Codigo, codigoLimpio, StringComparison.OrdinalIgnoreCase))
            await SalirInternoAsync();

        var nombreLimpio = LimpiarNombre(nombre);
        var (resultado, sala) = salas.Unirse(codigoLimpio, Context.ConnectionId, nombreLimpio);

        switch (resultado)
        {
            case ResultadoUnion.NoExiste:
                return new(false, "No existe ninguna sala con ese código.", null, null);
            case ResultadoUnion.Llena:
                return new(false, "Esa sala ya tiene dos jugadores.", null, null);
            case ResultadoUnion.EsTuSala:
                return new(false, "Esa es tu propia sala: pásale el código a tu rival.", null, null);
        }

        await Clients.Client(sala!.AnfitrionConexionId).SendAsync("RivalUnido", nombreLimpio);
        return new(true, null, sala.Codigo, sala.AnfitrionNombre);
    }

    /// <summary>Anfitrión → invitado. Se reenvía tal cual, sin deserializar el contenido.</summary>
    public Task EnviarEstado(JsonElement estado)
    {
        var sala = salas.ObtenerPorConexion(Context.ConnectionId);
        if (sala is null || sala.AnfitrionConexionId != Context.ConnectionId || sala.InvitadoConexionId is not { } invitado)
            return Task.CompletedTask;

        return Clients.Client(invitado).SendAsync("Estado", estado);
    }

    /// <summary>Invitado → anfitrión.</summary>
    public Task EnviarEntrada(JsonElement entrada)
    {
        var sala = salas.ObtenerPorConexion(Context.ConnectionId);
        if (sala is null || sala.InvitadoConexionId != Context.ConnectionId)
            return Task.CompletedTask;

        return Clients.Client(sala.AnfitrionConexionId).SendAsync("Entrada", entrada);
    }

    public Task SalirSala() => SalirInternoAsync();

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await SalirInternoAsync();
        await base.OnDisconnectedAsync(exception);
    }

    private async Task SalirInternoAsync()
    {
        var (sala, eraAnfitrion, avisarA) = salas.Salir(Context.ConnectionId);
        if (sala is null) return;

        if (eraAnfitrion)
            logger.LogInformation("Sala de tenis {Codigo} cerrada", sala.Codigo);

        if (avisarA is not null)
            await Clients.Client(avisarA).SendAsync(eraAnfitrion ? "AnfitrionSalio" : "RivalSalio");
    }

    private static string LimpiarNombre(string? nombre)
    {
        var limpio = (nombre ?? "").Trim();
        if (limpio.Length == 0) return "Invitado";
        return limpio.Length > MaxNombre ? limpio[..MaxNombre] : limpio;
    }
}
