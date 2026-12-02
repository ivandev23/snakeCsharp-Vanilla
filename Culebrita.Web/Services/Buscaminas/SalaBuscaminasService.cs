using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using Culebrita.Web.Hubs;
using Microsoft.AspNetCore.SignalR;

namespace Culebrita.Web.Services.Buscaminas;

public sealed class JugadorBuscaminas
{
    public required string Token { get; init; }
    public required string Nombre { get; set; }
    public string? PlayerId { get; set; }
    public string? ConexionId { get; set; }
    public bool Listo { get; set; }
    public double Progreso { get; set; }
    public int? TiempoMs { get; set; }
    public DateTimeOffset? DesconectadoDesde { get; set; }
}

public sealed class SalaBuscaminas
{
    public required string Codigo { get; init; }
    public JugadorBuscaminas?[] Jugadores { get; } = new JugadorBuscaminas?[2];
    public string Dificultad { get; set; } = "Normal";
    public string Estado { get; set; } = "lobby";   // lobby | jugando | fin
    public int Partida { get; set; }
    public int Ganador { get; set; }
    public string? Motivo { get; set; }
    public DateTimeOffset UltimaActividad { get; set; } = DateTimeOffset.UtcNow;
    internal object Candado { get; } = new();

    public IEnumerable<string> Conexiones() =>
        Jugadores.Where(j => j?.ConexionId is not null).Select(j => j!.ConexionId!);
}

public sealed record RespuestaSalaBuscaminas(bool Ok, string? Error, string? Codigo, int Slot, string? Token, string? Estado, int Partida);

public sealed record JugadorBuscaminasInfo(string Nombre, bool Conectado, bool Listo, double Progreso, int? TiempoMs);

public sealed record SalaBuscaminasInfo(
    string Codigo, int TuSlot, JugadorBuscaminasInfo?[] Jugadores, string Dificultad,
    string Estado, int Partida, int Ganador, string? Motivo);

/// <summary>
/// Buscaminas online 1 vs 1 (carrera). Los dos reciben el MISMO tablero (misma semilla y misma
/// casilla de salida, ya abierta). Gana quien lo despeja primero; pisar una mina es perder.
/// Cada cliente juega en local y avisa al servidor; el servidor decide con el primer resultado.
/// </summary>
public sealed class SalaBuscaminasService(IHubContext<BuscaminasHub> hub, ILogger<SalaBuscaminasService> logger)
{
    private const string Alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private const int MaxNombre = 24;
    private const int CuentaAtrasMs = 3000;
    private static readonly TimeSpan GraciaFueraDePartida = TimeSpan.FromSeconds(25);
    private static readonly TimeSpan GraciaEnPartida = TimeSpan.FromSeconds(20); // en partida se puede recargar y seguir
    private static readonly TimeSpan MaxInactividad = TimeSpan.FromMinutes(30);

    // Igual que DIFFS en buscaminas.js
    private static readonly Dictionary<string, (int Cols, int Rows)> Tableros = new()
    {
        ["Facil"] = (9, 9),
        ["Normal"] = (16, 16),
        ["Dificil"] = (30, 16)
    };

    private readonly ConcurrentDictionary<string, SalaBuscaminas> _salas = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, (string Codigo, int Slot)> _conexiones = new();

    // ================================================================== entrar / salir

    public async Task<RespuestaSalaBuscaminas> CrearAsync(string conexionId, string? nombre, string? playerId)
    {
        await SalirAsync(conexionId);
        var jugador = Nuevo(conexionId, nombre, "Anfitrión", playerId);
        SalaBuscaminas sala;
        do
        {
            sala = new SalaBuscaminas { Codigo = RandomNumberGenerator.GetString(Alfabeto, 5) };
            sala.Jugadores[0] = jugador;
        } while (!_salas.TryAdd(sala.Codigo, sala));

        _conexiones[conexionId] = (sala.Codigo, 1);
        logger.LogInformation("Sala de buscaminas {Codigo} creada", sala.Codigo);
        await EnviarSalaAsync(sala);
        return Ok(sala, 1, jugador.Token);
    }

