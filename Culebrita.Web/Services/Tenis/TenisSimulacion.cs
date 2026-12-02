namespace Culebrita.Web.Services.Tenis;

public sealed class JugadorTenis
{
    public double X, Y, VX, VY, SwingTimer;
    public int SwingSide = 1;
    public int Puntos, Juegos, Sets;

    /// <summary>Última acción (golpe) procesada: el cliente la usa para dejar de predecir.</summary>
    public int UltimaAccion;

    /// <summary>RTT medido por el cliente, en segundos.</summary>
    public double Latencia = 0.08;

    public double UltimaPosicionT;
}

public struct PelotaTenis
{
    public double X, Y, Z, VX, VY, VZ;
    public int UltimoGolpe, Botes;
    public bool Potente;

    /// <summary>El saque rozó la cinta de la red (si cae dentro es LET).</summary>
    public bool ToqueRed;
}

public sealed record ResultadoPartido(int Ganador, int JuegosP1, int JuegosP2, int SetsP1, int SetsP2, int DuracionMs);

/// <summary>
/// Simulación autoritativa de un partido de tenis online. Es un port 1:1 de la física de
/// wwwroot/js/tennisGame.js (mismas constantes y fórmulas) para que la predicción del cliente coincida.
///
/// Coordenadas: x ∈ [-1, 1] a lo ancho, y ∈ [-1, 1] a lo largo (red en y = 0), z = altura en px.
/// El jugador 1 está en y &gt; 0 (abajo) y el 2 en y &lt; 0 (arriba).
///
/// No es thread-safe: quien la use debe bloquear (SalaTenis.Candado).
/// </summary>
public sealed class TenisSimulacion
{
    public const double Gravedad = 380;
    public const double AlturaRed = 11;
    public const double PasoFijo = 1.0 / 120.0;

    // Reglas del saque (igual que tennisGame.js)
    private const double LineaSaque = 0.52;
    private const double LineaIndividuales = 0.76;
    private const double ToleranciaLinea = 0.02;
    private const double MargenCinta = 2.6;
    private const double HistorialSeg = 0.45;
    private const double ToleranciaAlcance = 0.05;

    public string Fase { get; private set; } = "idle"; // idle | serve_wait | serve_toss | toss_drop | rally | fault_pause | point_pause | gameover
    public int Saca { get; private set; } = 1;
    public int LadoSaque { get; private set; } = 1;

    /// <summary>Tras una falta, el siguiente saque es el segundo (si falla: doble falta).</summary>
    public bool SegundoSaque { get; private set; }
    public int ResetSeq { get; private set; }
    public int MatchId { get; private set; }
    public int Ganador { get; private set; }
    public int Golpes { get; private set; }
    public double Transcurrido { get; private set; }
    public double Tiempo { get; private set; }
    public int JuegosParaGanar { get; set; } = 3;

    public string[] Nombres { get; } = ["P1", "P2"];
    public JugadorTenis[] J { get; } = [new(), new()];
    public PelotaTenis B;

    private (string Texto, string Color, double Timer)? _aviso;
    private double _pausaPunto;
    private double _acumulador;
    private double _congelado;
    private PuntoPendiente? _pendiente;
    private ResultadoPartido? _resultado;
    private readonly List<(double T, PelotaTenis B)> _historial = [];
    private readonly List<object[]> _eventos = [];

    private sealed record PuntoPendiente(int Ganador, string Motivo, int Defensor, double Inicio, double Timer)
    {
        public double Timer { get; set; } = Timer;
    }

    public bool EnJuego => Fase is not ("idle" or "gameover");

    public TenisSimulacion()
    {
        PrepararPosiciones();
    }

    // ------------------------------------------------------------------ control

    public void IniciarPartido()
    {
        foreach (var j in J)
        {
            j.Puntos = j.Juegos = j.Sets = 0;
            j.SwingTimer = 0;
            j.UltimaPosicionT = Tiempo;
        }

        MatchId++;
        Saca = MatchId % 2 == 1 ? 1 : 2; // se alterna quién saca primero en cada revancha
        LadoSaque = 1;
        Transcurrido = 0;
        Ganador = 0;
        SegundoSaque = false;
        _resultado = null;
        PrepararSaque();
        _aviso = ("¡A JUGAR!", "#ffe66d", 1.1);
    }

