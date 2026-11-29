using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading;

class Program
{
    static int ancho = 30; // ahora en celdas (cada celda ocupa 2 caracteres)
    static int alto = 20;

    static void Main()
    {
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        Console.CursorVisible = false;
        Console.Clear();

        DibujarBordes();

        var culebra = new List<(int x, int y)> { (10, 10), (9, 10), (8, 10) };
        var random = new Random();
        var comida = NuevaComida(culebra, random);
        int dx = 1, dy = 0;
        int puntos = 0;
        int velocidad = 120;

        var direcciones = new Queue<(int dx, int dy)>();
        var reloj = Stopwatch.StartNew();

        // Dibujo inicial (solo una vez)
        foreach (var p in culebra) Pintar(p.x, p.y, ConsoleColor.Green);
        Pintar(culebra[0].x, culebra[0].y, ConsoleColor.Yellow);
        Pintar(comida.x, comida.y, ConsoleColor.Red);
        MostrarPuntos(puntos);

        while (true)
        {
            // 1. Leer TODAS las teclas pendientes y guardarlas en la cola
            while (Console.KeyAvailable)
            {
                var tecla = Console.ReadKey(true).Key;
                var ultima = direcciones.Count > 0 ? direcciones.Last() : (dx, dy);

                (int dx, int dy) nuevaDir = tecla switch
                {
                    ConsoleKey.UpArrow    => (0, -1),
                    ConsoleKey.DownArrow  => (0, 1),
                    ConsoleKey.LeftArrow  => (-1, 0),
                    ConsoleKey.RightArrow => (1, 0),
                    _ => ultima
                };

                bool esReversa = nuevaDir.dx == -ultima.dx && nuevaDir.dy == -ultima.dy;
                if (nuevaDir != ultima && !esReversa && direcciones.Count < 3)
                    direcciones.Enqueue(nuevaDir);
            }

            // 2. Esperar hasta que toque moverse (sin bloquear el teclado)
            if (reloj.ElapsedMilliseconds < velocidad)
            {
                Thread.Sleep(1);
                continue;
            }
            reloj.Restart();

            // 3. Tomar la siguiente dirección de la cola
            if (direcciones.Count > 0)
                (dx, dy) = direcciones.Dequeue();

            // 4. Calcular nueva cabeza
            var cabeza = culebra[0];
            var nueva = (x: cabeza.x + dx, y: cabeza.y + dy);

            // 5. Revisar choques
            if (nueva.x <= 0 || nueva.x >= ancho || nueva.y <= 0 || nueva.y >= alto
                || culebra.Contains(nueva))
                break;

            // 6. Pintar SOLO lo que cambia
            Pintar(cabeza.x, cabeza.y, ConsoleColor.Green);   // la cabeza vieja ahora es cuerpo
            culebra.Insert(0, nueva);
            Pintar(nueva.x, nueva.y, ConsoleColor.Yellow);    // cabeza nueva

            if (nueva == comida)
            {
                puntos++;
                if (velocidad > 50) velocidad -= 4;
                comida = NuevaComida(culebra, random);
                Pintar(comida.x, comida.y, ConsoleColor.Red);
                MostrarPuntos(puntos);
            }
            else
            {
                var cola = culebra[^1];
                Borrar(cola.x, cola.y);
                culebra.RemoveAt(culebra.Count - 1);
            }
        }

        // Game Over
        Console.ForegroundColor = ConsoleColor.Magenta;
        Console.SetCursorPosition(ancho - 5, alto / 2);
        Console.Write("GAME OVER!");
        Console.SetCursorPosition(0, alto + 3);
        Console.ResetColor();
    }

    // Pinta una celda (2 caracteres de ancho para que se vea cuadrada)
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
        Console.SetCursorPosition(0, alto + 1);
        Console.Write($"Puntos: {puntos}   ");
    }

    static void DibujarBordes()
    {
        for (int x = 0; x <= ancho; x++)
        {
            Pintar(x, 0, ConsoleColor.DarkCyan);
            Pintar(x, alto, ConsoleColor.DarkCyan);
        }
        for (int y = 0; y <= alto; y++)
        {
            Pintar(0, y, ConsoleColor.DarkCyan);
            Pintar(ancho, y, ConsoleColor.DarkCyan);
        }
    }

    static (int x, int y) NuevaComida(List<(int x, int y)> culebra, Random random)
    {
        (int x, int y) pos;
        do
        {
            pos = (random.Next(1, ancho), random.Next(1, alto));
        } while (culebra.Contains(pos));
        return pos;
    }
}