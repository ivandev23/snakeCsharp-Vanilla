namespace Culebrita.Core;

/// <summary>
/// Gestiona el cuerpo de la culebra, su dirección actual y la cola de giros pendientes.
/// </summary>
public sealed class Culebra
{
    private const int MaxColaDirecciones = 3;
    private readonly List<Punto> _segmentos = [];
    private readonly List<Punto> _segmentosAnteriores = [];
    private readonly Queue<Direccion> _colaDirecciones = new();

    public IReadOnlyList<Punto> Segmentos => _segmentos;
    public IReadOnlyList<Punto> SegmentosAnteriores => _segmentosAnteriores;
    public Punto Cabeza => _segmentos[0];
    public Direccion DireccionActual { get; private set; }

    public Culebra(IEnumerable<Punto> segmentosIniciales, Direccion direccionInicial)
    {
        Reiniciar(segmentosIniciales, direccionInicial);
    }

    public void Reiniciar(IEnumerable<Punto> segmentosIniciales, Direccion direccionInicial)
    {
        _segmentos.Clear();
        _segmentos.AddRange(segmentosIniciales);
        if (_segmentos.Count == 0)
            throw new ArgumentException("La culebra debe tener al menos un segmento.", nameof(segmentosIniciales));

        _segmentosAnteriores.Clear();
        _segmentosAnteriores.AddRange(_segmentos);

        _colaDirecciones.Clear();
        DireccionActual = direccionInicial;
    }

    /// <summary>
    /// Encola una dirección evitando giros duplicados y reversas de 180 grados.
    /// </summary>
    public bool EncolarDireccion(Direccion nuevaDireccion)
    {
        var ultima = _colaDirecciones.Count > 0 ? _colaDirecciones.Last() : DireccionActual;

        if (nuevaDireccion == ultima || nuevaDireccion.EsOpuestaA(ultima))
            return false;

        if (_colaDirecciones.Count >= MaxColaDirecciones)
            return false;

        _colaDirecciones.Enqueue(nuevaDireccion);
        return true;
    }

    /// <summary>
    /// Consume la siguiente dirección en cola (si existe) y devuelve la próxima posición de la cabeza.
    /// </summary>
    public Punto PrepararSiguienteCabeza()
    {
        if (_colaDirecciones.Count > 0)
            DireccionActual = _colaDirecciones.Dequeue();

        return Cabeza.Mover(DireccionActual);
    }

    /// <summary>
    /// Guarda el estado previo para interpolación y avanza la culebra hacia la nueva cabeza.
    /// </summary>
    public void Avanzar(Punto nuevaCabeza, bool crecer)
    {
        _segmentosAnteriores.Clear();
        _segmentosAnteriores.AddRange(_segmentos);

        _segmentos.Insert(0, nuevaCabeza);

        if (!crecer)
            _segmentos.RemoveAt(_segmentos.Count - 1);
    }

    /// <summary>
    /// Sincroniza el estado previo con el actual (útil al iniciar o pausar para no interpolar).
    /// </summary>
    public void FijarSnapshotActual()
    {
        _segmentosAnteriores.Clear();
        _segmentosAnteriores.AddRange(_segmentos);
    }

    public void Desplazar(int dx, int dy)
    {
        for (int i = 0; i < _segmentos.Count; i++)
            _segmentos[i] = new Punto(_segmentos[i].X + dx, _segmentos[i].Y + dy);

        for (int i = 0; i < _segmentosAnteriores.Count; i++)
            _segmentosAnteriores[i] = new Punto(_segmentosAnteriores[i].X + dx, _segmentosAnteriores[i].Y + dy);
    }

    public bool Contiene(Punto punto, bool ignorarCola = false)
    {
        int limite = ignorarCola && _segmentos.Count > 1
            ? _segmentos.Count - 1
            : _segmentos.Count;

        for (int i = 0; i < limite; i++)
        {
            if (_segmentos[i] == punto)
                return true;
        }

        return false;
    }
}
