using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Culebrita.Web.Services;

/// <summary>
/// Cuentas opcionales (usuario + contraseña) para abrir un perfil en otro dispositivo, sin correo.
/// El nombre visible del perfil no cambia: el "usuario" es un identificador aparte, único.
/// Las contraseñas se guardan con PBKDF2-SHA256 (sal aleatoria), nunca en claro.
/// </summary>
public sealed partial class RankingService
{
    private const int MinPasswordLongitud = 6;
    private const int MaxPasswordLongitud = 128;
    private const int IteracionesPbkdf2 = 120_000;
    private const int MaxFallosLogin = 5;
    private static readonly TimeSpan BloqueoLogin = TimeSpan.FromMinutes(5);
    private static readonly Regex UsuarioValido = new("^[a-zA-Z0-9._-]{3,20}$", RegexOptions.Compiled);

    private readonly ConcurrentDictionary<string, (int Fallos, DateTimeOffset BloqueadoHasta)> _intentosLogin = new();
    private readonly List<CuentaJugador> _cuentas = [];
    private bool _archivoCuentasCargado;
    private string ArchivoCuentas => Path.Combine(Path.GetDirectoryName(_archivoDatos) ?? AppContext.BaseDirectory, "cuentas.json");

    public sealed class CuentaJugador
    {
        public required string Id { get; init; }
        public required string Usuario { get; set; }
        public required string PasswordHash { get; set; }
        public DateTimeOffset Creada { get; init; }
    }

    /// <summary>Usuario de inicio de sesión del perfil, o null si no tiene cuenta.</summary>
    public async Task<string?> ObtenerUsuarioAsync(string playerId)
    {
        if (string.IsNullOrWhiteSpace(playerId)) return null;
        var cuenta = await BuscarCuentaAsync(porId: playerId, porUsuario: null);
        return cuenta?.Usuario;
    }

