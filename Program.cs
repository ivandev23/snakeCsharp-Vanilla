using System;
using System.Collections.Generic;
using System.Threading;

class Program
{
    static int ancho = 40;
    static int alto = 20;

    static void Main()
    {
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        Console.CursorVisible = false;
        Console.Clear();

        DibujarBordes();

        var culebra = new List<(int x, int y)> { (10, 10), (9, 10), (8, 10) };
        var random = new Random();
        var comida = NuevaComida(culebra, random); // ← cambio
        int dx = 1, dy = 0;
        int puntos = 0;
        int velocidad = 150;

        while (true)
        {
            // 1. Leer teclado
            if (Console.KeyAvailable)
            {
                var tecla = Console.ReadKey(true).Key;
                if (tecla == ConsoleKey.UpArrow && dy == 0)    { dx = 0; dy = -1; }
                if (tecla == ConsoleKey.DownArrow && dy == 0)  { dx = 0; dy = 1; }
                if (tecla == ConsoleKey.LeftArrow && dx == 0)  { dx = -1; dy = 0; }
                if (tecla == ConsoleKey.RightArrow && dx == 0) { dx = 1; dy = 0; }
            }

            // 2. Calcular nueva cabeza
            var cabeza = culebra[0];
            var nueva = (x: cabeza.x + dx, y: cabeza.y + dy);

            // 3. Revisar choques
            if (nueva.x <= 0 || nueva.x >= ancho || nueva.y <= 0 || nueva.y >= alto
                || culebra.Contains(nueva))
                break;

            culebra.Insert(0, nueva);

            // 4. ¿Comió?
            if (nueva == comida)
            {
                puntos++;
                if (velocidad > 50) velocidad -= 5;
                comida = NuevaComida(culebra, random); // ← cambio
            }
            else
            {
                var cola = culebra[^1];
                Console.SetCursorPosition(cola.x, cola.y);
                Console.Write(" ");
                culebra.RemoveAt(culebra.Count - 1);
            }

            // 5. Dibujar
            Console.ForegroundColor = ConsoleColor.Red;
            Console.SetCursorPosition(comida.x, comida.y); Console.Write("●");

            Console.ForegroundColor = ConsoleColor.Green;
            foreach (var p in culebra)
            {
                Console.SetCursorPosition(p.x, p.y); Console.Write("■");
            }

            Console.ForegroundColor = ConsoleColor.Yellow;
            Console.SetCursorPosition(nueva.x, nueva.y); Console.Write("■");

            Console.ForegroundColor = ConsoleColor.White;
            Console.SetCursorPosition(0, alto + 1);
            Console.Write($"Puntos: {puntos}");

            Thread.Sleep(velocidad);
        }

        // Game Over
        Console.ForegroundColor = ConsoleColor.Magenta;
        Console.SetCursorPosition(ancho / 2 - 5, alto / 2);
        Console.Write("GAME OVER!");
        Console.SetCursorPosition(0, alto + 2);
        Console.ResetColor();
    }

    static void DibujarBordes()
    {
        Console.ForegroundColor = ConsoleColor.DarkCyan;
        for (int x = 0; x <= ancho; x++)
        {
            Console.SetCursorPosition(x, 0); Console.Write("█");
            Console.SetCursorPosition(x, alto); Console.Write("█");
        }
        for (int y = 0; y <= alto; y++)
        {
            Console.SetCursorPosition(0, y); Console.Write("█");
            Console.SetCursorPosition(ancho, y); Console.Write("█");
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