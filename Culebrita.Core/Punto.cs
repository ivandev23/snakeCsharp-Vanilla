namespace Culebrita.Core;

/// <summary>
/// Representa una coordenada entera dentro de la cuadrícula del tablero.
/// </summary>
public readonly record struct Punto(int X, int Y)
{
    public Punto Mover(Direccion direccion) => new(X + direccion.Dx, Y + direccion.Dy);
}

/// <summary>
/// Representa un vector unitario de movimiento en la cuadrícula.
/// </summary>
public readonly record struct Direccion(int Dx, int Dy)
{
    public static Direccion Arriba => new(0, -1);
    public static Direccion Abajo => new(0, 1);
    public static Direccion Izquierda => new(-1, 0);
    public static Direccion Derecha => new(1, 0);

    public bool EsOpuestaA(Direccion otra) => Dx == -otra.Dx && Dy == -otra.Dy;
}
