namespace Culebrita.Core;

/// <summary>
/// Administra la posición de la comida garantizando que nunca aparezca sobre la culebra.
/// </summary>
public sealed class Comida
{
    public Punto Posicion { get; private set; }

    public bool GenerarNueva(int ancho, int alto, Culebra culebra, Random random)
    {
        int totalCeldas = ancho * alto;
        if (culebra.Segmentos.Count >= totalCeldas)
            return false;

        // Intentos aleatorios rápidos cuando hay suficiente espacio libre.
        if (culebra.Segmentos.Count < totalCeldas * 0.75)
        {
            for (int intento = 0; intento < 256; intento++)
            {
                var candidato = new Punto(random.Next(0, ancho), random.Next(0, alto));
                if (!culebra.Contiene(candidato))
                {
                    Posicion = candidato;
                    return true;
                }
            }
        }

        // Respaldo determinista sobre celdas libres cuando el tablero está casi lleno.
        var libres = new List<Punto>(totalCeldas - culebra.Segmentos.Count);
        for (int y = 0; y < alto; y++)
        {
            for (int x = 0; x < ancho; x++)
            {
                var p = new Punto(x, y);
                if (!culebra.Contiene(p))
                    libres.Add(p);
            }
        }

        if (libres.Count == 0)
            return false;

        Posicion = libres[random.Next(libres.Count)];
        return true;
    }
}
