using System.Text.Json;
using Npgsql;

namespace Culebrita.Web.Services;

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

/// <summary>
/// Administra el ranking global en Postgres (Neon vía DATABASE_URL) o en archivo JSON local como respaldo.
/// </summary>
public sealed class RankingService : IAsyncDisposable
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
    private readonly List<JugadorRanking> _jugadores = [];

    private bool _esquemaInicializado;
    private bool _archivoCargado;

    public event Action? RankingActualizado;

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
            RankingActualizado?.Invoke();
            return (true, null, actualizado);
        }

        JugadorRanking? editado;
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
            editado = Clonar(jugador);
        }
        finally
        {
            _lock.Release();
        }

        RankingActualizado?.Invoke();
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
