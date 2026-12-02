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

CREATE TABLE IF NOT EXISTS tenis_partidas_online (
    id BIGSERIAL PRIMARY KEY,
    fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ganador_id TEXT NULL,
    ganador_nombre VARCHAR(24) NOT NULL,
    perdedor_id TEXT NULL,
    perdedor_nombre VARCHAR(24) NOT NULL,
    juegos_ganador INTEGER NOT NULL,
    juegos_perdedor INTEGER NOT NULL,
    duracion_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tenis_partidas_online_fecha
    ON tenis_partidas_online (fecha DESC);

-- Cuentas opcionales (usuario + contraseña con hash PBKDF2) para abrir un perfil en otro dispositivo
CREATE TABLE IF NOT EXISTS cuentas_jugadores (
    id TEXT PRIMARY KEY,
    usuario VARCHAR(20) NOT NULL,
    password_hash TEXT NOT NULL,
    creada TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizada TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_cuentas_jugadores_usuario
    ON cuentas_jugadores (lower(usuario));

-- Buscaminas: mejor tiempo por jugador y dificultad
CREATE TABLE IF NOT EXISTS buscaminas_ranking (
    id TEXT NOT NULL,
    dificultad VARCHAR(10) NOT NULL,
    nombre VARCHAR(24) NOT NULL,
    foto_data_url TEXT NULL,
    mejor_tiempo_ms INTEGER NOT NULL,
    fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, dificultad)
);

CREATE INDEX IF NOT EXISTS idx_buscaminas_ranking_orden
    ON buscaminas_ranking (dificultad, mejor_tiempo_ms ASC, fecha ASC);