    public async Task<RespuestaSalaBuscaminas> UnirseAsync(string conexionId, string? codigo, string? nombre, string? playerId)
    {
        var c = Normalizar(codigo);
        if (c.Length == 0) return Error("Escribe el código de la sala.");
        if (!_salas.TryGetValue(c, out var sala)) return Error("No existe ninguna sala con ese código.");

        if (_conexiones.TryGetValue(conexionId, out var actual))
        {
            if (string.Equals(actual.Codigo, c, StringComparison.OrdinalIgnoreCase))
                return actual.Slot == 1 ? Error("Esa es tu propia sala: pásale el código a tu rival.")
                    : Ok(sala, actual.Slot, sala.Jugadores[actual.Slot - 1]?.Token);
            await SalirAsync(conexionId);
        }

        JugadorBuscaminas jugador;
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
        return Ok(sala, 2, jugador.Token);
    }

    public async Task<RespuestaSalaBuscaminas> ReconectarAsync(string conexionId, string? codigo, string? token)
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
        return Ok(sala, slot, token);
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

    private async Task QuitarAsync(SalaBuscaminas sala, int slot, string motivo)
    {
        await TerminarAsync(sala, ganador: slot == 1 ? 2 : 1, motivo == "salio" ? "abandono" : "desconexion", partida: null);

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
                a.Progreso = b.Progreso = 0;
                a.TiempoMs = b.TiempoMs = null;
                sala.Partida++;
                sala.Estado = "jugando";
                sala.Ganador = 0;
                sala.Motivo = null;
                var (cols, rows) = Tableros[sala.Dificultad];
                // Salida lejos de los bordes para que el primer hueco sea generoso
                var x = RandomNumberGenerator.GetInt32(1, cols - 1);
                var y = RandomNumberGenerator.GetInt32(1, rows - 1);
                comienzo = new
                {
                    partida = sala.Partida,
                    semilla = RandomNumberGenerator.GetInt32(1, int.MaxValue),
                    dificultad = sala.Dificultad,
                    inicio = y * cols + x,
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
            if (sala.Estado == "jugando" || dificultad is null || !Tableros.ContainsKey(dificultad)) return;
            sala.Dificultad = dificultad;
        }
        await EnviarSalaAsync(sala);
    }

    // ================================================================== partida

