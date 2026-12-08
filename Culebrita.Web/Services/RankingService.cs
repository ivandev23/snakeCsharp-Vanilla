using System.Globalization;
using System.Text;
using System.Text.Json;
using Npgsql;

namespace Culebrita.Web.Services;

public static class RankingBusqueda
{
    public static bool Coincide(string? nombreJugador, string? consulta)
    {
        if (string.IsNullOrWhiteSpace(consulta))
            return true;

        if (string.IsNullOrWhiteSpace(nombreJugador))
            return false;

        var nombreNorm = Normalizar(nombreJugador);
        var consultaNorm = Normalizar(consulta);
        if (consultaNorm.Length == 0)
            return true;

        if (nombreNorm.Contains(consultaNorm, StringComparison.Ordinal))
            return true;

        var nombreCompacto = CompactarAlfanumerico(nombreNorm);
        var consultaCompacta = CompactarAlfanumerico(consultaNorm);
        if (consultaCompacta.Length > 0 && nombreCompacto.Contains(consultaCompacta, StringComparison.Ordinal))
            return true;

        var tokens = consultaNorm.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (tokens.Length > 1)
        {
            return tokens.All(t =>
            {
                if (nombreNorm.Contains(t, StringComparison.Ordinal))
                    return true;
                var tc = CompactarAlfanumerico(t);
                return tc.Length > 0 && nombreCompacto.Contains(tc, StringComparison.Ordinal);
            });
        }

        return false;
    }

    private static string Normalizar(string texto)
    {
        var descompuesto = texto.Trim().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(descompuesto.Length);

        foreach (var ch in descompuesto)
        {
            var cat = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (cat == UnicodeCategory.NonSpacingMark || cat == UnicodeCategory.SpacingCombiningMark)
                continue;

            switch (ch)
            {
                case 'ß':
                    sb.Append("ss");
                    break;
                case 'æ' or 'Æ':
                    sb.Append("ae");
                    break;
                case 'œ' or 'Œ':
                    sb.Append("oe");
                    break;
                case 'ø' or 'Ø':
                    sb.Append('o');
                    break;
                case 'ł' or 'Ł':
                    sb.Append('l');
                    break;
                default:
                    sb.Append(char.ToLowerInvariant(ch));
                    break;
            }
        }

        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    private static string CompactarAlfanumerico(string texto)
    {
        var sb = new StringBuilder(texto.Length);
        foreach (var ch in texto)
        {
            if (char.IsLetterOrDigit(ch))
                sb.Append(ch);
        }
        return sb.ToString();
    }
}

public sealed class JugadorRanking
{
    public required string Id { get; init; }
    public required string Nombre { get; set; }
    public string? FotoDataUrl { get; set; }
    public int MejorPuntaje { get; set; }
    public string DificultadMejorPuntaje { get; set; } = "Normal";
    public DateTimeOffset FechaRegistro { get; init; }
    public DateTimeOffset UltimaActualizacion { get; set; }
}

public sealed class JugadorRankingTenis
{
    public required string Id { get; init; }
    public required string Nombre { get; set; }
    public string? FotoDataUrl { get; set; }
    public int MejorTiempoMs { get; set; }
    public string DificultadMejorTiempo { get; set; } = "Normal";
    public int JuegosMeta { get; set; } = 3;
    public DateTimeOffset FechaRegistro { get; init; }
    public DateTimeOffset UltimaActualizacion { get; set; }
}

public sealed class PartidaOnlineTenis
{
    public DateTimeOffset Fecha { get; init; }
    public string? GanadorId { get; init; }
    public required string GanadorNombre { get; init; }
    public string? PerdedorId { get; init; }
    public required string PerdedorNombre { get; init; }
    public int JuegosGanador { get; init; }
    public int JuegosPerdedor { get; init; }
    public int DuracionMs { get; init; }
}

public sealed class JugadorRankingOnline
{
    public required string Id { get; init; }
    public required string Nombre { get; init; }
    public string? FotoDataUrl { get; init; }
    public int Victorias { get; init; }
    public int Derrotas { get; init; }
    public int Partidas => Victorias + Derrotas;
    public DateTimeOffset UltimaPartida { get; init; }
}

/// <summary>
/// Administra el ranking global en Postgres (Neon vía DATABASE_URL) o en archivo JSON local como respaldo.
/// </summary>
public sealed partial class RankingService : IAsyncDisposable
{
    private const int MaxNombreLongitud = 24;
    private const int MaxFotoDataUrlLongitud = 180_000;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true
    };

    private readonly SemaphoreSlim _lock = new(1, 1);
    private readonly NpgsqlDataSource? _dataSource;
    private readonly string _archivoDatos;
    private readonly string _archivoDatosTenis;
    private readonly string _archivoPartidasOnline;
    private readonly List<PartidaOnlineTenis> _partidasOnline = [];
    private bool _archivoPartidasCargado;
    private readonly List<JugadorRanking> _jugadores = [];
    private readonly List<JugadorRankingTenis> _jugadoresTenis = [];

    private bool _esquemaInicializado;
    private bool _archivoCargado;
    private bool _archivoTenisCargado;

