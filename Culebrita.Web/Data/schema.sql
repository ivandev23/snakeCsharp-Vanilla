CREATE TABLE IF NOT EXISTS jugadores_ranking (
    id TEXT PRIMARY KEY,
    nombre VARCHAR(24) NOT NULL,
    foto_data_url TEXT NULL,
    mejor_puntaje INTEGER NOT NULL DEFAULT 0,
    dificultad_mejor_puntaje VARCHAR(24) NOT NULL DEFAULT 'Normal',
    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ultima_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jugadores_ranking_orden
    ON jugadores_ranking (mejor_puntaje DESC, ultima_actualizacion ASC);

CREATE TABLE IF NOT EXISTS tenis_ranking (
    id TEXT PRIMARY KEY,
    nombre VARCHAR(24) NOT NULL,
    foto_data_url TEXT NULL,
    mejor_tiempo_ms INTEGER NOT NULL,
    dificultad_mejor_tiempo VARCHAR(24) NOT NULL DEFAULT 'Normal',
    juegos_meta INTEGER NOT NULL DEFAULT 3,
    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ultima_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenis_ranking_orden
    ON tenis_ranking (mejor_tiempo_ms ASC, ultima_actualizacion ASC);
