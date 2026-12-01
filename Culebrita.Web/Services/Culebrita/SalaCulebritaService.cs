using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using Culebrita.Web.Hubs;
using Microsoft.AspNetCore.SignalR;

namespace Culebrita.Web.Services.Culebrita;

public sealed class JugadorCulebrita
{
    public required string Token { get; init; }
    public required string Nombre { get; set; }
    public string? PlayerId { get; set; }
    public string? ConexionId { get; set; }
    public bool Listo { get; set; }
    public bool Vivo { get; set; } = true;
    public int Puntos { get; set; }
    public DateTimeOffset? DesconectadoDesde { get; set; }
}

public sealed class SalaCulebrita
{
    public required string Codigo { get; init; }
    public JugadorCulebrita?[] Jugadores { get; } = new JugadorCulebrita?[2];
    public string Dificultad { get; set; } = "Normal";
    public string Estado { get; set; } = "lobby";          // lobby | jugando | fin
    public int Partida { get; set; }
    public int Ganador { get; set; }
    public string? Motivo { get; set; }
    public DateTimeOffset InicioEn { get; set; }
    public DateTimeOffset UltimaActividad { get; set; } = DateTimeOffset.UtcNow;
    internal object Candado { get; } = new();

    public IEnumerable<string> Conexiones() =>
        Jugadores.Where(j => j?.ConexionId is not null).Select(j => j!.ConexionId!);
}

public sealed record RespuestaSalaCulebrita(bool Ok, string? Error, string? Codigo, int Slot, string? Token);

public sealed record JugadorCulebritaInfo(string Nombre, bool Conectado, bool Listo, int Puntos, bool Vivo);

public sealed record SalaCulebritaInfo(
    string Codigo, int TuSlot, JugadorCulebritaInfo?[] Jugadores, string Dificultad,
    string Estado, int Partida, int Ganador, string? Motivo, long InicioEnMs);

/// <summary>
/// Culebrita online 1 vs 1. Cada cliente simula su propia culebra (sin lag en el control);
/// el servidor empareja, arranca a los dos a la vez, reenvía cada tablero al rival y decide
/// quién pierde: el primero que muere.
/// </summary>
public sealed class SalaCulebritaService(IHubContext<CulebritaHub> hub, ILogger<SalaCulebritaService> logger)
{
    private const string Alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private const int MaxNombre = 24;
    private const int CuentaAtrasMs = 3000;
    private static readonly TimeSpan GraciaFueraDePartida = TimeSpan.FromSeconds(25);
    private static readonly TimeSpan GraciaEnPartida = TimeSpan.FromSeconds(6);
    private static readonly TimeSpan MaxInactividad = TimeSpan.FromMinutes(30);
    private static readonly HashSet<string> Dificultades = ["Facil", "Normal", "Dificil", "Extremo"];

    private readonly ConcurrentDictionary<string, SalaCulebrita> _salas = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, (string Codigo, int Slot)> _conexiones = new();

    // ================================================================== entrar / salir

    public async Task<RespuestaSalaCulebrita> CrearAsync(string conexionId, string? nombre, string? playerId)
    {
        await SalirAsync(conexionId);
        var jugador = Nuevo(conexionId, nombre, "Anfitrión", playerId);
        SalaCulebrita sala;
        do
        {
            sala = new SalaCulebrita { Codigo = RandomNumberGenerator.GetString(Alfabeto, 5) };
            sala.Jugadores[0] = jugador;
        } while (!_salas.TryAdd(sala.Codigo, sala));

        _conexiones[conexionId] = (sala.Codigo, 1);
        logger.LogInformation("Sala de culebrita {Codigo} creada", sala.Codigo);
        await EnviarSalaAsync(sala);
        return new(true, null, sala.Codigo, 1, jugador.Token);
    }