    public event Action? RankingActualizado;
    public event Action? RankingTenisActualizado;
    public event Action? TenisOnlineActualizado;

    public bool UsaPostgres => _dataSource is not null;

    public RankingService(IConfiguration configuration, ILogger<RankingService> logger)
    {
        var databaseUrl = configuration["DATABASE_URL"]
            ?? Environment.GetEnvironmentVariable("DATABASE_URL");

        if (!string.IsNullOrWhiteSpace(databaseUrl))
        {
            var connString = ConvertirConnectionString(databaseUrl);
            _dataSource = NpgsqlDataSource.Create(connString);
            logger.LogInformation("RankingService configurado con Postgres (Neon).");
        }
        else
        {
            logger.LogInformation("DATABASE_URL no definida; RankingService usará JSON local como respaldo.");
        }

        var rutaConfigurada = Environment.GetEnvironmentVariable("RANKING_DATA_PATH");
        _archivoDatos = !string.IsNullOrWhiteSpace(rutaConfigurada)
            ? rutaConfigurada
            : Path.Combine(AppContext.BaseDirectory, "data", "ranking.json");

        var dirTenis = Path.GetDirectoryName(_archivoDatos) ?? Path.Combine(AppContext.BaseDirectory, "data");
        _archivoDatosTenis = Path.Combine(dirTenis, "ranking-tenis.json");
        _archivoPartidasOnline = Path.Combine(dirTenis, "tenis-online.json");
    }

    // ===================================================== Tenis online (partidas 1 vs 1)

