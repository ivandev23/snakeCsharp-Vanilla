namespace Culebrita.Core;

public enum NivelDificultad
{
    Facil,
    Normal,
    Dificil,
    Extremo
}

/// <summary>
/// Configura la velocidad inicial, mínima y cuánto acelera la culebra al comer.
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
        VelocidadInicialMs: 195,
        VelocidadMinimaMs: 120,
        AceleracionPorComidaMs: 1);

    public static Dificultad Normal { get; } = new(
        NivelDificultad.Normal,
        "Normal",
        VelocidadInicialMs: 120,
        VelocidadMinimaMs: 60,
        AceleracionPorComidaMs: 4);

    public static Dificultad Dificil { get; } = new(
        NivelDificultad.Dificil,
        "Difícil",
        VelocidadInicialMs: 95,
        VelocidadMinimaMs: 46,
        AceleracionPorComidaMs: 5);

    public static Dificultad Extremo { get; } = new(
        NivelDificultad.Extremo,
        "Extremo",
        VelocidadInicialMs: 78,
        VelocidadMinimaMs: 36,
        AceleracionPorComidaMs: 7);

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