    /// <summary>Corta el partido (p. ej. si un jugador abandona la sala).</summary>
    public void Detener()
    {
        Fase = "idle";
        Ganador = 0;
        _pendiente = null;
        _historial.Clear();
        PrepararPosiciones();
        ResetSeq++;
    }

    /// <summary>Congela la simulación unos segundos (p. ej. al reanudar tras una pausa).</summary>
    public void Congelar(double segundos, string? aviso)
    {
        _congelado = Math.Max(_congelado, segundos);
        if (aviso is not null)
            _aviso = (aviso, "#6ee7b7", segundos);
    }

    public ResultadoPartido? TomarResultado()
    {
        var r = _resultado;
        _resultado = null;
        return r;
    }

    // ------------------------------------------------------------------ entradas

    public void AplicarPosicion(int slot, int seq, double x, double y, double vx, double vy)
    {
        if (!EnJuego || seq != ResetSeq || slot is < 1 or > 2) return;
        if (!double.IsFinite(x) || !double.IsFinite(y) || !double.IsFinite(vx) || !double.IsFinite(vy)) return;

        var p = J[slot - 1];
        double minY = slot == 1 ? 0.18 : -1.12;
        double maxY = slot == 1 ? 1.12 : -0.18;
        bool sacando = Fase == "serve_wait" && Saca == slot;

        if (sacando)
        {
            x = Math.Clamp(x, -0.92, 0.92);
            y = p.Y;
        }
        else
        {
            x = Math.Clamp(x, -1.12, 1.12);
            y = Math.Clamp(y, minY, maxY);
        }

        // Límite de velocidad: el cliente manda su posición, pero no puede teletransportarse
        var dtPos = Math.Max(1.0 / 60, Tiempo - p.UltimaPosicionT);
        p.UltimaPosicionT = Tiempo;
        var maxDist = 1.95 * dtPos + 0.06;
        var dx = x - p.X;
        var dy = y - p.Y;
        var d = Math.Sqrt(dx * dx + dy * dy);
        if (d > maxDist)
        {
            x = p.X + dx / d * maxDist;
            y = p.Y + dy / d * maxDist;
        }

        p.X = x;
        p.Y = y;
        p.VX = Math.Clamp(vx, -1.6, 1.6); // al saque también: así el rival la ve dar pasos
        p.VY = sacando ? 0 : Math.Clamp(vy, -1.3, 1.3);
        if (sacando) B.X = p.X;
    }

    /// <summary>
    /// Golpe / saque de un jugador. (bx, by, bz) es dónde veía la pelota el cliente al pegar:
    /// sirve para la compensación de lag (se "rebobina" la pelota a ese instante).
    /// </summary>
    public void AplicarAccion(int slot, int id, double tx, double ty, bool potente, double bx, double by, double bz)
    {
        if (slot is < 1 or > 2) return;
        var p = J[slot - 1];
        if (id <= p.UltimaAccion) return;
        p.UltimaAccion = id;
        if (!EnJuego || _congelado > 0) return;
        if (!double.IsFinite(tx) || !double.IsFinite(ty)) return;

        if (Fase == "serve_wait")
        {
            if (Saca == slot) IniciarLanzamiento(slot);
            return;
        }
        if (Fase == "serve_toss")
        {
            if (Saca == slot && B.Z >= 10) Sacar(slot, potente, tx, ty, id);
            return;
        }
        if (Fase != "rally") return;

        p.SwingTimer = 0.22;
        p.SwingSide = B.X >= p.X ? 1 : -1;
        if (B.UltimoGolpe == slot) return;

        // Compensación de lag: se busca el instante reciente en que la pelota estaba a su alcance
        var ventana = VentanaLag(slot);
        var limiteFuturo = _pendiente is not null && _pendiente.Defensor == slot ? _pendiente.Inicio : double.MaxValue;

        (double T, PelotaTenis B)? mejor = null;
        double mejorDist = double.MaxValue;
        bool usarReferencia = double.IsFinite(bx) && double.IsFinite(by) && double.IsFinite(bz);

        void Considerar(double t, PelotaTenis b)
        {
            if (t < Tiempo - ventana || t > limiteFuturo) return;
            if (b.UltimoGolpe == slot || b.Botes >= 2) return;
            if (Golpes == 1 && b.Botes == 0) return; // el saque debe botar antes de devolverlo
            if (!EnAlcance(slot, p, b)) return;
            double dist = usarReferencia
                ? Math.Abs(b.X - bx) + Math.Abs(b.Y - by) + Math.Abs(b.Z - bz) / 60.0
                : Tiempo - t;
            if (dist < mejorDist)
            {
                mejorDist = dist;
                mejor = (t, b);
            }
        }

        foreach (var h in _historial) Considerar(h.T, h.B);
        Considerar(Tiempo, B);

        if (mejor is not { } elegido) return; // golpe al aire

        _pendiente = null;
        _historial.Clear();
        B = elegido.B;
        Golpear(slot, potente, tx, ty);
        Golpes++;
        _eventos.Add(["hit", slot, potente ? 1 : 0, id]);

        // Avanza la pelota desde el instante rebobinado, pero solo la MITAD del tiempo perdido:
        // si se avanzara todo, al rival le "aparecería" la pelota ya cerca. Así el lag se reparte
        // entre los dos (el que golpea ve una corrección mínima, suavizada en su pantalla).
        var restante = (Tiempo - elegido.T) * 0.5;
        while (restante > 1e-6 && Fase == "rally")
        {
            var h = Math.Min(PasoFijo, restante);
            PasoPelota(h);
            restante -= h;
        }
    }