    public async Task RegistrarPartidaOnlineAsync(
        string? ganadorId, string ganadorNombre,
        string? perdedorId, string perdedorNombre,
        int juegosGanador, int juegosPerdedor, int duracionMs)
    {
        static string Nombre(string? n) => string.IsNullOrWhiteSpace(n) ? "?" : n.Trim()[..Math.Min(n.Trim().Length, MaxNombreLongitud)];
        static string? Id(string? id) => string.IsNullOrWhiteSpace(id) || id.Length > 80 ? null : id;

        var partida = new PartidaOnlineTenis
        {
            Fecha = DateTimeOffset.UtcNow,
            GanadorId = Id(ganadorId),
            GanadorNombre = Nombre(ganadorNombre),
            PerdedorId = Id(perdedorId),
            PerdedorNombre = Nombre(perdedorNombre),
            JuegosGanador = Math.Max(0, juegosGanador),
            JuegosPerdedor = Math.Max(0, juegosPerdedor),
            DuracionMs = Math.Max(0, duracionMs)
        };

        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO tenis_partidas_online (
                    fecha, ganador_id, ganador_nombre, perdedor_id, perdedor_nombre,
                    juegos_ganador, juegos_perdedor, duracion_ms)
                VALUES (@fecha, @gid, @gnom, @pid, @pnom, @jg, @jp, @dur);
                """;
            cmd.Parameters.AddWithValue("fecha", partida.Fecha);
            cmd.Parameters.AddWithValue("gid", (object?)partida.GanadorId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("gnom", partida.GanadorNombre);
            cmd.Parameters.AddWithValue("pid", (object?)partida.PerdedorId ?? DBNull.Value);
            cmd.Parameters.AddWithValue("pnom", partida.PerdedorNombre);
            cmd.Parameters.AddWithValue("jg", partida.JuegosGanador);
            cmd.Parameters.AddWithValue("jp", partida.JuegosPerdedor);
            cmd.Parameters.AddWithValue("dur", partida.DuracionMs);
            await cmd.ExecuteNonQueryAsync();
        }
        else
        {
            await _lock.WaitAsync();
            try
            {
                await AsegurarCargadoPartidasJsonAsync();
                _partidasOnline.Add(partida);
                if (_partidasOnline.Count > 2000)
                    _partidasOnline.RemoveRange(0, _partidasOnline.Count - 2000);
                await GuardarJsonGenericoAsync(_archivoPartidasOnline, _partidasOnline);
            }
            finally
            {
                _lock.Release();
            }
        }

        TenisOnlineActualizado?.Invoke();
    }

    public async Task<IReadOnlyList<PartidaOnlineTenis>> ObtenerUltimasPartidasOnlineAsync(int cantidad = 8)
    {
        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT fecha, ganador_id, ganador_nombre, perdedor_id, perdedor_nombre,
                       juegos_ganador, juegos_perdedor, duracion_ms
                FROM tenis_partidas_online
                ORDER BY fecha DESC
                LIMIT @n;
                """;
            cmd.Parameters.AddWithValue("n", cantidad);

            var lista = new List<PartidaOnlineTenis>();
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                lista.Add(new PartidaOnlineTenis
                {
                    Fecha = reader.GetFieldValue<DateTimeOffset>(0),
                    GanadorId = reader.IsDBNull(1) ? null : reader.GetString(1),
                    GanadorNombre = reader.GetString(2),
                    PerdedorId = reader.IsDBNull(3) ? null : reader.GetString(3),
                    PerdedorNombre = reader.GetString(4),
                    JuegosGanador = reader.GetInt32(5),
                    JuegosPerdedor = reader.GetInt32(6),
                    DuracionMs = reader.GetInt32(7)
                });
            }
            return lista;
        }

        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoPartidasJsonAsync();
            return _partidasOnline.OrderByDescending(p => p.Fecha).Take(cantidad).ToList();
        }
        finally
        {
            _lock.Release();
        }
    }

    /// <summary>Ranking por victorias. Solo aparecen jugadores con perfil en el ranking.</summary>
    public async Task<IReadOnlyList<JugadorRankingOnline>> ObtenerRankingOnlineAsync(int top = 10)
    {
        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                WITH r AS (
                    SELECT ganador_id AS id, 1 AS v, 0 AS d, fecha FROM tenis_partidas_online WHERE ganador_id IS NOT NULL
                    UNION ALL
                    SELECT perdedor_id, 0, 1, fecha FROM tenis_partidas_online WHERE perdedor_id IS NOT NULL
                )
                SELECT j.id, j.nombre, j.foto_data_url, SUM(r.v)::int, SUM(r.d)::int, MAX(r.fecha)
                FROM r
                JOIN jugadores_ranking j ON j.id = r.id
                GROUP BY j.id, j.nombre, j.foto_data_url
                ORDER BY SUM(r.v) DESC, SUM(r.d) ASC, MAX(r.fecha) DESC
                LIMIT @top;
                """;
            cmd.Parameters.AddWithValue("top", top);

            var lista = new List<JugadorRankingOnline>();
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                lista.Add(new JugadorRankingOnline
                {
                    Id = reader.GetString(0),
                    Nombre = reader.GetString(1),
                    FotoDataUrl = reader.IsDBNull(2) ? null : reader.GetString(2),
                    Victorias = reader.GetInt32(3),
                    Derrotas = reader.GetInt32(4),
                    UltimaPartida = reader.GetFieldValue<DateTimeOffset>(5)
                });
            }
            return lista;
        }

        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoPartidasJsonAsync();
            await AsegurarCargadoJsonAsync();
            var perfiles = _jugadores.ToDictionary(j => j.Id);

            return _partidasOnline
                .SelectMany(p => new[]
                {
                    (Id: p.GanadorId, V: 1, D: 0, p.Fecha),
                    (Id: p.PerdedorId, V: 0, D: 1, p.Fecha)
                })
                .Where(x => x.Id is not null && perfiles.ContainsKey(x.Id))
                .GroupBy(x => x.Id!)
                .Select(g => new JugadorRankingOnline
                {
                    Id = g.Key,
                    Nombre = perfiles[g.Key].Nombre,
                    FotoDataUrl = perfiles[g.Key].FotoDataUrl,
                    Victorias = g.Sum(x => x.V),
                    Derrotas = g.Sum(x => x.D),
                    UltimaPartida = g.Max(x => x.Fecha)
                })
                .OrderByDescending(j => j.Victorias)
                .ThenBy(j => j.Derrotas)
                .ThenByDescending(j => j.UltimaPartida)
                .Take(top)
                .ToList();
        }
        finally
        {
            _lock.Release();
        }
    }

    private async Task AsegurarCargadoPartidasJsonAsync()
    {
        if (_archivoPartidasCargado)
            return;

        _archivoPartidasCargado = true;
        if (!File.Exists(_archivoPartidasOnline))
            return;

        try
        {
            var json = await File.ReadAllTextAsync(_archivoPartidasOnline);
            var lista = JsonSerializer.Deserialize<List<PartidaOnlineTenis>>(json, JsonOptions);
            if (lista is not null)
            {
                _partidasOnline.Clear();
                _partidasOnline.AddRange(lista);
            }
        }
        catch
        {
            // Arrancar con lista vacía si el archivo estuviera corrupto
        }
    }

    private static async Task GuardarJsonGenericoAsync<T>(string ruta, List<T> datos)
    {
        var directorio = Path.GetDirectoryName(ruta);
        if (!string.IsNullOrWhiteSpace(directorio))
            Directory.CreateDirectory(directorio);

        var temporal = $"{ruta}.tmp";
        await File.WriteAllTextAsync(temporal, JsonSerializer.Serialize(datos, JsonOptions));
        File.Move(temporal, ruta, overwrite: true);
    }

    public async Task<IReadOnlyList<JugadorRanking>> ObtenerRankingAsync()
    {
        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT id, nombre, foto_data_url, mejor_puntaje, dificultad_mejor_puntaje, fecha_registro, ultima_actualizacion
                FROM jugadores_ranking
                ORDER BY mejor_puntaje DESC, ultima_actualizacion ASC, LOWER(nombre) ASC;
                """;

            var lista = new List<JugadorRanking>();
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
                lista.Add(LeerJugador(reader));

            return lista;
        }

        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoJsonAsync();
            return _jugadores
                .OrderByDescending(j => j.MejorPuntaje)
                .ThenBy(j => j.UltimaActualizacion)
                .ThenBy(j => j.Nombre, StringComparer.OrdinalIgnoreCase)
                .Select(Clonar)
                .ToList();
        }
        finally
        {
            _lock.Release();
        }
    }

    public async Task<JugadorRanking?> ObtenerPorIdAsync(string playerId)
    {
        if (string.IsNullOrWhiteSpace(playerId))
            return null;

        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT id, nombre, foto_data_url, mejor_puntaje, dificultad_mejor_puntaje, fecha_registro, ultima_actualizacion
                FROM jugadores_ranking
                WHERE id = @id
                LIMIT 1;
                """;
            cmd.Parameters.AddWithValue("id", playerId);

            await using var reader = await cmd.ExecuteReaderAsync();
            return await reader.ReadAsync() ? LeerJugador(reader) : null;
        }

        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoJsonAsync();
            var jugador = _jugadores.FirstOrDefault(j => j.Id == playerId);
            return jugador is null ? null : Clonar(jugador);
        }
        finally
        {
            _lock.Release();
        }
    }

    public async Task<(bool Exito, string? Error, JugadorRanking? Jugador)> RegistrarJugadorAsync(
        string playerId,
        string nombre,
        string? fotoDataUrl,
        int puntajeInicial,
        string dificultad)
    {
        if (string.IsNullOrWhiteSpace(playerId) || playerId.Length > 80)
            return (false, "Identificador de navegador inválido.", null);

        var nombreLimpio = (nombre ?? string.Empty).Trim();
        if (nombreLimpio.Length < 2)
            return (false, "Escribe un nombre de al menos 2 caracteres.", null);

        if (nombreLimpio.Length > MaxNombreLongitud)
            nombreLimpio = nombreLimpio[..MaxNombreLongitud];

        string? fotoValidada = null;
        if (!string.IsNullOrWhiteSpace(fotoDataUrl))
        {
            if (!EsFotoValida(fotoDataUrl))
                return (false, "La imagen seleccionada no es válida o es demasiado pesada.", null);

            fotoValidada = fotoDataUrl;
        }

        var puntajeLimpio = Math.Max(0, puntajeInicial);
        var dificultadLimpia = string.IsNullOrWhiteSpace(dificultad) ? "Normal" : dificultad;
        var ahora = DateTimeOffset.UtcNow;

        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO jugadores_ranking (
                    id, nombre, foto_data_url, mejor_puntaje, dificultad_mejor_puntaje, fecha_registro, ultima_actualizacion
                )
                VALUES (@id, @nombre, @foto, @puntaje, @dificultad, @fecha, @fecha)
                ON CONFLICT (id) DO NOTHING
                RETURNING id, nombre, foto_data_url, mejor_puntaje, dificultad_mejor_puntaje, fecha_registro, ultima_actualizacion;
                """;
            cmd.Parameters.AddWithValue("id", playerId);
            cmd.Parameters.AddWithValue("nombre", nombreLimpio);
            cmd.Parameters.AddWithValue("foto", (object?)fotoValidada ?? DBNull.Value);
            cmd.Parameters.AddWithValue("puntaje", puntajeLimpio);
            cmd.Parameters.AddWithValue("dificultad", dificultadLimpia);
            cmd.Parameters.AddWithValue("fecha", ahora);

            await using var reader = await cmd.ExecuteReaderAsync();
            if (!await reader.ReadAsync())
                return (false, "Este navegador ya tiene un perfil registrado en el ranking.", null);

            var creado = LeerJugador(reader);
            RankingActualizado?.Invoke();
            return (true, null, creado);
        }

        await _lock.WaitAsync();
        JugadorRanking nuevo;
        try
        {
            await AsegurarCargadoJsonAsync();

            if (_jugadores.Any(j => j.Id == playerId))
                return (false, "Este navegador ya tiene un perfil registrado en el ranking.", null);

            nuevo = new JugadorRanking
            {
                Id = playerId,
                Nombre = nombreLimpio,
                FotoDataUrl = fotoValidada,
                MejorPuntaje = puntajeLimpio,
                DificultadMejorPuntaje = dificultadLimpia,
                FechaRegistro = ahora,
                UltimaActualizacion = ahora
            };

            _jugadores.Add(nuevo);
            await GuardarJsonAsync();
        }
        finally
        {
            _lock.Release();
        }

        RankingActualizado?.Invoke();
        return (true, null, Clonar(nuevo));
    }

    public async Task<(bool Exito, string? Error, JugadorRanking? Jugador)> ActualizarPerfilAsync(
        string playerId,
        string nombre,
        string? fotoDataUrl)
    {
        if (string.IsNullOrWhiteSpace(playerId) || playerId.Length > 80)
            return (false, "Identificador de navegador inválido.", null);

        var nombreLimpio = (nombre ?? string.Empty).Trim();
        if (nombreLimpio.Length < 2)
            return (false, "Escribe un nombre de al menos 2 caracteres.", null);

        if (nombreLimpio.Length > MaxNombreLongitud)
            nombreLimpio = nombreLimpio[..MaxNombreLongitud];

        string? fotoValidada = null;
        if (!string.IsNullOrWhiteSpace(fotoDataUrl))
        {
            if (!EsFotoValida(fotoDataUrl))
                return (false, "La imagen seleccionada no es válida o es demasiado pesada.", null);

            fotoValidada = fotoDataUrl;
        }

        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                UPDATE jugadores_ranking
                SET nombre = @nombre,
                    foto_data_url = @foto
                WHERE id = @id
                RETURNING id, nombre, foto_data_url, mejor_puntaje, dificultad_mejor_puntaje, fecha_registro, ultima_actualizacion;
                """;
            cmd.Parameters.AddWithValue("id", playerId);
            cmd.Parameters.AddWithValue("nombre", nombreLimpio);
            cmd.Parameters.AddWithValue("foto", (object?)fotoValidada ?? DBNull.Value);

            await using var reader = await cmd.ExecuteReaderAsync();
            if (!await reader.ReadAsync())
                return (false, "No se encontró el perfil en el ranking.", null);

            var actualizado = LeerJugador(reader);

            await using (var cmdTenis = conn.CreateCommand())
            {
                cmdTenis.CommandText = """
                    UPDATE tenis_ranking
                    SET nombre = @nombre,
                        foto_data_url = @foto
                    WHERE id = @id;
                    """;
                cmdTenis.Parameters.AddWithValue("id", playerId);
                cmdTenis.Parameters.AddWithValue("nombre", nombreLimpio);
                cmdTenis.Parameters.AddWithValue("foto", (object?)fotoValidada ?? DBNull.Value);
                if (await cmdTenis.ExecuteNonQueryAsync() > 0)
                    RankingTenisActualizado?.Invoke();
            }

            await ActualizarNombreBuscaminasAsync(playerId, nombreLimpio, fotoValidada);
            await ActualizarNombreGolfAsync(playerId, nombreLimpio, fotoValidada);

            RankingActualizado?.Invoke();
            return (true, null, actualizado);
        }

        JugadorRanking? editado;
        bool huboCambioTenis = false;
        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoJsonAsync();
            var jugador = _jugadores.FirstOrDefault(j => j.Id == playerId);
            if (jugador is null)
                return (false, "No se encontró el perfil en el ranking.", null);

            jugador.Nombre = nombreLimpio;
            jugador.FotoDataUrl = fotoValidada;
            await GuardarJsonAsync();

            await AsegurarCargadoTenisJsonAsync();
            var jugadorTenis = _jugadoresTenis.FirstOrDefault(j => j.Id == playerId);
            if (jugadorTenis is not null)
            {
                jugadorTenis.Nombre = nombreLimpio;
                jugadorTenis.FotoDataUrl = fotoValidada;
                await GuardarTenisJsonAsync();
                huboCambioTenis = true;
            }

            await ActualizarNombreBuscaminasAsync(playerId, nombreLimpio, fotoValidada);
            await ActualizarNombreGolfAsync(playerId, nombreLimpio, fotoValidada);

            editado = Clonar(jugador);
        }
        finally
        {
            _lock.Release();
        }

        RankingActualizado?.Invoke();
        if (huboCambioTenis)
            RankingTenisActualizado?.Invoke();
        return (true, null, editado);
    }

    public async Task ActualizarPuntajeAsync(string playerId, int puntaje, string dificultad)
    {
        if (string.IsNullOrWhiteSpace(playerId) || puntaje <= 0)
            return;

        var dificultadLimpia = string.IsNullOrWhiteSpace(dificultad) ? "Normal" : dificultad;

        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                UPDATE jugadores_ranking
                SET mejor_puntaje = @puntaje,
                    dificultad_mejor_puntaje = @dificultad,
                    ultima_actualizacion = @ahora
                WHERE id = @id AND @puntaje > mejor_puntaje;
                """;
            cmd.Parameters.AddWithValue("id", playerId);
            cmd.Parameters.AddWithValue("puntaje", puntaje);
            cmd.Parameters.AddWithValue("dificultad", dificultadLimpia);
            cmd.Parameters.AddWithValue("ahora", DateTimeOffset.UtcNow);

            int filas = await cmd.ExecuteNonQueryAsync();
            if (filas > 0)
                RankingActualizado?.Invoke();

            return;
        }

        bool huboCambio = false;
        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoJsonAsync();
            var jugador = _jugadores.FirstOrDefault(j => j.Id == playerId);
            if (jugador is null)
                return;

            if (puntaje > jugador.MejorPuntaje)
            {
                jugador.MejorPuntaje = puntaje;
                jugador.DificultadMejorPuntaje = dificultadLimpia;
                jugador.UltimaActualizacion = DateTimeOffset.UtcNow;
                await GuardarJsonAsync();
                huboCambio = true;
            }
        }
        finally
        {
            _lock.Release();
        }

        if (huboCambio)
            RankingActualizado?.Invoke();
    }

    public async Task<IReadOnlyList<JugadorRankingTenis>> ObtenerRankingTenisAsync()
    {
        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT id, nombre, foto_data_url, mejor_tiempo_ms, dificultad_mejor_tiempo, juegos_meta, fecha_registro, ultima_actualizacion
                FROM tenis_ranking
                ORDER BY mejor_tiempo_ms ASC, ultima_actualizacion ASC, LOWER(nombre) ASC;
                """;

            var lista = new List<JugadorRankingTenis>();
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
                lista.Add(LeerJugadorTenis(reader));

            return lista;
        }

        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoTenisJsonAsync();
            return _jugadoresTenis
                .OrderBy(j => j.MejorTiempoMs)
                .ThenBy(j => j.UltimaActualizacion)
                .ThenBy(j => j.Nombre, StringComparer.OrdinalIgnoreCase)
                .Select(ClonarTenis)
                .ToList();
        }
        finally
        {
            _lock.Release();
        }
    }

    public async Task<(bool EsNuevoRecord, JugadorRankingTenis? Registro)> GuardarTiempoTenisAsync(
        string playerId,
        string nombre,
        string? fotoDataUrl,
        int tiempoMs,
        string dificultad,
        int juegosMeta)
    {
        if (string.IsNullOrWhiteSpace(playerId) || playerId.Length > 80 || tiempoMs <= 0)
            return (false, null);

        var nombreLimpio = (nombre ?? string.Empty).Trim();
        if (nombreLimpio.Length < 2)
            nombreLimpio = "Jugador";
        if (nombreLimpio.Length > MaxNombreLongitud)
            nombreLimpio = nombreLimpio[..MaxNombreLongitud];

        var fotoValidada = !string.IsNullOrWhiteSpace(fotoDataUrl) && EsFotoValida(fotoDataUrl)
            ? fotoDataUrl
            : null;
        var dificultadLimpia = string.IsNullOrWhiteSpace(dificultad) ? "Normal" : dificultad;
        var juegosLimpios = Math.Max(1, juegosMeta);
        var ahora = DateTimeOffset.UtcNow;

        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO tenis_ranking (
                    id, nombre, foto_data_url, mejor_tiempo_ms, dificultad_mejor_tiempo, juegos_meta, fecha_registro, ultima_actualizacion
                )
                VALUES (@id, @nombre, @foto, @tiempo, @dificultad, @juegos, @ahora, @ahora)
                ON CONFLICT (id) DO UPDATE
                SET nombre = EXCLUDED.nombre,
                    foto_data_url = EXCLUDED.foto_data_url,
                    mejor_tiempo_ms = CASE
                        WHEN EXCLUDED.mejor_tiempo_ms < tenis_ranking.mejor_tiempo_ms THEN EXCLUDED.mejor_tiempo_ms
                        ELSE tenis_ranking.mejor_tiempo_ms
                    END,
                    dificultad_mejor_tiempo = CASE
                        WHEN EXCLUDED.mejor_tiempo_ms < tenis_ranking.mejor_tiempo_ms THEN EXCLUDED.dificultad_mejor_tiempo
                        ELSE tenis_ranking.dificultad_mejor_tiempo
                    END,
                    juegos_meta = CASE
                        WHEN EXCLUDED.mejor_tiempo_ms < tenis_ranking.mejor_tiempo_ms THEN EXCLUDED.juegos_meta
                        ELSE tenis_ranking.juegos_meta
                    END,
                    ultima_actualizacion = CASE
                        WHEN EXCLUDED.mejor_tiempo_ms < tenis_ranking.mejor_tiempo_ms THEN EXCLUDED.ultima_actualizacion
                        ELSE tenis_ranking.ultima_actualizacion
                    END
                RETURNING id, nombre, foto_data_url, mejor_tiempo_ms, dificultad_mejor_tiempo, juegos_meta, fecha_registro, ultima_actualizacion,
                          (mejor_tiempo_ms = @tiempo AND ultima_actualizacion = @ahora) AS es_nuevo;
                """;
            cmd.Parameters.AddWithValue("id", playerId);
            cmd.Parameters.AddWithValue("nombre", nombreLimpio);
            cmd.Parameters.AddWithValue("foto", (object?)fotoValidada ?? DBNull.Value);
            cmd.Parameters.AddWithValue("tiempo", tiempoMs);
            cmd.Parameters.AddWithValue("dificultad", dificultadLimpia);
            cmd.Parameters.AddWithValue("juegos", juegosLimpios);
            cmd.Parameters.AddWithValue("ahora", ahora);

            await using var reader = await cmd.ExecuteReaderAsync();
            if (!await reader.ReadAsync())
                return (false, null);

            var registro = LeerJugadorTenis(reader);
            var esNuevo = reader.GetBoolean(8);
            RankingTenisActualizado?.Invoke();
            return (esNuevo, registro);
        }

        bool nuevoRecord = false;
        JugadorRankingTenis resultado;
        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoTenisJsonAsync();
            var existente = _jugadoresTenis.FirstOrDefault(j => j.Id == playerId);
            if (existente is null)
            {
                existente = new JugadorRankingTenis
                {
                    Id = playerId,
                    Nombre = nombreLimpio,
                    FotoDataUrl = fotoValidada,
                    MejorTiempoMs = tiempoMs,
                    DificultadMejorTiempo = dificultadLimpia,
                    JuegosMeta = juegosLimpios,
                    FechaRegistro = ahora,
                    UltimaActualizacion = ahora
                };
                _jugadoresTenis.Add(existente);
                nuevoRecord = true;
            }
            else
            {
                existente.Nombre = nombreLimpio;
                existente.FotoDataUrl = fotoValidada;
                if (tiempoMs < existente.MejorTiempoMs)
                {
                    existente.MejorTiempoMs = tiempoMs;
                    existente.DificultadMejorTiempo = dificultadLimpia;
                    existente.JuegosMeta = juegosLimpios;
                    existente.UltimaActualizacion = ahora;
                    nuevoRecord = true;
                }
            }

            await GuardarTenisJsonAsync();
            resultado = ClonarTenis(existente);
        }
        finally
        {
            _lock.Release();
        }

        RankingTenisActualizado?.Invoke();
        return (nuevoRecord, resultado);
    }

    private async Task AsegurarEsquemaPostgresAsync()
    {
        if (_esquemaInicializado || _dataSource is null)
            return;

        await _lock.WaitAsync();
        try
        {
            if (_esquemaInicializado)
                return;

            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                CREATE TABLE IF NOT EXISTS jugadores_ranking (
                    id TEXT PRIMARY KEY,
                    nombre VARCHAR(24) NOT NULL,
                    foto_data_url TEXT NULL,
                    mejor_puntaje INTEGER NOT NULL DEFAULT 0,
                    dificultad_mejor_puntaje VARCHAR(24) NOT NULL DEFAULT 'Normal',
                    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    ultima_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE INDEX IF NOT EXISTS idx_jugadores_ranking_orden
                    ON jugadores_ranking (mejor_puntaje DESC, ultima_actualizacion ASC);

                CREATE TABLE IF NOT EXISTS tenis_ranking (
                    id TEXT PRIMARY KEY,
                    nombre VARCHAR(24) NOT NULL,
                    foto_data_url TEXT NULL,
                    mejor_tiempo_ms INTEGER NOT NULL,
                    dificultad_mejor_tiempo VARCHAR(24) NOT NULL DEFAULT 'Normal',
                    juegos_meta INTEGER NOT NULL DEFAULT 3,
                    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    ultima_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE INDEX IF NOT EXISTS idx_tenis_ranking_orden
                    ON tenis_ranking (mejor_tiempo_ms ASC, ultima_actualizacion ASC);

                CREATE TABLE IF NOT EXISTS tenis_partidas_online (
                    id BIGSERIAL PRIMARY KEY,
                    fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    ganador_id TEXT NULL,
                    ganador_nombre VARCHAR(24) NOT NULL,
                    perdedor_id TEXT NULL,
                    perdedor_nombre VARCHAR(24) NOT NULL,
                    juegos_ganador INTEGER NOT NULL,
                    juegos_perdedor INTEGER NOT NULL,
                    duracion_ms INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_tenis_partidas_online_fecha
                    ON tenis_partidas_online (fecha DESC);

                CREATE TABLE IF NOT EXISTS cuentas_jugadores (
                    id TEXT PRIMARY KEY,
                    usuario VARCHAR(20) NOT NULL,
                    password_hash TEXT NOT NULL,
                    creada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    actualizada TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                CREATE UNIQUE INDEX IF NOT EXISTS ux_cuentas_jugadores_usuario
                    ON cuentas_jugadores (lower(usuario));

                CREATE TABLE IF NOT EXISTS buscaminas_ranking (
                    id TEXT NOT NULL,
                    dificultad VARCHAR(10) NOT NULL,
                    nombre VARCHAR(24) NOT NULL,
                    foto_data_url TEXT NULL,
                    mejor_tiempo_ms INTEGER NOT NULL,
                    fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    PRIMARY KEY (id, dificultad)
                );

                CREATE INDEX IF NOT EXISTS idx_buscaminas_ranking_orden
                    ON buscaminas_ranking (dificultad, mejor_tiempo_ms ASC, fecha ASC);

                CREATE TABLE IF NOT EXISTS golf_ranking (
                    id TEXT NOT NULL,
                    circuito VARCHAR(8) NOT NULL,
                    nombre VARCHAR(24) NOT NULL,
                    foto_data_url TEXT NULL,
                    mejor_golpes INTEGER NOT NULL,
                    par_circuito INTEGER NOT NULL DEFAULT 11,
                    mejor_tiempo_ms INTEGER NOT NULL,
                    fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    PRIMARY KEY (id, circuito)
                );

                CREATE INDEX IF NOT EXISTS idx_golf_ranking_orden
                    ON golf_ranking (circuito, mejor_golpes ASC, mejor_tiempo_ms ASC, fecha ASC);
                """;
            await cmd.ExecuteNonQueryAsync();
            _esquemaInicializado = true;
        }
        finally
        {
            _lock.Release();
        }
    }

    private async Task AsegurarCargadoJsonAsync()
    {
        if (_archivoCargado)
            return;

        _archivoCargado = true;
        if (!File.Exists(_archivoDatos))
            return;

        try
        {
            var json = await File.ReadAllTextAsync(_archivoDatos);
            var lista = JsonSerializer.Deserialize<List<JugadorRanking>>(json, JsonOptions);
            if (lista is not null)
            {
                _jugadores.Clear();
                _jugadores.AddRange(lista);
            }
        }
        catch
        {
            // Si el archivo estuviera corrupto, arrancar con lista vacía sin tumbar la app
        }
    }

    private async Task GuardarJsonAsync()
    {
        var directorio = Path.GetDirectoryName(_archivoDatos);
        if (!string.IsNullOrWhiteSpace(directorio))
            Directory.CreateDirectory(directorio);

        var temporal = $"{_archivoDatos}.tmp";
        var json = JsonSerializer.Serialize(_jugadores, JsonOptions);
        await File.WriteAllTextAsync(temporal, json);
        File.Move(temporal, _archivoDatos, overwrite: true);
    }

    private async Task AsegurarCargadoTenisJsonAsync()
    {
        if (_archivoTenisCargado)
            return;

        _archivoTenisCargado = true;
        if (!File.Exists(_archivoDatosTenis))
            return;

        try
        {
            var json = await File.ReadAllTextAsync(_archivoDatosTenis);
            var lista = JsonSerializer.Deserialize<List<JugadorRankingTenis>>(json, JsonOptions);
            if (lista is not null)
            {
                _jugadoresTenis.Clear();
                _jugadoresTenis.AddRange(lista);
            }
        }
        catch
        {
            // Arrancar con lista vacía si el archivo estuviera corrupto
        }
    }

    private async Task GuardarTenisJsonAsync()
    {
        var directorio = Path.GetDirectoryName(_archivoDatosTenis);
        if (!string.IsNullOrWhiteSpace(directorio))
            Directory.CreateDirectory(directorio);

        var temporal = $"{_archivoDatosTenis}.tmp";
        var json = JsonSerializer.Serialize(_jugadoresTenis, JsonOptions);
        await File.WriteAllTextAsync(temporal, json);
        File.Move(temporal, _archivoDatosTenis, overwrite: true);
    }

    private static string ConvertirConnectionString(string raw)
    {
        if (!raw.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) &&
            !raw.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            return raw;
        }

        var uri = new Uri(raw);
        var userInfo = uri.UserInfo.Split(':', 2);
        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = uri.AbsolutePath.Trim('/'),
            Username = userInfo.Length > 0 ? Uri.UnescapeDataString(userInfo[0]) : string.Empty,
            Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : string.Empty,
            SslMode = SslMode.Require
        };

        return builder.ConnectionString;
    }

    private static JugadorRanking LeerJugador(NpgsqlDataReader reader) => new()
    {
        Id = reader.GetString(0),
        Nombre = reader.GetString(1),
        FotoDataUrl = reader.IsDBNull(2) ? null : reader.GetString(2),
        MejorPuntaje = reader.GetInt32(3),
        DificultadMejorPuntaje = reader.GetString(4),
        FechaRegistro = reader.GetFieldValue<DateTimeOffset>(5),
        UltimaActualizacion = reader.GetFieldValue<DateTimeOffset>(6)
    };

    private static bool EsFotoValida(string dataUrl)
    {
        if (dataUrl.Length > MaxFotoDataUrlLongitud)
            return false;

        return dataUrl.StartsWith("data:image/webp;base64,", StringComparison.OrdinalIgnoreCase)
            || dataUrl.StartsWith("data:image/jpeg;base64,", StringComparison.OrdinalIgnoreCase)
            || dataUrl.StartsWith("data:image/png;base64,", StringComparison.OrdinalIgnoreCase)
            || dataUrl.StartsWith("data:image/gif;base64,", StringComparison.OrdinalIgnoreCase);
    }

    private static JugadorRankingTenis LeerJugadorTenis(NpgsqlDataReader reader) => new()
    {
        Id = reader.GetString(0),
        Nombre = reader.GetString(1),
        FotoDataUrl = reader.IsDBNull(2) ? null : reader.GetString(2),
        MejorTiempoMs = reader.GetInt32(3),
        DificultadMejorTiempo = reader.GetString(4),
        JuegosMeta = reader.GetInt32(5),
        FechaRegistro = reader.GetFieldValue<DateTimeOffset>(6),
        UltimaActualizacion = reader.GetFieldValue<DateTimeOffset>(7)
    };

    private static JugadorRankingTenis ClonarTenis(JugadorRankingTenis j) => new()
    {
        Id = j.Id,
        Nombre = j.Nombre,
        FotoDataUrl = j.FotoDataUrl,
        MejorTiempoMs = j.MejorTiempoMs,
        DificultadMejorTiempo = j.DificultadMejorTiempo,
        JuegosMeta = j.JuegosMeta,
        FechaRegistro = j.FechaRegistro,
        UltimaActualizacion = j.UltimaActualizacion
    };

    private static JugadorRanking Clonar(JugadorRanking j) => new()
    {
        Id = j.Id,
        Nombre = j.Nombre,
        FotoDataUrl = j.FotoDataUrl,
        MejorPuntaje = j.MejorPuntaje,
        DificultadMejorPuntaje = j.DificultadMejorPuntaje,
        FechaRegistro = j.FechaRegistro,
        UltimaActualizacion = j.UltimaActualizacion
    };

    public async ValueTask DisposeAsync()
    {
        if (_dataSource is not null)
            await _dataSource.DisposeAsync();

        _lock.Dispose();
    }
}
