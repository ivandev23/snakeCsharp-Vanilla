using System.Text.Json;

namespace Culebrita.Web.Services;

public sealed class RegistroGolf
{
    public required string Id { get; init; }
    public required string Circuito { get; init; }
    public required string Nombre { get; set; }
    public string? FotoDataUrl { get; set; }
    public int MejorGolpes { get; set; }
    public int ParCircuito { get; set; }
    public int MejorTiempoMs { get; set; }
    public DateTimeOffset Fecha { get; set; }
}

/// <summary>Ranking de Golf Pixel Art: menor número de golpes por circuito (desempate por menor tiempo).</summary>
public sealed partial class RankingService
{
    public static readonly string[] CircuitosGolf = ["3H", "6H", "4K"];

    private readonly List<RegistroGolf> _golf = [];
    private bool _archivoGolfCargado;
    private string ArchivoGolf => Path.Combine(Path.GetDirectoryName(_archivoDatos) ?? AppContext.BaseDirectory, "ranking-golf.json");

    public event Action? GolfActualizado;

    public async Task<(bool EsNuevoRecord, RegistroGolf? Registro)> GuardarRondaGolfAsync(
        string playerId,
        string circuito,
        int golpes,
        int parCircuito,
        int tiempoMs)
    {
        if (string.IsNullOrWhiteSpace(playerId)
            || !CircuitosGolf.Contains(circuito)
            || golpes < 1
            || golpes > 200
            || parCircuito < 3
            || tiempoMs < 500)
        {
            return (false, null);
        }

        var jugador = await ObtenerPorIdAsync(playerId);
        if (jugador is null)
            return (false, null);

        var ahora = DateTimeOffset.UtcNow;
        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO golf_ranking (id, circuito, nombre, foto_data_url, mejor_golpes, par_circuito, mejor_tiempo_ms, fecha)
                VALUES (@id, @circ, @nombre, @foto, @golpes, @par, @tiempo, @fecha)
                ON CONFLICT (id, circuito) DO UPDATE
                SET nombre = EXCLUDED.nombre,
                    foto_data_url = EXCLUDED.foto_data_url,
                    mejor_golpes = CASE
                        WHEN EXCLUDED.mejor_golpes < golf_ranking.mejor_golpes
                             OR (EXCLUDED.mejor_golpes = golf_ranking.mejor_golpes AND EXCLUDED.mejor_tiempo_ms < golf_ranking.mejor_tiempo_ms)
                        THEN EXCLUDED.mejor_golpes
                        ELSE golf_ranking.mejor_golpes
                    END,
                    par_circuito = CASE
                        WHEN EXCLUDED.mejor_golpes < golf_ranking.mejor_golpes
                             OR (EXCLUDED.mejor_golpes = golf_ranking.mejor_golpes AND EXCLUDED.mejor_tiempo_ms < golf_ranking.mejor_tiempo_ms)
                        THEN EXCLUDED.par_circuito
                        ELSE golf_ranking.par_circuito
                    END,
                    mejor_tiempo_ms = CASE
                        WHEN EXCLUDED.mejor_golpes < golf_ranking.mejor_golpes
                             OR (EXCLUDED.mejor_golpes = golf_ranking.mejor_golpes AND EXCLUDED.mejor_tiempo_ms < golf_ranking.mejor_tiempo_ms)
                        THEN EXCLUDED.mejor_tiempo_ms
                        ELSE golf_ranking.mejor_tiempo_ms
                    END,
                    fecha = CASE
                        WHEN EXCLUDED.mejor_golpes < golf_ranking.mejor_golpes
                             OR (EXCLUDED.mejor_golpes = golf_ranking.mejor_golpes AND EXCLUDED.mejor_tiempo_ms < golf_ranking.mejor_tiempo_ms)
                        THEN EXCLUDED.fecha
                        ELSE golf_ranking.fecha
                    END
                RETURNING id, circuito, nombre, foto_data_url, mejor_golpes, par_circuito, mejor_tiempo_ms, fecha,
                          (mejor_golpes = @golpes AND mejor_tiempo_ms = @tiempo AND fecha = @fecha) AS es_nuevo;
                """;
            cmd.Parameters.AddWithValue("id", playerId);
            cmd.Parameters.AddWithValue("circ", circuito);
            cmd.Parameters.AddWithValue("nombre", jugador.Nombre);
            cmd.Parameters.AddWithValue("foto", (object?)jugador.FotoDataUrl ?? DBNull.Value);
            cmd.Parameters.AddWithValue("golpes", golpes);
            cmd.Parameters.AddWithValue("par", parCircuito);
            cmd.Parameters.AddWithValue("tiempo", tiempoMs);
            cmd.Parameters.AddWithValue("fecha", ahora);

            await using var reader = await cmd.ExecuteReaderAsync();
            if (!await reader.ReadAsync())
                return (false, null);

            var regDb = new RegistroGolf
            {
                Id = reader.GetString(0),
                Circuito = reader.GetString(1),
                Nombre = reader.GetString(2),
                FotoDataUrl = reader.IsDBNull(3) ? null : reader.GetString(3),
                MejorGolpes = reader.GetInt32(4),
                ParCircuito = reader.GetInt32(5),
                MejorTiempoMs = reader.GetInt32(6),
                Fecha = reader.GetFieldValue<DateTimeOffset>(7)
            };
            var esNuevoDb = reader.GetBoolean(8);
            await reader.DisposeAsync();
            GolfActualizado?.Invoke();
            return (esNuevoDb, regDb);
        }

        bool esNuevo;
        RegistroGolf copia;
        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoGolfJsonAsync();
            var reg = _golf.FirstOrDefault(r => r.Id == playerId && r.Circuito == circuito);
            if (reg is null)
            {
                reg = new RegistroGolf
                {
                    Id = playerId,
                    Circuito = circuito,
                    Nombre = jugador.Nombre,
                    FotoDataUrl = jugador.FotoDataUrl,
                    MejorGolpes = golpes,
                    ParCircuito = parCircuito,
                    MejorTiempoMs = tiempoMs,
                    Fecha = ahora
                };
                _golf.Add(reg);
                esNuevo = true;
            }
            else
            {
                reg.Nombre = jugador.Nombre;
                reg.FotoDataUrl = jugador.FotoDataUrl;
                esNuevo = golpes < reg.MejorGolpes
                    || (golpes == reg.MejorGolpes && tiempoMs < reg.MejorTiempoMs);
                if (esNuevo)
                {
                    reg.MejorGolpes = golpes;
                    reg.ParCircuito = parCircuito;
                    reg.MejorTiempoMs = tiempoMs;
                    reg.Fecha = ahora;
                }
            }

            copia = ClonarGolf(reg);
            await GuardarJsonGenericoAsync(ArchivoGolf, _golf);
        }
        finally
        {
            _lock.Release();
        }

        GolfActualizado?.Invoke();
        return (esNuevo, copia);
    }

    public async Task<IReadOnlyList<RegistroGolf>> ObtenerRankingGolfAsync(string circuito, int top = 50)
    {
        if (!CircuitosGolf.Contains(circuito))
            return [];

        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT id, circuito, nombre, foto_data_url, mejor_golpes, par_circuito, mejor_tiempo_ms, fecha
                FROM golf_ranking
                WHERE circuito = @circ
                ORDER BY mejor_golpes ASC, mejor_tiempo_ms ASC, fecha ASC
                LIMIT @top;
                """;
            cmd.Parameters.AddWithValue("circ", circuito);
            cmd.Parameters.AddWithValue("top", top);

            var lista = new List<RegistroGolf>();
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                lista.Add(new RegistroGolf
                {
                    Id = reader.GetString(0),
                    Circuito = reader.GetString(1),
                    Nombre = reader.GetString(2),
                    FotoDataUrl = reader.IsDBNull(3) ? null : reader.GetString(3),
                    MejorGolpes = reader.GetInt32(4),
                    ParCircuito = reader.GetInt32(5),
                    MejorTiempoMs = reader.GetInt32(6),
                    Fecha = reader.GetFieldValue<DateTimeOffset>(7)
                });
            }
            return lista;
        }

        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoGolfJsonAsync();
            return _golf
                .Where(r => r.Circuito == circuito)
                .OrderBy(r => r.MejorGolpes)
                .ThenBy(r => r.MejorTiempoMs)
                .ThenBy(r => r.Fecha)
                .Take(top)
                .Select(ClonarGolf)
                .ToList();
        }
        finally
        {
            _lock.Release();
        }
    }

    private async Task ActualizarNombreGolfAsync(string playerId, string nombre, string? foto)
    {
        if (_dataSource is not null)
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "UPDATE golf_ranking SET nombre = @n, foto_data_url = @f WHERE id = @id;";
            cmd.Parameters.AddWithValue("id", playerId);
            cmd.Parameters.AddWithValue("n", nombre);
            cmd.Parameters.AddWithValue("f", (object?)foto ?? DBNull.Value);
            if (await cmd.ExecuteNonQueryAsync() > 0)
                GolfActualizado?.Invoke();
            return;
        }

        // JSON: se llama con _lock ya tomado
        await AsegurarCargadoGolfJsonAsync();
        var cambio = false;
        foreach (var r in _golf.Where(r => r.Id == playerId))
        {
            r.Nombre = nombre;
            r.FotoDataUrl = foto;
            cambio = true;
        }
        if (cambio)
        {
            await GuardarJsonGenericoAsync(ArchivoGolf, _golf);
            GolfActualizado?.Invoke();
        }
    }

    private async Task AsegurarCargadoGolfJsonAsync()
    {
        if (_archivoGolfCargado)
            return;

        _archivoGolfCargado = true;
        if (!File.Exists(ArchivoGolf))
            return;

        try
        {
            var lista = JsonSerializer.Deserialize<List<RegistroGolf>>(
                await File.ReadAllTextAsync(ArchivoGolf),
                JsonOptions);
            if (lista is not null)
            {
                _golf.Clear();
                _golf.AddRange(lista);
            }
        }
        catch
        {
            // Arrancar con lista vacía si el archivo estuviera corrupto
        }
    }

    private static RegistroGolf ClonarGolf(RegistroGolf r) => new()
    {
        Id = r.Id,
        Circuito = r.Circuito,
        Nombre = r.Nombre,
        FotoDataUrl = r.FotoDataUrl,
        MejorGolpes = r.MejorGolpes,
        ParCircuito = r.ParCircuito,
        MejorTiempoMs = r.MejorTiempoMs,
        Fecha = r.Fecha
    };
}
