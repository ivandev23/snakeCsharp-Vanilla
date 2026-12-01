using System.Collections.Concurrent;
using System.Security.Cryptography;

namespace Culebrita.Web.Services;

/// <summary>
/// Sala de tenis online: un anfitrión (P1, simula la física) y como mucho un invitado (P2).
/// </summary>
public sealed class SalaTenis
{
    public required string Codigo { get; init; }
    public required string AnfitrionConexionId { get; init; }
    public required string AnfitrionNombre { get; init; }
    public string? InvitadoConexionId { get; set; }
    public string? InvitadoNombre { get; set; }
    public DateTimeOffset CreadaEn { get; } = DateTimeOffset.UtcNow;

    internal object Candado { get; } = new();

    public string? OtroJugador(string conexionId) =>
        conexionId == AnfitrionConexionId ? InvitadoConexionId
        : conexionId == InvitadoConexionId ? AnfitrionConexionId
        : null;
}

public enum ResultadoUnion
{
    Ok,
    NoExiste,
    Llena,
    EsTuSala
}

/// <summary>
/// Registro en memoria de las salas activas. Es singleton: vive mientras viva el proceso.
/// Una sala desaparece cuando su anfitrión se va o se desconecta.
/// </summary>
public sealed class SalaTenisService
{
    // Sin 0/O ni 1/I/L para que el código se pueda dictar sin confusiones.
    private const string Alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private const int LargoCodigo = 5;

    private readonly ConcurrentDictionary<string, SalaTenis> _salas = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, string> _salaPorConexion = new();

    public int SalasActivas => _salas.Count;

    public SalaTenis Crear(string anfitrionConexionId, string anfitrionNombre)
    {
        while (true)
        {
            var codigo = RandomNumberGenerator.GetString(Alfabeto, LargoCodigo);
            var sala = new SalaTenis
            {
                Codigo = codigo,
                AnfitrionConexionId = anfitrionConexionId,
                AnfitrionNombre = anfitrionNombre
            };

            if (_salas.TryAdd(codigo, sala))
            {
                _salaPorConexion[anfitrionConexionId] = codigo;
                return sala;
            }
        }
    }

    public (ResultadoUnion Resultado, SalaTenis? Sala) Unirse(string codigo, string conexionId, string nombre)
    {
        if (!_salas.TryGetValue(NormalizarCodigo(codigo), out var sala))
            return (ResultadoUnion.NoExiste, null);

        lock (sala.Candado)
        {
            if (sala.AnfitrionConexionId == conexionId)
                return (ResultadoUnion.EsTuSala, sala);

            if (sala.InvitadoConexionId is not null && sala.InvitadoConexionId != conexionId)
                return (ResultadoUnion.Llena, sala);

            sala.InvitadoConexionId = conexionId;
            sala.InvitadoNombre = nombre;
        }

        _salaPorConexion[conexionId] = sala.Codigo;
        return (ResultadoUnion.Ok, sala);
    }

    public SalaTenis? ObtenerPorConexion(string conexionId) =>
        _salaPorConexion.TryGetValue(conexionId, out var codigo) && _salas.TryGetValue(codigo, out var sala)
            ? sala
            : null;

    /// <summary>
    /// Saca a la conexión de su sala. Devuelve la sala y a quién hay que avisar.
    /// Si salía el anfitrión, la sala se elimina.
    /// </summary>
    public (SalaTenis? Sala, bool EraAnfitrion, string? AvisarA) Salir(string conexionId)
    {
        if (!_salaPorConexion.TryRemove(conexionId, out var codigo) || !_salas.TryGetValue(codigo, out var sala))
            return (null, false, null);

        lock (sala.Candado)
        {
            if (sala.AnfitrionConexionId == conexionId)
            {
                _salas.TryRemove(codigo, out _);
                var invitado = sala.InvitadoConexionId;
                if (invitado is not null)
                    _salaPorConexion.TryRemove(invitado, out _);
                sala.InvitadoConexionId = null;
                return (sala, true, invitado);
            }

            if (sala.InvitadoConexionId == conexionId)
            {
                sala.InvitadoConexionId = null;
                sala.InvitadoNombre = null;
                return (sala, false, sala.AnfitrionConexionId);
            }
        }

        return (null, false, null);
    }

    public static string NormalizarCodigo(string? codigo) =>
        new string((codigo ?? "").Where(char.IsLetterOrDigit).ToArray()).ToUpperInvariant();
}