    public async Task<RespuestaSalaCulebrita> UnirseAsync(string conexionId, string? codigo, string? nombre, string? playerId)
    {
        var c = Normalizar(codigo);
        if (c.Length == 0) return Error("Escribe el código de la sala.");
        if (!_salas.TryGetValue(c, out var sala)) return Error("No existe ninguna sala con ese código.");

        if (_conexiones.TryGetValue(conexionId, out var actual))
        {
            if (string.Equals(actual.Codigo, c, StringComparison.OrdinalIgnoreCase))
                return actual.Slot == 1 ? Error("Esa es tu propia sala: pásale el código a tu rival.")
                    : new(true, null, sala.Codigo, actual.Slot, sala.Jugadores[actual.Slot - 1]?.Token);
            await SalirAsync(conexionId);
        }

        JugadorCulebrita jugador;
        lock (sala.Candado)
        {
            if (sala.Jugadores[1] is { } ocupado)
                return Error(ocupado.ConexionId is null
                    ? "El invitado de esa sala se desconectó hace poco y tiene unos segundos para volver. Prueba en un momento."
                    : "Esa sala ya tiene dos jugadores.");
            jugador = Nuevo(conexionId, nombre, "Invitado", playerId);
            sala.Jugadores[1] = jugador;
            sala.Jugadores[0]!.Listo = false;
            sala.Estado = "lobby";
            sala.UltimaActividad = DateTimeOffset.UtcNow;
        }

        _conexiones[conexionId] = (sala.Codigo, 2);
        await EnviarSalaAsync(sala);
        return new(true, null, sala.Codigo, 2, jugador.Token);
    }

    public async Task<RespuestaSalaCulebrita> ReconectarAsync(string conexionId, string? codigo, string? token)
    {
        if (string.IsNullOrWhiteSpace(token) || !_salas.TryGetValue(Normalizar(codigo), out var sala))
            return Error("La sala ya no existe.");

        int slot = 0;
        lock (sala.Candado)
        {
            for (int i = 0; i < 2; i++)
            {
                var j = sala.Jugadores[i];
                if (j is null || !CryptographicOperations.FixedTimeEquals(
                        System.Text.Encoding.UTF8.GetBytes(j.Token), System.Text.Encoding.UTF8.GetBytes(token)))
                    continue;
                if (j.ConexionId is not null && j.ConexionId != conexionId)
                    _conexiones.TryRemove(j.ConexionId, out _);
                j.ConexionId = conexionId;
                j.DesconectadoDesde = null;
                slot = i + 1;
                break;
            }
        }
        if (slot == 0) return Error("Ya no tienes sitio en esa sala.");

        _conexiones[conexionId] = (sala.Codigo, slot);
        await EnviarSalaAsync(sala);
        return new(true, null, sala.Codigo, slot, token);
    }

    public async Task SalirAsync(string conexionId)
    {
        if (!_conexiones.TryRemove(conexionId, out var info) || !_salas.TryGetValue(info.Codigo, out var sala)) return;
        await QuitarAsync(sala, info.Slot, "salio");
    }

    public async Task DesconectadoAsync(string conexionId)
    {
        if (!_conexiones.TryRemove(conexionId, out var info) || !_salas.TryGetValue(info.Codigo, out var sala)) return;
        lock (sala.Candado)
        {
            var j = sala.Jugadores[info.Slot - 1];
            if (j is null || j.ConexionId != conexionId) return;
            j.ConexionId = null;
            j.DesconectadoDesde = DateTimeOffset.UtcNow;
            j.Listo = false;
        }
        await EnviarSalaAsync(sala);
    }

    private async Task QuitarAsync(SalaCulebrita sala, int slot, string motivo)
    {
        // Si abandona en plena partida, gana el otro
        await TerminarSiJugandoAsync(sala, perdedor: slot, motivo == "salio" ? "abandono" : "desconexion");

        if (slot == 1)
        {
            _salas.TryRemove(sala.Codigo, out _);
            string? invitado;
            lock (sala.Candado)
            {
                invitado = sala.Jugadores[1]?.ConexionId;
                sala.Jugadores[0] = sala.Jugadores[1] = null;
            }
            if (invitado is not null)
            {
                _conexiones.TryRemove(invitado, out _);
                await Enviar(hub.Clients.Client(invitado), "SalaCerrada",
                    motivo == "inactividad" ? "La sala se cerró por inactividad." : "El anfitrión cerró la sala.");
            }
            return;
        }

        string? anfitrion;
        lock (sala.Candado)
        {
            if (sala.Jugadores[1]?.ConexionId is { } c) _conexiones.TryRemove(c, out _);
            sala.Jugadores[1] = null;
            if (sala.Jugadores[0] is { } h) h.Listo = false;
            sala.Estado = "lobby";
            anfitrion = sala.Jugadores[0]?.ConexionId;
        }
        if (anfitrion is not null)
            await Enviar(hub.Clients.Client(anfitrion), "RivalSalio",
                motivo == "salio" ? "Tu rival salió de la sala." : "Tu rival se desconectó y no volvió.");
        await EnviarSalaAsync(sala);
    }