    // ------------------------------------------------------------------ bucle

    public void Avanzar(double dt)
    {
        _acumulador += Math.Min(dt, 0.25);
        while (_acumulador >= PasoFijo)
        {
            _acumulador -= PasoFijo;
            Paso(PasoFijo);
        }
    }

    private void Paso(double dt)
    {
        Tiempo += dt;

        if (_aviso is { } a)
            _aviso = a.Timer - dt <= 0 ? null : (a.Texto, a.Color, a.Timer - dt);

        if (_congelado > 0)
        {
            _congelado = Math.Max(0, _congelado - dt);
            return;
        }

        foreach (var j in J)
            if (j.SwingTimer > 0) j.SwingTimer = Math.Max(0, j.SwingTimer - dt);

        if (!EnJuego) return;
        Transcurrido += dt;

        switch (Fase)
        {
            case "point_pause":
            case "fault_pause":
            case "toss_drop":
                PelotaMuerta(dt); // la bola sigue rebotando mientras se anuncia
                _pausaPunto -= dt;
                if (_pausaPunto <= 0) PrepararSaque();
                return;

            case "serve_toss":
                B.Z += B.VZ * dt;
                B.VZ -= Gravedad * dt;
                if (B.Z <= 0)
                {
                    // No golpeó el lanzamiento: cae, rebota, se anuncia y luego se recoloca (no es falta)
                    B.Z = 0;
                    B.VZ = Math.Abs(B.VZ) * 0.58;
                    B.VX = (Random.Shared.NextDouble() - 0.5) * 0.12;
                    B.VY = (Saca == 1 ? -1 : 1) * 0.06;
                    Fase = "toss_drop";
                    _pausaPunto = 1.3;
                    _aviso = ("¡SIN GOLPEAR!\nSE REPITE EL SAQUE", "#93c5fd", 1.3);
                    _eventos.Add(["tossdrop", Saca]);
                }
                return;

            case "rally":
                PasoPelota(dt);
                if (Fase != "rally") return;

                _historial.Add((Tiempo, B));
                while (_historial.Count > 0 && _historial[0].T < Tiempo - HistorialSeg)
                    _historial.RemoveAt(0);

                if (_pendiente is { } pp)
                {
                    pp.Timer -= dt;
                    if (pp.Timer <= 0)
                    {
                        _pendiente = null;
                        OtorgarPunto(pp.Ganador, pp.Motivo);
                    }
                }
                return;
        }
    }