    /// <summary>
    /// Crea la cuenta del perfil o la modifica (cambiar usuario y/o contraseña).
    /// Si ya existe, exige la contraseña actual.
    /// </summary>
    public async Task<(bool Exito, string? Error)> GuardarCuentaAsync(
        string playerId, string? usuario, string? passwordActual, string? passwordNueva)
    {
        if (string.IsNullOrWhiteSpace(playerId) || playerId.Length > 80)
            return (false, "Perfil inválido.");
        if (await ObtenerPorIdAsync(playerId) is null)
            return (false, "Primero guarda tu perfil (nombre y foto).");

        var usuarioLimpio = (usuario ?? "").Trim();
        if (!UsuarioValido.IsMatch(usuarioLimpio))
            return (false, "El usuario debe tener entre 3 y 20 caracteres: letras, números, punto, guion o guion bajo.");

        var existente = await BuscarCuentaAsync(porId: playerId, porUsuario: null);
        if (existente is not null)
        {
            if (string.IsNullOrEmpty(passwordActual) || !VerificarPassword(passwordActual, existente.PasswordHash))
                return (false, "La contraseña actual no es correcta.");
        }
        else if (string.IsNullOrEmpty(passwordNueva))
        {
            return (false, "Elige una contraseña.");
        }

        if (!string.IsNullOrEmpty(passwordNueva) &&
            (passwordNueva.Length < MinPasswordLongitud || passwordNueva.Length > MaxPasswordLongitud))
            return (false, $"La contraseña debe tener al menos {MinPasswordLongitud} caracteres.");

        var otro = await BuscarCuentaAsync(porId: null, porUsuario: usuarioLimpio);
        if (otro is not null && otro.Id != playerId)
            return (false, "Ese usuario ya está en uso. Prueba con otro.");

        var hash = string.IsNullOrEmpty(passwordNueva) ? existente!.PasswordHash : HashPassword(passwordNueva);

        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO cuentas_jugadores (id, usuario, password_hash, creada, actualizada)
                VALUES (@id, @usuario, @hash, NOW(), NOW())
                ON CONFLICT (id) DO UPDATE
                SET usuario = EXCLUDED.usuario,
                    password_hash = EXCLUDED.password_hash,
                    actualizada = NOW();
                """;
            cmd.Parameters.AddWithValue("id", playerId);
            cmd.Parameters.AddWithValue("usuario", usuarioLimpio);
            cmd.Parameters.AddWithValue("hash", hash);
            try
            {
                await cmd.ExecuteNonQueryAsync();
            }
            catch (Npgsql.PostgresException ex) when (ex.SqlState == "23505")
            {
                return (false, "Ese usuario ya está en uso. Prueba con otro.");
            }
            return (true, null);
        }

        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoCuentasJsonAsync();
            if (_cuentas.Any(c => c.Id != playerId && string.Equals(c.Usuario, usuarioLimpio, StringComparison.OrdinalIgnoreCase)))
                return (false, "Ese usuario ya está en uso. Prueba con otro.");

            var cuenta = _cuentas.FirstOrDefault(c => c.Id == playerId);
            if (cuenta is null)
            {
                _cuentas.Add(new CuentaJugador
                {
                    Id = playerId,
                    Usuario = usuarioLimpio,
                    PasswordHash = hash,
                    Creada = DateTimeOffset.UtcNow
                });
            }
            else
            {
                cuenta.Usuario = usuarioLimpio;
                cuenta.PasswordHash = hash;
            }
            await GuardarJsonGenericoAsync(ArchivoCuentas, _cuentas);
        }
        finally
        {
            _lock.Release();
        }
        return (true, null);
    }

    /// <summary>Inicia sesión con usuario y contraseña. Tras 5 fallos seguidos bloquea ese usuario 5 minutos.</summary>
    public async Task<(bool Exito, string? Error, JugadorRanking? Jugador)> IniciarSesionAsync(string? usuario, string? password)
    {
        var usuarioLimpio = (usuario ?? "").Trim();
        if (usuarioLimpio.Length == 0 || string.IsNullOrEmpty(password))
            return (false, "Escribe tu usuario y tu contraseña.", null);

        var clave = usuarioLimpio.ToLowerInvariant();
        if (_intentosLogin.TryGetValue(clave, out var intentos) && intentos.BloqueadoHasta > DateTimeOffset.UtcNow)
        {
            var min = (int)Math.Ceiling((intentos.BloqueadoHasta - DateTimeOffset.UtcNow).TotalMinutes);
            return (false, $"Demasiados intentos. Espera {min} min y vuelve a probar.", null);
        }

        var cuenta = await BuscarCuentaAsync(porId: null, porUsuario: usuarioLimpio);
        // Siempre se calcula un hash para no revelar por el tiempo de respuesta si el usuario existe
        var ok = cuenta is not null
            ? VerificarPassword(password, cuenta.PasswordHash)
            : VerificarPassword(password, HashFicticio) && false;

        if (!ok)
        {
            _intentosLogin.AddOrUpdate(clave,
                _ => (1, DateTimeOffset.MinValue),
                (_, v) => v.Fallos + 1 >= MaxFallosLogin
                    ? (0, DateTimeOffset.UtcNow + BloqueoLogin)
                    : (v.Fallos + 1, v.BloqueadoHasta));
            return (false, "Usuario o contraseña incorrectos.", null);
        }

        _intentosLogin.TryRemove(clave, out _);
        var jugador = await ObtenerPorIdAsync(cuenta!.Id);
        return jugador is null
            ? (false, "Ese perfil ya no existe.", null)
            : (true, null, jugador);
    }

    // ------------------------------------------------------------------ internos

    private static readonly string HashFicticio = HashPassword("culebrita-sin-cuenta");

    private async Task<CuentaJugador?> BuscarCuentaAsync(string? porId, string? porUsuario)
    {
        if (_dataSource is not null)
        {
            await AsegurarEsquemaPostgresAsync();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = porId is not null
                ? "SELECT id, usuario, password_hash, creada FROM cuentas_jugadores WHERE id = @v LIMIT 1;"
                : "SELECT id, usuario, password_hash, creada FROM cuentas_jugadores WHERE lower(usuario) = lower(@v) LIMIT 1;";
            cmd.Parameters.AddWithValue("v", porId ?? porUsuario ?? "");
            await using var reader = await cmd.ExecuteReaderAsync();
            if (!await reader.ReadAsync()) return null;
            return new CuentaJugador
            {
                Id = reader.GetString(0),
                Usuario = reader.GetString(1),
                PasswordHash = reader.GetString(2),
                Creada = reader.GetFieldValue<DateTimeOffset>(3)
            };
        }

        await _lock.WaitAsync();
        try
        {
            await AsegurarCargadoCuentasJsonAsync();
            return porId is not null
                ? _cuentas.FirstOrDefault(c => c.Id == porId)
                : _cuentas.FirstOrDefault(c => string.Equals(c.Usuario, porUsuario, StringComparison.OrdinalIgnoreCase));
        }
        finally
        {
            _lock.Release();
        }
    }

    private async Task AsegurarCargadoCuentasJsonAsync()
    {
        if (_archivoCuentasCargado) return;
        _archivoCuentasCargado = true;
        if (!File.Exists(ArchivoCuentas)) return;
        try
        {
            var lista = JsonSerializer.Deserialize<List<CuentaJugador>>(await File.ReadAllTextAsync(ArchivoCuentas), JsonOptions);
            if (lista is not null)
            {
                _cuentas.Clear();
                _cuentas.AddRange(lista);
            }
        }
        catch
        {
            // Archivo corrupto: se arranca sin cuentas
        }
    }

    private static string HashPassword(string password)
    {
        var sal = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, sal, IteracionesPbkdf2, HashAlgorithmName.SHA256, 32);
        return $"pbkdf2-sha256${IteracionesPbkdf2}${Convert.ToBase64String(sal)}${Convert.ToBase64String(hash)}";
    }

    private static bool VerificarPassword(string password, string guardado)
    {
        var partes = guardado.Split('$');
        if (partes.Length != 4 || partes[0] != "pbkdf2-sha256" || !int.TryParse(partes[1], out var iteraciones))
            return false;
        try
        {
            var sal = Convert.FromBase64String(partes[2]);
            var esperado = Convert.FromBase64String(partes[3]);
            var calculado = Rfc2898DeriveBytes.Pbkdf2(password, sal, iteraciones, HashAlgorithmName.SHA256, esperado.Length);
            return CryptographicOperations.FixedTimeEquals(calculado, esperado);
        }
        catch (FormatException)
        {
            return false;
        }
    }
}
