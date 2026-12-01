using System.Collections.Concurrent;
using System.Security.Cryptography;
using Culebrita.Web.Hubs;
using Microsoft.AspNetCore.SignalR;

namespace Culebrita.Web.Services.Tenis;

public sealed class JugadorSala
{
    public required string Token { get; init; }
    public required string Nombre { get; set; }
    public string? PlayerId { get; set; }
    public string? ConexionId { get; set; }
    public bool Listo { get; set; }
    public bool Oculto { get; set; }
    public DateTimeOffset? DesconectadoDesde { get; set; }
}

public sealed class SalaTenis
{
    public required string Codigo { get; init; }
    public JugadorSala?[] Jugadores { get; } = new JugadorSala?[2];
    public TenisSimulacion Sim { get; } = new();
    public string Cancha { get; set; } = "grass";
    public string Ambiente { get; set; } = "day";
    public int Juegos { get; set; } = 3;
    public DateTimeOffset CreadaEn { get; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UltimaActividad { get; set; } = DateTimeOffset.UtcNow;

    internal object Candado { get; } = new();
    internal double AcumuladorEnvio;
    internal bool PausadaAntes;

    /// <summary>Motivo por el que el partido está en pausa, o null si se puede jugar.</summary>
    public string? MotivoPausa()
    {
        if (!Sim.EnJuego) return null;
        foreach (var j in Jugadores)
        {
            if (j is null) return "Falta un jugador";
            if (j.ConexionId is null) return $"{j.Nombre} se desconectó. Esperando a que vuelva…";
            if (j.Oculto) return $"{j.Nombre} cambió de pestaña";
        }
        return null;
    }

    public IEnumerable<string> Conexiones() =>
        Jugadores.Where(j => j?.ConexionId is not null).Select(j => j!.ConexionId!);
}

public sealed record RespuestaSala(bool Ok, string? Error, string? Codigo, int Slot, string? Token);

public sealed record JugadorSalaInfo(string Nombre, bool Conectado, bool Listo, bool Oculto);

public sealed record SalaInfo(
    string Codigo, int TuSlot, JugadorSalaInfo?[] Jugadores,
    string Cancha, string Ambiente, int Juegos, bool EnJuego, string? Pausa);

/// <summary>
/// Salas de tenis online. El servidor es el árbitro: cada sala tiene su <see cref="TenisSimulacion"/>
/// y <see cref="TenisLoopService"/> la hace avanzar y reparte el estado ~30 veces por segundo.
/// </summary>
public sealed class SalaTenisService(
    IHubContext<TenisHub> hub,
    RankingService ranking,
    ILogger<SalaTenisService> logger)
{
    // Sin 0/O ni 1/I/L para que el código se pueda dictar sin confusiones.
    private const string Alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private const int LargoCodigo = 5;
    private const int MaxNombre = 24;
    private const double IntervaloEnvioJuego = 1.0 / 60;
    private const double IntervaloEnvioReposo = 0.25;

    public static readonly TimeSpan GraciaReconexion = TimeSpan.FromSeconds(25);
    public static readonly TimeSpan MaxInactividad = TimeSpan.FromMinutes(30);

    private static readonly HashSet<string> Canchas = ["grass", "clay", "hard"];
    private static readonly HashSet<string> Ambientes = ["day", "sunset", "lluvia"];

    private readonly ConcurrentDictionary<string, SalaTenis> _salas = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, (string Codigo, int Slot)> _conexiones = new();

    public int SalasActivas => _salas.Count;

    // ================================================================== entrar / salir

    public async Task<RespuestaSala> CrearAsync(string conexionId, string? nombre, string? playerId)
    {
        await SalirAsync(conexionId);

        var jugador = NuevoJugador(conexionId, nombre, "Anfitrión", playerId);
        SalaTenis sala;
        while (true)
        {
            sala = new SalaTenis { Codigo = RandomNumberGenerator.GetString(Alfabeto, LargoCodigo) };
            sala.Jugadores[0] = jugador;
            if (_salas.TryAdd(sala.Codigo, sala)) break;
        }

        _conexiones[conexionId] = (sala.Codigo, 1);
        logger.LogInformation("Sala de tenis {Codigo} creada", sala.Codigo);
        await EnviarSalaAsync(sala);
        return new RespuestaSala(true, null, sala.Codigo, 1, jugador.Token);
    }

    public async Task<RespuestaSala> UnirseAsync(string conexionId, string? codigo, string? nombre, string? playerId)
    {
        var codigoLimpio = NormalizarCodigo(codigo);
        if (codigoLimpio.Length == 0)
            return Error("Escribe el código de la sala.");
        if (!_salas.TryGetValue(codigoLimpio, out var sala))
            return Error("No existe ninguna sala con ese código.");

        if (_conexiones.TryGetValue(conexionId, out var actual))
        {
            if (string.Equals(actual.Codigo, codigoLimpio, StringComparison.OrdinalIgnoreCase))
                return actual.Slot == 1
                    ? Error("Esa es tu propia sala: pásale el código a tu rival.")
                    : new RespuestaSala(true, null, sala.Codigo, actual.Slot, sala.Jugadores[actual.Slot - 1]?.Token);
            await SalirAsync(conexionId);
        }

        JugadorSala jugador;
        lock (sala.Candado)
        {
            if (sala.Jugadores[1] is { } ocupado)
                return Error(ocupado.ConexionId is null
                    ? "El invitado de esa sala se desconectó hace poco y tiene unos segundos para volver. Prueba de nuevo en un momento."
                    : "Esa sala ya tiene dos jugadores.");

            jugador = NuevoJugador(conexionId, nombre, "Invitado", playerId);
            sala.Jugadores[1] = jugador;
            sala.Jugadores[0]!.Listo = false;
            sala.UltimaActividad = DateTimeOffset.UtcNow;
        }

        _conexiones[conexionId] = (sala.Codigo, 2);
        await EnviarSalaAsync(sala);
        return new RespuestaSala(true, null, sala.Codigo, 2, jugador.Token);
    }

    /// <summary>Vuelve a enlazar a un jugador que perdió la conexión o recargó la página.</summary>
    public async Task<RespuestaSala> ReconectarAsync(string conexionId, string? codigo, string? token)
    {
        if (string.IsNullOrWhiteSpace(token) || !_salas.TryGetValue(NormalizarCodigo(codigo), out var sala))
            return Error("La sala ya no existe.");

        int slot = 0;
        string? conexionVieja = null;
        lock (sala.Candado)
        {
            for (int i = 0; i < 2; i++)
            {
                var j = sala.Jugadores[i];
                if (j is null || !CryptographicOperations.FixedTimeEquals(
                        System.Text.Encoding.UTF8.GetBytes(j.Token), System.Text.Encoding.UTF8.GetBytes(token)))
                    continue;

                slot = i + 1;
                conexionVieja = j.ConexionId;
                j.ConexionId = conexionId;
                j.DesconectadoDesde = null;
                j.Oculto = false;
                sala.UltimaActividad = DateTimeOffset.UtcNow;
                break;
            }
        }

        if (slot == 0) return Error("Ya no tienes sitio en esa sala.");

        if (conexionVieja is not null && conexionVieja != conexionId)
            _conexiones.TryRemove(conexionVieja, out _);
        _conexiones[conexionId] = (sala.Codigo, slot);

        await EnviarSalaAsync(sala);
        return new RespuestaSala(true, null, sala.Codigo, slot, token);
    }

    /// <summary>Salida voluntaria (botón "Salir de la sala").</summary>
    public async Task SalirAsync(string conexionId)
    {
        if (!_conexiones.TryRemove(conexionId, out var info) || !_salas.TryGetValue(info.Codigo, out var sala))
            return;
        await QuitarJugadorAsync(sala, info.Slot, "salio");
    }

    /// <summary>Se cayó la conexión: se guarda el sitio <see cref="GraciaReconexion"/> por si vuelve.</summary>
    public async Task DesconectadoAsync(string conexionId)
    {
        if (!_conexiones.TryRemove(conexionId, out var info) || !_salas.TryGetValue(info.Codigo, out var sala))
            return;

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

    private async Task QuitarJugadorAsync(SalaTenis sala, int slot, string motivo)
    {
        if (slot == 1)
        {
            // Se va el anfitrión: se cierra la sala
            _salas.TryRemove(sala.Codigo, out _);
            string? invitadoConexion;
            lock (sala.Candado)
            {
                invitadoConexion = sala.Jugadores[1]?.ConexionId;
                sala.Jugadores[0] = null;
                sala.Jugadores[1] = null;
            }

            logger.LogInformation("Sala de tenis {Codigo} cerrada ({Motivo})", sala.Codigo, motivo);
            if (invitadoConexion is not null)
            {
                _conexiones.TryRemove(invitadoConexion, out _);
                await EnviarSeguroAsync(hub.Clients.Client(invitadoConexion), "SalaCerrada",
                    motivo == "inactividad" ? "La sala se cerró por inactividad." : "El anfitrión cerró la sala.");
            }
            return;
        }

        string? anfitrionConexion;
        lock (sala.Candado)
        {
            var j = sala.Jugadores[1];
            if (j?.ConexionId is not null) _conexiones.TryRemove(j.ConexionId, out _);
            sala.Jugadores[1] = null;
            if (sala.Jugadores[0] is { } host) host.Listo = false;
            sala.Sim.Detener();
            anfitrionConexion = sala.Jugadores[0]?.ConexionId;
        }

        if (anfitrionConexion is not null)
            await EnviarSeguroAsync(hub.Clients.Client(anfitrionConexion), "RivalSalio",
                motivo == "salio" ? "Tu rival salió de la sala." : "Tu rival se desconectó y no volvió.");
        await EnviarSalaAsync(sala);
    }

    // ================================================================== lobby

    public async Task MarcarListoAsync(string conexionId, bool listo)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return;

        lock (sala.Candado)
        {
            if (sala.Sim.EnJuego) return;
            var j = sala.Jugadores[slot - 1];
            if (j is null) return;
            j.Listo = listo;
            sala.UltimaActividad = DateTimeOffset.UtcNow;

            if (sala.Jugadores is [{ Listo: true, ConexionId: not null } a, { Listo: true, ConexionId: not null } b])
            {
                sala.Sim.JuegosParaGanar = sala.Juegos;
                sala.Sim.Nombres[0] = a.Nombre;
                sala.Sim.Nombres[1] = b.Nombre;
                sala.Sim.IniciarPartido();
                a.Listo = false;
                b.Listo = false;
                sala.AcumuladorEnvio = IntervaloEnvioJuego; // manda la primera foto ya
            }
        }

        await EnviarSalaAsync(sala);
    }

    public async Task ConfigurarAsync(string conexionId, string? cancha, string? ambiente, int juegos)
    {
        if (!Buscar(conexionId, out var sala, out var slot) || slot != 1) return;

        lock (sala.Candado)
        {
            if (sala.Sim.EnJuego) return;
            if (cancha is not null && Canchas.Contains(cancha)) sala.Cancha = cancha;
            if (ambiente is not null && Ambientes.Contains(ambiente)) sala.Ambiente = ambiente;
            if (juegos is 3 or 6) sala.Juegos = juegos;
            sala.UltimaActividad = DateTimeOffset.UtcNow;
        }

        await EnviarSalaAsync(sala);
    }

    public async Task VisibilidadAsync(string conexionId, bool oculta)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return;
        lock (sala.Candado)
        {
            var j = sala.Jugadores[slot - 1];
            if (j is null || j.Oculto == oculta) return;
            j.Oculto = oculta;
        }
        await EnviarSalaAsync(sala);
    }

