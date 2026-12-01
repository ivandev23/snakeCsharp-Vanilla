namespace Culebrita.Core;

public enum NivelDificultad
{
    Facil,
    Normal,
    Dificil,
    Extremo
}

/// <summary>
/// Velocidad de la culebra. Es constante (como el Snake de Google): no acelera al comer.
/// </summary>
public sealed record Dificultad(
    NivelDificultad Nivel,
    string Nombre,
    int VelocidadInicialMs,
    int VelocidadMinimaMs,
    int AceleracionPorComidaMs)
{
    public static Dificultad Facil { get; } = new(
        NivelDificultad.Facil,
        "Fácil",
        VelocidadInicialMs: 180,
        VelocidadMinimaMs: 180,
        AceleracionPorComidaMs: 0);

    public static Dificultad Normal { get; } = new(
        NivelDificultad.Normal,
        "Normal",
        VelocidadInicialMs: 135,
        VelocidadMinimaMs: 135,
        AceleracionPorComidaMs: 0);

    public static Dificultad Dificil { get; } = new(
        NivelDificultad.Dificil,
        "Difícil",
        VelocidadInicialMs: 105,
        VelocidadMinimaMs: 105,
        AceleracionPorComidaMs: 0);

    public static Dificultad Extremo { get; } = new(
        NivelDificultad.Extremo,
        "Extremo",
        VelocidadInicialMs: 80,
        VelocidadMinimaMs: 80,
        AceleracionPorComidaMs: 0);

    public static IReadOnlyList<Dificultad> Todas { get; } =
    [
        Facil,
        Normal,
        Dificil,
        Extremo
    ];

    public static Dificultad Obtener(NivelDificultad nivel) => nivel switch
    {
        NivelDificultad.Facil => Facil,
        NivelDificultad.Normal => Normal,
        NivelDificultad.Dificil => Dificil,
        NivelDificultad.Extremo => Extremo,
        _ => Normal
    };
}