    // ================================================================== lobby

    public async Task MarcarListoAsync(string conexionId, bool listo)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return;
        object? comienzo = null;
        string[] destinos = [];
        lock (sala.Candado)
        {
            if (sala.Estado == "jugando") return;
            var j = sala.Jugadores[slot - 1];
            if (j is null) return;
            j.Listo = listo;
            sala.UltimaActividad = DateTimeOffset.UtcNow;

            if (sala.Jugadores is [{ Listo: true, ConexionId: not null } a, { Listo: true, ConexionId: not null } b])
            {
                a.Listo = b.Listo = false;
                a.Vivo = b.Vivo = true;
                a.Puntos = b.Puntos = 0;
                sala.Partida++;
                sala.Estado = "jugando";
                sala.Ganador = 0;
                sala.Motivo = null;
                sala.InicioEn = DateTimeOffset.UtcNow.AddMilliseconds(CuentaAtrasMs);
                comienzo = new
                {
                    partida = sala.Partida,
                    semilla = RandomNumberGenerator.GetInt32(1, int.MaxValue),
                    dificultad = sala.Dificultad,
                    cuentaMs = CuentaAtrasMs
                };
                destinos = sala.Conexiones().ToArray();
            }
        }

        if (comienzo is not null)
            await Enviar(hub.Clients.Clients(destinos), "Comienza", comienzo);
        await EnviarSalaAsync(sala);
    }

    public async Task ConfigurarAsync(string conexionId, string? dificultad)
    {
        if (!Buscar(conexionId, out var sala, out var slot) || slot != 1) return;
        lock (sala.Candado)
        {
            if (sala.Estado == "jugando" || dificultad is null || !Dificultades.Contains(dificultad)) return;
            sala.Dificultad = dificultad;
        }
        await EnviarSalaAsync(sala);
    }

    // ================================================================== partida

    /// <summary>Tablero del jugador (lo reenvía tal cual al rival).</summary>
    public Task EstadoAsync(string conexionId, JsonElement estado)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return Task.CompletedTask;
        string? rival;
        bool cambioPuntos = false;
        lock (sala.Candado)
        {
            if (sala.Estado != "jugando") return Task.CompletedTask;
            var j = sala.Jugadores[slot - 1]!;
            if (estado.ValueKind == JsonValueKind.Object && estado.TryGetProperty("p", out var p) && p.TryGetInt32(out var puntos) && puntos != j.Puntos)
            {
                j.Puntos = Math.Max(0, puntos);
                cambioPuntos = true;
            }
            rival = sala.Jugadores[2 - slot]?.ConexionId;
            sala.UltimaActividad = DateTimeOffset.UtcNow;
        }
        var t = rival is null ? Task.CompletedTask : Enviar(hub.Clients.Client(rival), "Rival", estado);
        return cambioPuntos ? Task.WhenAll(t, EnviarSalaAsync(sala)) : t;
    }

    /// <summary>El jugador chocó. El primero en morir pierde.</summary>
    public async Task MuerteAsync(string conexionId, int puntos, string? motivo)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return;
        lock (sala.Candado)
        {
            if (sala.Jugadores[slot - 1] is { } j) j.Puntos = Math.Max(j.Puntos, puntos);
        }
        await TerminarSiJugandoAsync(sala, slot, motivo is "abandono" or "recarga" ? motivo : "choque");
    }

    private async Task TerminarSiJugandoAsync(SalaCulebrita sala, int perdedor, string motivo)
    {
        object? fin = null;
        string[] destinos;
        lock (sala.Candado)
        {
            if (sala.Estado != "jugando") return;
            sala.Estado = "fin";
            sala.Ganador = perdedor == 1 ? 2 : 1;
            sala.Motivo = motivo;
            if (sala.Jugadores[perdedor - 1] is { } p) p.Vivo = false;
            fin = new
            {
                partida = sala.Partida,
                ganador = sala.Ganador,
                motivo,
                puntos = sala.Jugadores.Select(j => j?.Puntos ?? 0).ToArray()
            };
            destinos = sala.Conexiones().ToArray();
        }
        await Enviar(hub.Clients.Clients(destinos), "Fin", fin);
        await EnviarSalaAsync(sala);
    }

    public string? PlayerIdDe(string codigo, int slot)
    {
        if (slot is < 1 or > 2 || !_salas.TryGetValue(Normalizar(codigo), out var sala)) return null;
        lock (sala.Candado) return sala.Jugadores[slot - 1]?.PlayerId;
    }

    /// <summary>Quita a quien no volvió y cierra salas abandonadas (lo llama un servicio en segundo plano).</summary>
    public async Task LimpiarAsync()
    {
        var ahora = DateTimeOffset.UtcNow;
        foreach (var sala in _salas.Values)
        {
            var quitar = new List<(int Slot, string Motivo)>();
            lock (sala.Candado)
            {
                if (ahora - sala.UltimaActividad > MaxInactividad)
                    quitar.Add((1, "inactividad"));
                else
                    for (int i = 1; i >= 0; i--)
                    {
                        if (sala.Jugadores[i] is not { DesconectadoDesde: { } desde }) continue;
                        var gracia = sala.Estado == "jugando" ? GraciaEnPartida : GraciaFueraDePartida;
                        if (ahora - desde > gracia) quitar.Add((i + 1, "desconexion"));
                    }
            }
            foreach (var (slot, motivo) in quitar)
            {
                await QuitarAsync(sala, slot, motivo);
                if (slot == 1) break;
            }
        }
    }

    // ================================================================== ayudas

    public async Task EnviarSalaAsync(SalaCulebrita sala)
    {
        var envios = new List<(string, SalaCulebritaInfo)>();
        lock (sala.Candado)
        {
            var js = sala.Jugadores.Select(j => j is null ? null
                : new JugadorCulebritaInfo(j.Nombre, j.ConexionId is not null, j.Listo, j.Puntos, j.Vivo)).ToArray();
            for (int i = 0; i < 2; i++)
                if (sala.Jugadores[i]?.ConexionId is { } c)
                    envios.Add((c, new SalaCulebritaInfo(sala.Codigo, i + 1, js, sala.Dificultad, sala.Estado,
                        sala.Partida, sala.Ganador, sala.Motivo, sala.InicioEn.ToUnixTimeMilliseconds())));
        }
        foreach (var (c, info) in envios)
            await Enviar(hub.Clients.Client(c), "Sala", info);
    }

    private async Task Enviar(IClientProxy cliente, string metodo, object? arg)
    {
        try { await cliente.SendAsync(metodo, arg); }
        catch (Exception ex) { logger.LogDebug(ex, "Fallo enviando {Metodo}", metodo); }
    }

    private bool Buscar(string conexionId, out SalaCulebrita sala, out int slot)
    {
        if (_conexiones.TryGetValue(conexionId, out var info) && _salas.TryGetValue(info.Codigo, out var s))
        {
            sala = s;
            slot = info.Slot;
            return true;
        }
        sala = null!;
        slot = 0;
        return false;
    }

    private static JugadorCulebrita Nuevo(string conexionId, string? nombre, string porDefecto, string? playerId)
    {
        var limpio = (nombre ?? "").Trim();
        if (limpio.Length == 0) limpio = porDefecto;
        if (limpio.Length > MaxNombre) limpio = limpio[..MaxNombre];
        return new JugadorCulebrita
        {
            Token = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)),
            Nombre = limpio,
            PlayerId = string.IsNullOrWhiteSpace(playerId) || playerId.Length > 80 ? null : playerId,
            ConexionId = conexionId
        };
    }

    private static RespuestaSalaCulebrita Error(string m) => new(false, m, null, 0, null);

    public static string Normalizar(string? codigo) =>
        new string((codigo ?? "").Where(char.IsLetterOrDigit).ToArray()).ToUpperInvariant();
}

/// <summary>Limpieza periódica de salas de culebrita.</summary>
public sealed class CulebritaLimpiezaService(SalaCulebritaService salas, ILogger<CulebritaLimpiezaService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try { await salas.LimpiarAsync(); }
            catch (Exception ex) { logger.LogError(ex, "Error limpiando salas de culebrita"); }
        }
    }
}
