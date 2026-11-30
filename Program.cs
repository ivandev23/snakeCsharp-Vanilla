using System;
using System.Diagnostics;
using System.Threading;
using Culebrita.Core;

class Program
{
    const int AnchoTablero = 29;
    const int AltoTablero = 19;

    static void Main()
    {
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        Console.CursorVisible = false;
        Console.Clear();

        var juego = new Juego(AnchoTablero, AltoTablero, Dificultad.Normal);
        juego.Iniciar();

        DibujarBordes();
        DibujarTodo(juego);

        var reloj = Stopwatch.StartNew();

        while (juego.Estado is EstadoJuego.Jugando or EstadoJuego.Pausado)
        {
            while (Console.KeyAvailable)
            {
                var tecla = Console.ReadKey(true).Key;
                if (tecla == ConsoleKey.Spacebar)
                {
                    juego.AlternarPausa();
                    MostrarEstadoPausa(juego.Estado == EstadoJuego.Pausado, juego.Puntos);
                    continue;
                }

                Direccion? nuevaDir = tecla switch
                {
                    ConsoleKey.UpArrow or ConsoleKey.W => Direccion.Arriba,
                    ConsoleKey.DownArrow or ConsoleKey.S => Direccion.Abajo,
                    ConsoleKey.LeftArrow or ConsoleKey.A => Direccion.Izquierda,
                    ConsoleKey.RightArrow or ConsoleKey.D => Direccion.Derecha,
                    _ => null
                };

                if (nuevaDir is Direccion dir)
                    juego.EncolarDireccion(dir);
            }

            if (juego.Estado == EstadoJuego.Pausado || reloj.ElapsedMilliseconds < juego.VelocidadActualMs)
            {
                Thread.Sleep(1);
                continue;
            }
            reloj.Restart();

            var cabezaAnterior = juego.Culebra.Cabeza;
            var colaAnterior = juego.Culebra.Segmentos[^1];

            juego.Actualizar();

            if (juego.Estado is EstadoJuego.GameOver or EstadoJuego.Victoria)
                break;

            if (juego.EnGraciaDePared)
                continue;

            Pintar(cabezaAnterior.X + 1, cabezaAnterior.Y + 1, ConsoleColor.Green);
            Pintar(juego.Culebra.Cabeza.X + 1, juego.Culebra.Cabeza.Y + 1, ConsoleColor.Yellow);

            if (juego.AcabaDeComer)
            {
                Pintar(juego.Comida.Posicion.X + 1, juego.Comida.Posicion.Y + 1, ConsoleColor.Red);
                MostrarPuntos(juego.Puntos);
            }
            else
            {
                Borrar(colaAnterior.X + 1, colaAnterior.Y + 1);
            }
        }

        Console.ForegroundColor = juego.Estado == EstadoJuego.Victoria
            ? ConsoleColor.Green
            : ConsoleColor.Magenta;
        Console.SetCursorPosition(AnchoTablero - 4, (AltoTablero + 1) / 2);
        Console.Write(juego.Estado == EstadoJuego.Victoria ? "GANASTE!" : "GAME OVER!");
        Console.SetCursorPosition(0, AltoTablero + 4);
        Console.ResetColor();
    }

    static void DibujarTodo(Juego juego)
    {
        foreach (var p in juego.Culebra.Segmentos)
            Pintar(p.X + 1, p.Y + 1, ConsoleColor.Green);

        Pintar(juego.Culebra.Cabeza.X + 1, juego.Culebra.Cabeza.Y + 1, ConsoleColor.Yellow);
        Pintar(juego.Comida.Posicion.X + 1, juego.Comida.Posicion.Y + 1, ConsoleColor.Red);
        MostrarPuntos(juego.Puntos);
    }

    static void Pintar(int x, int y, ConsoleColor color)
    {
        Console.SetCursorPosition(x * 2, y);
        Console.ForegroundColor = color;
        Console.Write("██");
    }

    static void Borrar(int x, int y)
    {
        Console.SetCursorPosition(x * 2, y);
        Console.Write("  ");
    }

    static void MostrarPuntos(int puntos)
    {
        Console.ForegroundColor = ConsoleColor.White;
        Console.SetCursorPosition(0, AltoTablero + 2);
        Console.Write($"Puntos: {puntos}   ");
    }

    static void MostrarEstadoPausa(bool pausado, int puntos)
    {
        Console.ForegroundColor = ConsoleColor.Yellow;
        Console.SetCursorPosition(0, AltoTablero + 2);
        Console.Write(pausado ? $"Puntos: {puntos}  [PAUSA]   " : $"Puntos: {puntos}            ");
    }

    static void DibujarBordes()
    {
        int maxX = AnchoTablero + 1;
        int maxY = AltoTablero + 1;

        for (int x = 0; x <= maxX; x++)
        {
            Pintar(x, 0, ConsoleColor.DarkCyan);
            Pintar(x, maxY, ConsoleColor.DarkCyan);
        }
        for (int y = 0; y <= maxY; y++)
        {
            Pintar(0, y, ConsoleColor.DarkCyan);
            Pintar(maxX, y, ConsoleColor.DarkCyan);
        }
    }
}
