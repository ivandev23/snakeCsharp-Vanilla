namespace Culebrita.Core;

public enum EstadoJuego
{
    Inicio,
    Jugando,
    Pausado,
    GameOver,
    Victoria
}

/// <summary>
/// Motor principal de la culebrita independiente de la interfaz (consola o web).
/// </summary>
public sealed class Juego
{
    private readonly Random _random;

    public int Ancho { get; }
    public int Alto { get; }
    public Dificultad Dificultad { get; private set; }
    public Culebra Culebra { get; }
    public Comida Comida { get; } = new();
    public EstadoJuego Estado { get; private set; }
    public int Puntos { get; private set; }
    public int VelocidadActualMs { get; private set; }
    public bool AcabaDeComer { get; private set; }
    public Punto? PosicionComidaAnterior { get; private set; }
    public bool EnGraciaDePared { get; private set; }

    public Juego(
        int ancho = 20,
        int alto = 20,
        Dificultad? dificultad = null,
        Random? random = null)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(ancho, 5);
        ArgumentOutOfRangeException.ThrowIfLessThan(alto, 5);

        Ancho = ancho;
        Alto = alto;
        Dificultad = dificultad ?? Dificultad.Normal;
        _random = random ?? Random.Shared;

        Culebra = new Culebra(CrearSegmentosIniciales(), Direccion.Derecha);
        Reiniciar();
    }

    private Punto[] CrearSegmentosIniciales()
    {
        int centroX = Ancho / 2;
        int centroY = Alto / 2;
        return
        [
            new Punto(centroX, centroY),
            new Punto(centroX - 1, centroY),
            new Punto(centroX - 2, centroY)
        ];
    }

    public void Reiniciar(Dificultad? nuevaDificultad = null)
    {
        if (nuevaDificultad is not null)
            Dificultad = nuevaDificultad;

        Culebra.Reiniciar(CrearSegmentosIniciales(), Direccion.Derecha);
        Comida.GenerarNueva(Ancho, Alto, Culebra, _random);

        Puntos = 0;
        VelocidadActualMs = Dificultad.VelocidadInicialMs;
        AcabaDeComer = false;
        PosicionComidaAnterior = null;
        EnGraciaDePared = false;
        Estado = EstadoJuego.Inicio;
    }

    public void CambiarDificultad(Dificultad nuevaDificultad)
    {
        Reiniciar(nuevaDificultad);
    }

    public void Iniciar()
    {
        if (Estado == EstadoJuego.Inicio)
        {
            Culebra.FijarSnapshotActual();
            Estado = EstadoJuego.Jugando;
        }
    }

    public bool EncolarDireccion(Direccion direccion)
    {
        if (Estado == EstadoJuego.Inicio)
        {
            // No permitir arrancar en reversa hacia el cuerpo inicial.
            if (direccion.EsOpuestaA(Culebra.DireccionActual))
                return false;

            Estado = EstadoJuego.Jugando;
        }

        if (Estado != EstadoJuego.Jugando)
            return false;

        return Culebra.EncolarDireccion(direccion);
    }

    public void AlternarPausa()
    {
        if (Estado == EstadoJuego.Jugando)
        {
            Culebra.FijarSnapshotActual();
            Estado = EstadoJuego.Pausado;
        }
        else if (Estado == EstadoJuego.Pausado)
        {
            Culebra.FijarSnapshotActual();
            Estado = EstadoJuego.Jugando;
        }
    }

    /// <summary>
    /// Avanza un tick de lógica del juego.
    /// </summary>
    public void Actualizar()
    {
        AcabaDeComer = false;
        PosicionComidaAnterior = null;

        if (Estado != EstadoJuego.Jugando)
            return;

        var siguienteCabeza = Culebra.PrepararSiguienteCabeza();

        bool chocaPared = siguienteCabeza.X < 0 || siguienteCabeza.X >= Ancho
                       || siguienteCabeza.Y < 0 || siguienteCabeza.Y >= Alto;

        if (chocaPared)
        {
            // Colchón de 1 tick en el borde para permitir giros de último instante sin chocar al instante
            if (!EnGraciaDePared)
            {
                EnGraciaDePared = true;
                Culebra.FijarSnapshotActual();
                return;
            }

            Estado = EstadoJuego.GameOver;
            return;
        }

        EnGraciaDePared = false;

        bool come = siguienteCabeza == Comida.Posicion;

        // Si no come, la cola avanza en este mismo tick y deja libre su celda.
        if (Culebra.Contiene(siguienteCabeza, ignorarCola: !come))
        {
            Estado = EstadoJuego.GameOver;
            return;
        }

        Culebra.Avanzar(siguienteCabeza, crecer: come);

        if (come)
        {
            Puntos++;
            AcabaDeComer = true;
            PosicionComidaAnterior = Comida.Posicion;

            if (Puntos == 45)
            {
                // Al llegar a 45 puntos (invierno) baja un poco la velocidad para dar un respiro
                VelocidadActualMs = Math.Min(
                    Dificultad.VelocidadInicialMs,
                    VelocidadActualMs + 28);
            }
            else if (Puntos >= 70)
            {
                // En otoño (70+ puntos) la aceleración sube de forma progresiva con cada manzana
                int aceleracionExtra = 2 + (Puntos - 70) / 4;
                int aceleracionTotal = Dificultad.AceleracionPorComidaMs + aceleracionExtra;
                int pisoOtono = Math.Max(30, Dificultad.VelocidadMinimaMs - 20);
                VelocidadActualMs = Math.Max(pisoOtono, VelocidadActualMs - aceleracionTotal);
            }
            else
            {
                VelocidadActualMs = Math.Max(
                    Dificultad.VelocidadMinimaMs,
                    VelocidadActualMs - Dificultad.AceleracionPorComidaMs);
            }

            if (!Comida.GenerarNueva(Ancho, Alto, Culebra, _random))
                Estado = EstadoJuego.Victoria;
        }
    }
}