    public Task ProgresoAsync(string conexionId, JsonElement progreso)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return Task.CompletedTask;
        string? rival;
        bool cambio = false;
        lock (sala.Candado)
        {
            if (sala.Estado != "jugando") return Task.CompletedTask;
            if (progreso.ValueKind != JsonValueKind.Object ||
                !progreso.TryGetProperty("m", out var m) || !m.TryGetInt32(out var partida) || partida != sala.Partida)
                return Task.CompletedTask;
            var j = sala.Jugadores[slot - 1]!;
            if (progreso.TryGetProperty("p", out var p) && p.TryGetDouble(out var pr))
            {
                pr = Math.Clamp(pr, 0, 100);
                cambio = Math.Floor(pr) != Math.Floor(j.Progreso);
                j.Progreso = pr;
            }
            rival = sala.Jugadores[2 - slot]?.ConexionId;
            sala.UltimaActividad = DateTimeOffset.UtcNow;
        }
        var t = rival is null ? Task.CompletedTask : Enviar(hub.Clients.Client(rival), "Rival", progreso);
        return cambio ? Task.WhenAll(t, EnviarSalaAsync(sala)) : t;
    }

    /// <summary>"gano" (despejó el tablero), "mina" o "recarga". Manda el primero que llega.</summary>
    public async Task ResultadoAsync(string conexionId, int partida, string? resultado, int tiempoMs)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return;
        lock (sala.Candado)
        {
            if (sala.Jugadores[slot - 1] is { } j && resultado == "gano")
            {
                j.TiempoMs = Math.Max(0, tiempoMs);
                j.Progreso = 100;
            }
        }
        switch (resultado)
        {
            case "gano":
                await TerminarAsync(sala, ganador: slot, "despejo", partida);
                break;
            case "mina":
                await TerminarAsync(sala, ganador: slot == 1 ? 2 : 1, "mina", partida);
                break;
            case "recarga":
                await TerminarAsync(sala, ganador: slot == 1 ? 2 : 1, "recarga", partida);
                break;
        }
    }

    private async Task TerminarAsync(SalaBuscaminas sala, int ganador, string motivo, int? partida)
    {
        object? fin;
        string[] destinos;
        lock (sala.Candado)
        {
            if (sala.Estado != "jugando" || (partida is int p && p != sala.Partida)) return;
            sala.Estado = "fin";
            sala.Ganador = ganador;
            sala.Motivo = motivo;
            fin = new
            {
                partida = sala.Partida,
                ganador,
                motivo,
                tiempos = sala.Jugadores.Select(j => j?.TiempoMs).ToArray(),
                progresos = sala.Jugadores.Select(j => j?.Progreso ?? 0).ToArray()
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

    public async Task EnviarSalaAsync(SalaBuscaminas sala)
    {
        var envios = new List<(string, SalaBuscaminasInfo)>();
        lock (sala.Candado)
        {
            var js = sala.Jugadores.Select(j => j is null ? null
                : new JugadorBuscaminasInfo(j.Nombre, j.ConexionId is not null, j.Listo, j.Progreso, j.TiempoMs)).ToArray();
            for (int i = 0; i < 2; i++)
                if (sala.Jugadores[i]?.ConexionId is { } c)
                    envios.Add((c, new SalaBuscaminasInfo(sala.Codigo, i + 1, js, sala.Dificultad, sala.Estado,
                        sala.Partida, sala.Ganador, sala.Motivo)));
        }
        foreach (var (c, info) in envios)
            await Enviar(hub.Clients.Client(c), "Sala", info);
    }

    private async Task Enviar(IClientProxy cliente, string metodo, object? arg)
    {
        try { await cliente.SendAsync(metodo, arg); }
        catch (Exception ex) { logger.LogDebug(ex, "Fallo enviando {Metodo}", metodo); }
    }

    private bool Buscar(string conexionId, out SalaBuscaminas sala, out int slot)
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

    private static JugadorBuscaminas Nuevo(string conexionId, string? nombre, string porDefecto, string? playerId)
    {
        var limpio = (nombre ?? "").Trim();
        if (limpio.Length == 0) limpio = porDefecto;
        if (limpio.Length > MaxNombre) limpio = limpio[..MaxNombre];
        return new JugadorBuscaminas
        {
            Token = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)),
            Nombre = limpio,
            PlayerId = string.IsNullOrWhiteSpace(playerId) || playerId.Length > 80 ? null : playerId,
            ConexionId = conexionId
        };
    }

    private static RespuestaSalaBuscaminas Ok(SalaBuscaminas sala, int slot, string? token)
    {
        lock (sala.Candado)
            return new(true, null, sala.Codigo, slot, token, sala.Estado, sala.Partida);
    }

    private static RespuestaSalaBuscaminas Error(string m) => new(false, m, null, 0, null, null, 0);

    public static string Normalizar(string? codigo) =>
        new string((codigo ?? "").Where(char.IsLetterOrDigit).ToArray()).ToUpperInvariant();
}

public sealed class BuscaminasLimpiezaService(SalaBuscaminasService salas, ILogger<BuscaminasLimpiezaService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try { await salas.LimpiarAsync(); }
            catch (Exception ex) { logger.LogError(ex, "Error limpiando salas de buscaminas"); }
        }
    }
}