    private void PasoPelota(double dt)
    {
        var prevY = B.Y;
        B.X += B.VX * dt;
        B.Y += B.VY * dt;
        B.Z += B.VZ * dt;
        B.VZ -= Gravedad * dt;

        bool puntuar = _pendiente is null;
        bool cruzaRed = (prevY > 0 && B.Y <= 0) || (prevY < 0 && B.Y >= 0);

        // Saque en el aire (aún sin botar): reglas del saque
        if (puntuar && Golpes == 1 && B.Botes == 0 && B.UltimoGolpe == Saca)
        {
            if (cruzaRed && Math.Abs(B.X) <= 1.06)
            {
                if (B.Z < AlturaRed)
                {
                    _eventos.Add(["net", B.X]);
                    RebotarEnRed(prevY);
                    Falta("¡RED!");
                    return;
                }
                if (B.Z < AlturaRed + MargenCinta)
                {
                    B.ToqueRed = true;
                    _eventos.Add(["netcord", B.X]);
                }
            }
            if (B.Z <= 0)
            {
                B.Z = 0;
                B.VZ = Math.Max(45, Math.Abs(B.VZ) * 0.76);
                if (!EnCuadroDeSaque(B.X, B.Y)) { Falta("¡FALTA!"); return; }
                if (B.ToqueRed) { Let(); return; }
                B.Botes = 1; // saque bueno
                return;
            }
            if (Math.Abs(B.Y) > 1.32) Falta("¡FALTA!");
            return;
        }

        // Red (y = 0)
        if (puntuar && cruzaRed)
        {
            if (Math.Abs(B.X) <= 1.06 && B.Z < AlturaRed)
            {
                _eventos.Add(["net", B.X]);
                RebotarEnRed(prevY);
                OtorgarPunto(Otro(B.UltimoGolpe), "¡EN LA RED!");
                return;
            }
        }

        // Bote
        if (B.Z <= 0)
        {
            B.Z = 0;
            B.VZ = Math.Max(45, Math.Abs(B.VZ) * 0.76);

            if (puntuar && B.Botes == 0)
            {
                bool dentro = Math.Abs(B.X) <= 0.84 && Math.Abs(B.Y) <= 1.04;
                if (!dentro)
                {
                    // El defensor pudo haberla voleado antes: se espera su posible golpe
                    Pendiente(Otro(B.UltimoGolpe), "¡FUERA!");
                    B.Botes++;
                    return;
                }
            }

            B.Botes++;
            if (puntuar && B.Botes >= 2)
            {
                Pendiente(B.UltimoGolpe, Golpes == 1 ? "¡ACE!" : "¡DOBLE BOTE!");
                return;
            }
        }

        if (!puntuar) return;

        if (B.Y > 1.32)
            Pendiente(B.Botes == 0 ? 1 : 2, B.Botes == 0 ? "¡FUERA!" : "¡PUNTO!");
        else if (B.Y < -1.32)
            Pendiente(B.Botes == 0 ? 2 : 1, B.Botes == 0 ? "¡FUERA!" : "¡PUNTO!");
    }

    /// <summary>
    /// Punto que depende de que el defensor NO haya llegado: se espera lo que tarda su golpe en llegar
    /// por la red antes de darlo por hecho.
    /// </summary>
    private void Pendiente(int ganador, string motivo)
    {
        var defensor = Otro(B.UltimoGolpe);
        _pendiente = new PuntoPendiente(ganador, motivo, defensor, Tiempo, VentanaLag(defensor));
    }

    private bool EnCuadroDeSaque(double x, double y)
    {
        // Cuadro cruzado del que resta: entre la red y la línea de saque, entre el centro y la lateral
        var sx = Saca == 1 ? -LadoSaque : LadoSaque;
        var sy = Saca == 1 ? -1 : 1;
        double ax = x * sx, ay = y * sy;
        return ax >= -ToleranciaLinea && ax <= LineaIndividuales + ToleranciaLinea
            && ay >= 0 && ay <= LineaSaque + ToleranciaLinea;
    }

    private void Falta(string motivo)
    {
        if (!SegundoSaque)
        {
            SegundoSaque = true;
            Fase = "fault_pause";
            _pausaPunto = 1.45;
            _aviso = ($"{motivo}\nSEGUNDO SAQUE", "#fde047", 1.45);
            _eventos.Add(["fault", Saca, 0]);
        }
        else
        {
            SegundoSaque = false;
            _eventos.Add(["fault", Saca, 1]);
            OtorgarPunto(Otro(Saca), "¡DOBLE FALTA!");
        }
    }

    private void Let()
    {
        Fase = "fault_pause";
        _pausaPunto = 1.25;
        _aviso = (SegundoSaque ? "¡LET!\nREPITE EL 2º SAQUE" : "¡LET!\nREPITE EL SAQUE", "#93c5fd", 1.25);
        _eventos.Add(["let", Saca]);
    }

    private void RebotarEnRed(double prevY)
    {
        B.Y = prevY;
        B.VY = -B.VY * 0.18;
        B.VX *= 0.45;
        B.VZ = Math.Min(B.VZ, 30);
    }