    // ================================================================== juego

    public void Posicion(string conexionId, int seq, double x, double y, double vx, double vy)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return;
        lock (sala.Candado)
        {
            sala.Sim.AplicarPosicion(slot, seq, x, y, vx, vy);
        }
    }

    public void Accion(string conexionId, int id, double tx, double ty, bool potente, double bx, double by, double bz)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return;
        lock (sala.Candado)
        {
            sala.Sim.AplicarAccion(slot, id, tx, ty, potente, bx, by, bz);
            sala.UltimaActividad = DateTimeOffset.UtcNow;
        }
    }

    public void Latencia(string conexionId, int rttMs)
    {
        if (!Buscar(conexionId, out var sala, out var slot)) return;
        lock (sala.Candado)
        {
            sala.Sim.J[slot - 1].Latencia = Math.Clamp(rttMs / 1000.0, 0.005, 0.5);
        }
    }

    /// <summary>Lo llama <see cref="TenisLoopService"/> en cada tick.</summary>
    public void Tick(double dt)
    {
        foreach (var sala in _salas.Values)
        {
            SnapshotTenis? snap = null;
            string[] destinos = [];
            bool cambioPausa = false;
            ResultadoPartido? resultado = null;
            (string Nombre, string? PlayerId)[] jugadores = [];

            lock (sala.Candado)
            {
                var motivo = sala.MotivoPausa();
                bool pausada = motivo is not null;
                if (pausada != sala.PausadaAntes)
                {
                    cambioPausa = true;
                    sala.PausadaAntes = pausada;
                    if (!pausada) sala.Sim.Congelar(1.0, "¡SEGUIMOS!");
                }

                if (!pausada) sala.Sim.Avanzar(dt);

                resultado = sala.Sim.TomarResultado();
                if (resultado is not null)
                    jugadores = sala.Jugadores.Select(j => (j?.Nombre ?? "?", j?.PlayerId)).ToArray();

                sala.AcumuladorEnvio += dt;
                var intervalo = sala.Sim.EnJuego ? IntervaloEnvioJuego : IntervaloEnvioReposo;
                if (sala.AcumuladorEnvio >= intervalo || resultado is not null)
                {
                    // Se resta (no se pone a 0) para mantener 30 envíos/s aunque el timer de Windows vaya a saltos de ~15.6 ms
                    sala.AcumuladorEnvio = Math.Min(sala.AcumuladorEnvio - intervalo, intervalo);
                    if (sala.AcumuladorEnvio < 0) sala.AcumuladorEnvio = 0;
                    snap = sala.Sim.CrearSnapshot(motivo, sala.Cancha, sala.Ambiente, sala.Juegos);
                    destinos = sala.Conexiones().ToArray();
                }
            }

            if (snap is not null && destinos.Length > 0)
                _ = EnviarSeguroAsync(hub.Clients.Clients(destinos), "Estado", snap);
            if (cambioPausa || resultado is not null)
                _ = EnviarSalaAsync(sala);
            if (resultado is not null)
                _ = GuardarResultadoAsync(resultado, jugadores);
        }
    }

    /// <summary>Quita jugadores que no volvieron y cierra salas abandonadas.</summary>
    public async Task LimpiarAsync()
    {
        var ahora = DateTimeOffset.UtcNow;
        foreach (var sala in _salas.Values)
        {
            var quitar = new List<(int Slot, string Motivo)>();
            lock (sala.Candado)
            {
                if (ahora - sala.UltimaActividad > MaxInactividad)
                {
                    quitar.Add((1, "inactividad"));
                }
                else
                {
                    for (int i = 1; i >= 0; i--) // primero el invitado
                    {
                        if (sala.Jugadores[i] is { DesconectadoDesde: { } desde } && ahora - desde > GraciaReconexion)
                            quitar.Add((i + 1, "desconexion"));
                    }
                }
            }

            foreach (var (slot, motivo) in quitar)
            {
                await QuitarJugadorAsync(sala, slot, motivo);
                if (slot == 1) break;
            }
        }
    }

    // ================================================================== ayudas

    /// <summary>playerId de un jugador de la sala (para mostrar su foto de perfil del ranking).</summary>
    public string? PlayerIdDe(string codigo, int slot)
    {
        if (slot is < 1 or > 2 || !_salas.TryGetValue(NormalizarCodigo(codigo), out var sala)) return null;
        lock (sala.Candado)
        {
            return sala.Jugadores[slot - 1]?.PlayerId;
        }
    }

    private async Task GuardarResultadoAsync(ResultadoPartido r, (string Nombre, string? PlayerId)[] jugadores)
    {
        try
        {
            var g = jugadores[r.Ganador - 1];
            var p = jugadores[r.Ganador == 1 ? 1 : 0];
            await ranking.RegistrarPartidaOnlineAsync(
                g.PlayerId, g.Nombre, p.PlayerId, p.Nombre,
                r.Ganador == 1 ? r.JuegosP1 : r.JuegosP2,
                r.Ganador == 1 ? r.JuegosP2 : r.JuegosP1,
                r.DuracionMs);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "No se pudo guardar la partida online");
        }
    }

    public async Task EnviarSalaAsync(SalaTenis sala)
    {
        var envios = new List<(string Conexion, SalaInfo Info)>();
        lock (sala.Candado)
        {
            var jugadores = sala.Jugadores
                .Select(j => j is null ? null : new JugadorSalaInfo(j.Nombre, j.ConexionId is not null, j.Listo, j.Oculto))
                .ToArray();
            var pausa = sala.MotivoPausa();
            for (int i = 0; i < 2; i++)
            {
                if (sala.Jugadores[i]?.ConexionId is { } c)
                    envios.Add((c, new SalaInfo(sala.Codigo, i + 1, jugadores, sala.Cancha, sala.Ambiente,
                        sala.Juegos, sala.Sim.EnJuego, pausa)));
            }
        }

        foreach (var (conexion, info) in envios)
            await EnviarSeguroAsync(hub.Clients.Client(conexion), "Sala", info);
    }

    private async Task EnviarSeguroAsync(IClientProxy cliente, string metodo, object? arg)
    {
        try
        {
            await cliente.SendAsync(metodo, arg);
        }
        catch (Exception ex)
        {
            logger.LogDebug(ex, "Fallo enviando {Metodo}", metodo);
        }
    }

    private bool Buscar(string conexionId, out SalaTenis sala, out int slot)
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

    private static JugadorSala NuevoJugador(string conexionId, string? nombre, string porDefecto, string? playerId) => new()
    {
        Token = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)),
        Nombre = LimpiarNombre(nombre, porDefecto),
        PlayerId = string.IsNullOrWhiteSpace(playerId) || playerId.Length > 80 ? null : playerId,
        ConexionId = conexionId
    };

    private static RespuestaSala Error(string mensaje) => new(false, mensaje, null, 0, null);

    private static string LimpiarNombre(string? nombre, string porDefecto)
    {
        var limpio = (nombre ?? "").Trim();
        if (limpio.Length == 0) return porDefecto;
        return limpio.Length > MaxNombre ? limpio[..MaxNombre] : limpio;
    }

    public static string NormalizarCodigo(string? codigo) =>
        new string((codigo ?? "").Where(char.IsLetterOrDigit).ToArray()).ToUpperInvariant();
}
