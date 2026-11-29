using System;
using System.Collections.Generic;
using System.Threading;


class Program
{
    static int ancho = 40;
    static int alto = 20;

    static void Main()
    {
        Console.CursorVisible = false;
        Console.Clear();

        var culebra = new List<(int x, int y)> { (10, 10), (9, 10), (8, 10) };
        var random = new Random();
        var comida = (x: random.Next(1, ancho), y: random.Next(1, alto));
        int dx = 1, dy = 0; // dirección: empieza moviéndose a la derecha
        int puntos = 0;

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
}