    /// <summary>Bola ya sin jugarse: rebota en red, suelo y valla hasta pararse (misma física que el cliente).</summary>
    private void PelotaMuerta(double dt)
    {
        var prevY = B.Y;
        B.X += B.VX * dt;
        B.Y += B.VY * dt;
        if (B.Z > 0 || B.VZ > 0)
        {
            B.Z += B.VZ * dt;
            B.VZ -= Gravedad * dt;
        }
        if (((prevY > 0 && B.Y <= 0) || (prevY < 0 && B.Y >= 0)) && Math.Abs(B.X) <= 1.06 && B.Z < AlturaRed)
            RebotarEnRed(prevY);
        if (B.Z <= 0 && B.VZ <= 0)
        {
            B.Z = 0;
            B.VZ = Math.Abs(B.VZ) * 0.58;
            if (B.VZ < 28) B.VZ = 0;
        }
        if (B.Z <= 0 && B.VZ == 0)
        {
            var k = Math.Exp(-2.6 * dt);
            B.VX *= k;
            B.VY *= k;
        }
        if (Math.Abs(B.Y) > 1.26) { B.Y = Math.Sign(B.Y) * 1.26; B.VY = -B.VY * 0.3; }
        if (Math.Abs(B.X) > 1.18) { B.X = Math.Sign(B.X) * 1.18; B.VX = -B.VX * 0.3; }
    }

    private double VentanaLag(int slot) => Math.Clamp(J[slot - 1].Latencia * 0.75 + 0.07, 0.07, 0.32);

    // ------------------------------------------------------------------ reglas

    private void PrepararPosiciones()
    {
        var srv = Saca;
        var side = LadoSaque;
        J[0].X = srv == 1 ? side * 0.34 : -side * 0.42;
        J[0].Y = 0.94;
        J[1].X = srv == 2 ? -side * 0.34 : side * 0.42;
        J[1].Y = -0.94;
        foreach (var j in J) { j.VX = 0; j.VY = 0; }

        var servidor = J[srv - 1];
        B = new PelotaTenis
        {
            X = servidor.X,
            Y = servidor.Y + (srv == 1 ? -0.04 : 0.04),
            Z = 13
        };
    }

    private void PrepararSaque()
    {
        PrepararPosiciones();
        Fase = "serve_wait";
        ResetSeq++;
        Golpes = 0;
        _pendiente = null;
        _historial.Clear();
    }

    private void IniciarLanzamiento(int slot)
    {
        Fase = "serve_toss";
        B.VZ = 152;
        _eventos.Add(["toss", slot]);
    }

    private void Sacar(int slot, bool potente, double tx, double ty, int id)
    {
        var p = J[slot - 1];
        bool sweet = B.Z >= 18 && B.Z <= 36;
        bool rapido = potente || sweet;

        p.SwingTimer = 0.24;
        p.SwingSide = LadoSaque;

        tx = Math.Clamp(tx, -0.76, 0.76);
        ty = slot == 1 ? Math.Clamp(ty, -0.92, -0.22) : Math.Clamp(ty, 0.22, 0.92);

        var speedY = rapido ? 2.45 : 1.88;
        var dirY = slot == 1 ? -1 : 1;
        var travel = Math.Max(0.05, Math.Abs(ty - B.Y) / speedY);

        B.VX = (tx - B.X) / travel;
        B.VY = dirY * speedY;
        B.VZ = (0.5 * Gravedad * travel * travel - B.Z) / travel;
        B.UltimoGolpe = slot;
        B.Botes = 0;
        B.Potente = rapido;
        B.ToqueRed = false;
        Golpes = 1;
        Fase = "rally";
        _historial.Clear();
        _eventos.Add(["hit", slot, rapido ? 1 : 0, id]);

        if (sweet && potente)
            _aviso = ("¡SAQUE POTENTE!", "#ffe66d", 0.8);
    }

    private void Golpear(int slot, bool potente, double tx, double ty)
    {
        tx = Math.Clamp(tx, -0.76, 0.76);
        ty = slot == 1 ? Math.Clamp(ty, -0.98, -0.14) : Math.Clamp(ty, 0.14, 0.98);

        var speedY = potente ? 2.68 : (Math.Abs(ty) < 0.45 ? 1.48 : 2.02);
        var dirY = slot == 1 ? -1 : 1;
        var travel = Math.Max(0.28, Math.Abs(ty - B.Y) / speedY);

        B.VX = (tx - B.X) / travel;
        B.VY = dirY * speedY;
        B.VZ = (0.5 * Gravedad * travel * travel - B.Z) / travel;
        B.UltimoGolpe = slot;
        B.Botes = 0;
        B.Potente = potente;
    }

