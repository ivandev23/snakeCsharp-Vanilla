using System.Text.Json;

namespace Culebrita.Web.Services;

public sealed class RegistroBuscaminas
{
    public required string Id { get; init; }
    public required string Dificultad { get; init; }
    public required string Nombre { get; set; }
    public string? FotoDataUrl { get; set; }
    public int MejorTiempoMs { get; set; }
    public DateTimeOffset Fecha { get; set; }
}

/// <summary>Ranking del buscaminas: mejor tiempo (menor) por dificultad. Solo perfiles registrados.</summary>
public sealed partial class RankingService
{
    public static readonly string[] DificultadesBuscaminas = ["Facil", "Normal", "Dificil"];

    private readonly List<RegistroBuscaminas> _buscaminas = [];
    private bool _archivoBuscaminasCargado;
    private string ArchivoBuscaminas => Path.Combine(Path.GetDirectoryName(_archivoDatos) ?? AppContext.BaseDirectory, "ranking-buscaminas.json");

    public event Action? BuscaminasActualizado;

    /// <summary>Guarda el tiempo si es el mejor del jugador en esa dificultad. Devuelve si fue récord.</summary>
    public async Task<(bool EsNuevoRecord, int MejorTiempoMs)> GuardarTiempoBuscaminasAsync(string playerId, string dificultad, int tiempoMs)
    {
        if (string.IsNullOrWhiteSpace(playerId) || !DificultadesBuscaminas.Contains(dificultad) || tiempoMs < 500 || tiempoMs > 24 * 3600 * 1000)
            return (false, 0);
        var jugador = await ObtenerPorIdAsync(playerId);
        if (jugador is null) return (false, 0);

        var ahora = DateTimeOffset.UtcNow;
        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO buscaminas_ranking (id, dificultad, nombre, foto_data_url, mejor_tiempo_ms, fecha)
                VALUES (@id, @dif, @nombre, @foto, @tiempo, @fecha)
                ON CONFLICT (id, dificultad) DO UPDATE
                SET nombre = EXCLUDED.nombre,
                    foto_data_url = EXCLUDED.foto_data_url,
                    mejor_tiempo_ms = LEAST(buscaminas_ranking.mejor_tiempo_ms, EXCLUDED.mejor_tiempo_ms),
                    fecha = CASE WHEN EXCLUDED.mejor_tiempo_ms < buscaminas_ranking.mejor_tiempo_ms
                                 THEN EXCLUDED.fecha ELSE buscaminas_ranking.fecha END
                RETURNING mejor_tiempo_ms, (mejor_tiempo_ms = @tiempo AND fecha = @fecha);
                """;
            cmd.Parameters.AddWithValue("id", playerId);
            cmd.Parameters.AddWithValue("dif", dificultad);
            cmd.Parameters.AddWithValue("nombre", jugador.Nombre);
            cmd.Parameters.AddWithValue("foto", (object?)jugador.FotoDataUrl ?? DBNull.Value);
            cmd.Parameters.AddWithValue("tiempo", tiempoMs);
            cmd.Parameters.AddWithValue("fecha", ahora);
            await using var reader = await cmd.ExecuteReaderAsync();
            if (!await reader.ReadAsync()) return (false, 0);
            var mejor = reader.GetInt32(0);
            var nuevo = reader.GetBoolean(1);
            await reader.DisposeAsync();
            BuscaminasActualizado?.Invoke();
            return (nuevo, mejor);
        }

        bool esNuevo;
        int mejorTiempo;
        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoBuscaminasJsonAsync();
            var reg = _buscaminas.FirstOrDefault(r => r.Id == playerId && r.Dificultad == dificultad);
            if (reg is null)
            {
                reg = new RegistroBuscaminas { Id = playerId, Dificultad = dificultad, Nombre = jugador.Nombre, FotoDataUrl = jugador.FotoDataUrl, MejorTiempoMs = tiempoMs, Fecha = ahora };
                _buscaminas.Add(reg);
                esNuevo = true;
            }
            else
            {
                reg.Nombre = jugador.Nombre;
                reg.FotoDataUrl = jugador.FotoDataUrl;
                esNuevo = tiempoMs < reg.MejorTiempoMs;
                if (esNuevo)
                {
                    reg.MejorTiempoMs = tiempoMs;
                    reg.Fecha = ahora;
                }
            }
            mejorTiempo = reg.MejorTiempoMs;
            await GuardarJsonGenericoAsync(ArchivoBuscaminas, _buscaminas);
        }
        finally
        {
            _lock.Release();
        }
        BuscaminasActualizado?.Invoke();
        return (esNuevo, mejorTiempo);
    }

    public async Task<IReadOnlyList<RegistroBuscaminas>> ObtenerRankingBuscaminasAsync(string dificultad, int top = 50)
    {
        if (!DificultadesBuscaminas.Contains(dificultad)) return [];
        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT id, dificultad, nombre, foto_data_url, mejor_tiempo_ms, fecha
                FROM buscaminas_ranking
                WHERE dificultad = @dif
                ORDER BY mejor_tiempo_ms ASC, fecha ASC
                LIMIT @top;
                """;
            cmd.Parameters.AddWithValue("dif", dificultad);
            cmd.Parameters.AddWithValue("top", top);
            var lista = new List<RegistroBuscaminas>();
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                lista.Add(new RegistroBuscaminas
                {
                    Id = reader.GetString(0),
                    Dificultad = reader.GetString(1),
                    Nombre = reader.GetString(2),
                    FotoDataUrl = reader.IsDBNull(3) ? null : reader.GetString(3),
                    MejorTiempoMs = reader.GetInt32(4),
                    Fecha = reader.GetFieldValue<DateTimeOffset>(5)
                });
            }
            return lista;
        }

        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoBuscaminasJsonAsync();
            return _buscaminas.Where(r => r.Dificultad == dificultad)
                .OrderBy(r => r.MejorTiempoMs).ThenBy(r => r.Fecha)
                .Take(top)
                .Select(r => new RegistroBuscaminas { Id = r.Id, Dificultad = r.Dificultad, Nombre = r.Nombre, FotoDataUrl = r.FotoDataUrl, MejorTiempoMs = r.MejorTiempoMs, Fecha = r.Fecha })
                .ToList();
        }
        finally
        {
            _lock.Release();
        }
    }

    /// <summary>Mejores tiempos de un jugador por dificultad (para su perfil).</summary>
    public async Task<Dictionary<string, int>> ObtenerTiemposBuscaminasAsync(string playerId)
    {
        var res = new Dictionary<string, int>();
        foreach (var dif in DificultadesBuscaminas)
        {
            var r = (await ObtenerRankingBuscaminasAsync(dif, 100000)).FirstOrDefault(x => x.Id == playerId);
            if (r is not null) res[dif] = r.MejorTiempoMs;
        }
        return res;
    }

    private async Task ActualizarNombreBuscaminasAsync(string playerId, string nombre, string? foto)
    {
        if (_dataSource is not null)
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "UPDATE buscaminas_ranking SET nombre = @n, foto_data_url = @f WHERE id = @id;";
            cmd.Parameters.AddWithValue("id", playerId);
            cmd.Parameters.AddWithValue("n", nombre);
            cmd.Parameters.AddWithValue("f", (object?)foto ?? DBNull.Value);
            if (await cmd.ExecuteNonQueryAsync() > 0) BuscaminasActualizado?.Invoke();
            return;
        }
        // JSON: se llama con _lock ya tomado
        await AsegurarCargadoBuscaminasJsonAsync();
        var cambio = false;
        foreach (var r in _buscaminas.Where(r => r.Id == playerId))
        {
            r.Nombre = nombre;
            r.FotoDataUrl = foto;
            cambio = true;
        }
        if (cambio)
        {
            await GuardarJsonGenericoAsync(ArchivoBuscaminas, _buscaminas);
            BuscaminasActualizado?.Invoke();
        }
    }

    private async Task AsegurarCargadoBuscaminasJsonAsync()
    {
        if (_archivoBuscaminasCargado) return;
        _archivoBuscaminasCargado = true;
        if (!File.Exists(ArchivoBuscaminas)) return;
        try
        {
            var lista = JsonSerializer.Deserialize<List<RegistroBuscaminas>>(await File.ReadAllTextAsync(ArchivoBuscaminas), JsonOptions);
            if (lista is not null)
            {
                _buscaminas.Clear();
                _buscaminas.AddRange(lista);
            }
        }
        catch
        {
            // archivo corrupto: se arranca vacío
        }
    }
}