    private void OtorgarPunto(int ganadorNum, string motivo)
    {
        if (Fase is "point_pause" or "gameover") return;
        SegundoSaque = false;

        var ganador = J[ganadorNum - 1];
        var perdedor = J[Otro(ganadorNum) - 1];
        ganador.Puntos++;

        bool juegoGanado = false;
        if (ganador.Puntos >= 4 && ganador.Puntos - perdedor.Puntos >= 2)
        {
            juegoGanado = true;
            ganador.Juegos++;
            ganador.Puntos = 0;
            perdedor.Puntos = 0;
            Saca = Otro(Saca);
            LadoSaque = 1;
        }
        else
        {
            LadoSaque = -LadoSaque;
        }

        bool partidoGanado = juegoGanado &&
            ((ganador.Juegos >= JuegosParaGanar && ganador.Juegos - perdedor.Juegos >= 2) ||
             ganador.Juegos >= JuegosParaGanar + 1);

        var nombre = Nombres[ganadorNum - 1];
        if (partidoGanado)
        {
            ganador.Sets++;
            Fase = "gameover";
            Ganador = ganadorNum;
            _aviso = ($"¡CAMPEÓN {nombre}!", "#ffe66d", 3.0);
            _eventos.Add(["victory", ganadorNum]);
            _resultado = new ResultadoPartido(
                ganadorNum, J[0].Juegos, J[1].Juegos, J[0].Sets, J[1].Sets,
                (int)Math.Round(Transcurrido * 1000));
        }
        else
        {
            Fase = "point_pause";
            _pausaPunto = juegoGanado ? 1.55 : 1.15;
            var texto = juegoGanado ? $"¡JUEGO {nombre}!" : motivo;
            _aviso = (texto, ganadorNum == 1 ? "#6ee7b7" : "#fca5a5", _pausaPunto);
            _eventos.Add(["point", ganadorNum, juegoGanado ? 1 : 0]);
        }
    }

    private static bool EnAlcance(int slot, JugadorTenis p, PelotaTenis b)
    {
        bool miLado = slot == 1 ? b.Y > -0.15 : b.Y < 0.15;
        return miLado
            && Math.Abs(b.X - p.X) <= 0.25 + ToleranciaAlcance
            && Math.Abs(b.Y - p.Y) <= 0.26 + ToleranciaAlcance
            && b.Z <= 38;
    }

    private static int Otro(int slot) => slot == 1 ? 2 : 1;

    // ------------------------------------------------------------------ snapshot

    public SnapshotTenis CrearSnapshot(string? pausa, string cancha, string ambiente, int juegos)
    {
        static double R(double v) => Math.Round(v, 3);
        static double[] Jug(JugadorTenis j) =>
            [R(j.X), R(j.Y), R(j.VX), R(j.VY), R(j.SwingTimer), j.SwingSide, j.Puntos, j.Juegos, j.Sets];

        var eventos = _eventos.Count > 0 ? _eventos.ToArray() : [];
        _eventos.Clear();

        return new SnapshotTenis(
            ph: Fase,
            sv: Saca,
            m: MatchId,
            s: ResetSeq,
            el: R(Transcurrido),
            w: Ganador,
            rh: Golpes,
            p: [Jug(J[0]), Jug(J[1])],
            b: [R(B.X), R(B.Y), R(B.Z), R(B.VX), R(B.VY), R(B.VZ), B.Potente ? 1 : 0, B.UltimoGolpe, B.Botes],
            co: _aviso is { } a ? [a.Texto, a.Color, R(a.Timer)] : null,
            ack: [J[0].UltimaAccion, J[1].UltimaAccion],
            ev: eventos,
            pz: pausa,
            fr: _congelado > 0 ? 1 : 0,
            cfg: [cancha, ambiente, juegos],
            n: [Nombres[0], Nombres[1]],
            ss: SegundoSaque ? 1 : 0);
    }
}

/// <summary>Foto del partido que se manda ~30 veces por segundo. Nombres cortos a propósito (ancho de banda).</summary>
public sealed record SnapshotTenis(
    string ph, int sv, int m, int s, double el, int w, int rh,
    double[][] p, double[] b, object[]? co, int[] ack, object[][] ev,
    string? pz, int fr, object[] cfg, string[] n, int ss);
