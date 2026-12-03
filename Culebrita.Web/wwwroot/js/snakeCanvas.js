(() => {
    const APPLE_SPRITE = [
        ".....GG..",
        "....TG...",
        ".RRRTRRR.",
        "RHHHRRRDR",
        "RHHRRRRDR",
        "RRRRRRDDR",
        "RRRRRDDDR",
        ".RRRRDDR.",
        "..RRRRR.."
    ];

    let canvas = null;
    let ctx = null;
    let boardWrapper = null;
    let dotNetRef = null;
    let rafId = null;
    let resizeObserver = null;

    let currentSnapshot = null;
    let tickStartTime = performance.now();
    let particles = [];
    let themeColors = {};

    let camCols = 20;
    let camFromCols = 20;
    let camTargetCols = 20;
    let camShift = 0;
    let camFromShift = 0;
    let camZoomStart = 0;
    const CAM_ZOOM_MS = 950;

    // ---------------- Motor local en cliente (60 FPS sin latencia de red) ----------------
    // Velocidad: cada fruta multiplica el tiempo por casilla por 0,985 (sube de forma exponencial)
    // hasta un TOPE por dificultad. Normal: 135 ms (7,4 casillas/s) → tope 78 ms (12,8 casillas/s)
    // hacia los 37 puntos. En Extremo además aparece un bloque cada 5 puntos.
    const SNAKE_DIFFS = {
        Facil: { key: "Facil", nombre: "Fácil", tickMs: 180, minTickMs: 112 },
        Normal: { key: "Normal", nombre: "Normal", tickMs: 135, minTickMs: 78 },
        Dificil: { key: "Dificil", nombre: "Difícil", tickMs: 105, minTickMs: 60 },
        Extremo: { key: "Extremo", nombre: "Extremo", tickMs: 80, minTickMs: 46 }
    };
    const SPEED_DECAY = 0.985;
    const tickForPoints = (diff, points) =>
        Math.max(diff.minTickMs, Math.round(diff.tickMs * Math.pow(SPEED_DECAY, points)));

    // Bloques del modo Extremo
    const OBSTACLE_EVERY = 5;          // un bloque nuevo cada 5 puntos
    const OBSTACLE_SAFE_DIST = 4;      // nunca aparece pegado a la cabeza
    const OBSTACLE_MAX_RATIO = 0.06;   // como mucho el 6 % del tablero
    const BLOCK_WARN_MS = 1700;        // aviso en rojo (3x3) antes de que caiga
    const BLOCK_FALL_MS = 340;         // la caída ocupa el final del aviso

    // Generador de números para las manzanas (en online se usa uno con semilla compartida)
    let rngFn = Math.random;

    const DIRS = {
        up: { dx: 0, dy: -1 },
        down: { dx: 0, dy: 1 },
        left: { dx: -1, dy: 0 },
        right: { dx: 1, dy: 0 }
    };

    const MAX_BROWSER_PROFILES = 2;
    const PROFILES_STORAGE_KEY = "culebrita_player_profiles";
    const PROFILE_STORAGE_KEY = "culebrita_player_profile";
    const PLAYER_ID_KEY = "culebrita_player_id";

    const engine = {
        enabled: false,
        cols: 20,
        rows: 20,
        diff: SNAKE_DIFFS.Normal,
        snake: [],
        prevSnake: [],
        dir: { dx: 1, dy: 0 },
        dirQueue: [],
        food: { x: 14, y: 10, kind: "cereza" },
        obstacles: [],      // bloques fijos (modo Extremo): chocar con uno es perder
        pendingBlocks: [],  // bloques avisados que aún no han caído: { x, y, ticksLeft, fallTicks }
        moves: 0,           // pasos dados: da identidad a cada segmento (rayas, arcoíris…)
        lastEatAt: 0,
        state: "Inicio", // Inicio | Jugando | Pausado | GameOver | Victoria
        points: 0,
        tickMs: 120,
        inWallGrace: false,
        record: 0,
        recordAtStart: 0,
        nuevoRecord: false,
        recordCelebrated: false,
        stormShown: false,
        winterShown: false,
        autumnShown: false,
        phaseFreezeUntil: 0,
        modalOpen: false
    };

    const myGulps = []; // momentos en que comí (para la animación del trago)

    // Tiempo jugado (se pausa en pausa / fin); lo muestra la barra de cada tablero
    let playedMs = 0;
    let lastClockFrame = 0;
    let clockLabelTimer = null;

    function engineContains(pt, ignoreTail = false) {
        const limit = ignoreTail && engine.snake.length > 1
            ? engine.snake.length - 1
            : engine.snake.length;
        for (let i = 0; i < limit; i++) {
            if (engine.snake[i].x === pt.x && engine.snake[i].y === pt.y) return true;
        }
        return false;
    }

    const isObstacle = (pt) => engine.obstacles.some(o => o.x === pt.x && o.y === pt.y);
    const isPendingBlock = (pt) => engine.pendingBlocks.some(o => o.x === pt.x && o.y === pt.y);
    const freeForFood = (pt) => !engineContains(pt, false) && !isObstacle(pt) && !isPendingBlock(pt);

    // Distancia al borde (0 = casilla pegada a la pared)
    const ringOf = (x, y) => Math.min(x, y, engine.cols - 1 - x, engine.rows - 1 - y);

    function engineSpawnFood() {
        const total = engine.cols * engine.rows - engine.obstacles.length;
        if (engine.snake.length >= total) return false;
        const kind = pickFruitKind(sceneOf(engine.points), rngFn);

        if (engine.snake.length < total * 0.75) {
            for (let i = 0; i < 256; i++) {
                const cand = {
                    x: Math.floor(rngFn() * engine.cols),
                    y: Math.floor(rngFn() * engine.rows)
                };
                if (!freeForFood(cand)) continue;
                // Un reparto uniforme pone ~1 de cada 5 frutas pegada a la pared (y casi 2 de cada 5
                // a 2 casillas o menos), que obliga a ir al borde. Se descartan casi todas las del borde
                // y parte de la segunda fila; si el tablero está lleno, vale cualquiera.
                const ring = ringOf(cand.x, cand.y);
                const reject = ring === 0 ? 0.85 : ring === 1 ? 0.45 : 0;
                if (i < 200 && reject && rngFn() < reject) continue;
                engine.food = { ...cand, kind };
                return true;
            }
        }

        const free = [];
        for (let y = 0; y < engine.rows; y++) {
            for (let x = 0; x < engine.cols; x++) {
                const p = { x, y };
                if (freeForFood(p)) free.push(p);
            }
        }
        if (free.length === 0) return false;
        engine.food = { ...free[Math.floor(rngFn() * free.length)], kind };
        return true;
    }

    // ¿Puede caer un bloque en (x, y)?  strict = al avisarlo (más margen); si no, al caer.
    //  · nunca en la culebra, en otro bloque ni en otro aviso
    //  · nunca en la fruta ni en sus 4 vecinas (no la encierra)
    //  · lejos de la cabeza (4 casillas al avisar, 2 al caer)
    //  · nunca en las casillas que tiene delante (6 al avisar, 3 al caer), mirando también el
    //    giro que tenga en cola
    function blockCellAllowed(x, y, strict, ignore = null) {
        const p = { x, y };
        if (x < 0 || y < 0 || x >= engine.cols || y >= engine.rows) return false;
        if (engineContains(p, false) || isObstacle(p)) return false;
        if (engine.pendingBlocks.some(o => o !== ignore && o.x === x && o.y === y)) return false;
        if (Math.abs(x - engine.food.x) + Math.abs(y - engine.food.y) <= 1) return false;
        const head = engine.snake[0];
        if (Math.abs(x - head.x) + Math.abs(y - head.y) < (strict ? OBSTACLE_SAFE_DIST : 2)) return false;
        const reach = strict ? 6 : 3;
        const dirs = [engine.dir, ...engine.dirQueue];
        for (const d of dirs) {
            const ahead = d.dx !== 0
                ? y === head.y && Math.sign(x - head.x) === d.dx && Math.abs(x - head.x) <= reach
                : x === head.x && Math.sign(y - head.y) === d.dy && Math.abs(y - head.y) <= reach;
            if (ahead) return false;
        }
        return true;
    }

    // Avisa un bloque nuevo (Extremo): primero un recuadro rojo de 3x3, luego cae en el centro
    function engineSpawnObstacle() {
        const limit = Math.floor(engine.cols * engine.rows * OBSTACLE_MAX_RATIO);
        if (engine.obstacles.length + engine.pendingBlocks.length >= limit) return false;
        const cands = [];
        for (let y = 0; y < engine.rows; y++) {
            for (let x = 0; x < engine.cols; x++) {
                if (blockCellAllowed(x, y, true)) cands.push({ x, y });
            }
        }
        if (!cands.length) return false;
        const pick = cands[Math.floor(rngFn() * cands.length)];
        const tick = Math.max(30, engine.tickMs);
        const warnTicks = Math.max(6, Math.ceil(BLOCK_WARN_MS / tick));
        engine.pendingBlocks.push({
            x: pick.x, y: pick.y,
            ticksLeft: warnTicks,
            fallTicks: Math.max(2, Math.min(warnTicks - 1, Math.ceil(BLOCK_FALL_MS / tick)))
        });
        return true;
    }

    // Cada paso: los avisos avanzan; al llegar a 0 el bloque cae si la casilla sigue siendo segura.
    // Si no (p. ej. la culebra está encima), espera y vuelve a caer en cuanto se despeja.
    function engineAdvanceBlocks(now) {
        let landed = false;
        for (let k = engine.pendingBlocks.length - 1; k >= 0; k--) {
            const pb = engine.pendingBlocks[k];
            if (pb.ticksLeft > 0) pb.ticksLeft--;
            if (pb.ticksLeft > 0) continue;
            if (!blockCellAllowed(pb.x, pb.y, false, pb)) {
                pb.ticksLeft = pb.fallTicks; // se queda avisando y repite la caída
                continue;
            }
            engine.pendingBlocks.splice(k, 1);
            engine.obstacles.push({ x: pb.x, y: pb.y, born: now });
            landed = true;
        }
        return landed;
    }

    function syncEngineSnapshot(ateFood = false, eatenPos = null, resetClock = false) {
        const now = performance.now();
        const prevSnap = currentSnapshot;
        const nextCols = engine.cols;

        currentSnapshot = {
            cols: engine.cols,
            rows: engine.rows,
            prevSnake: engine.prevSnake.map(p => ({ x: p.x, y: p.y })),
            snake: engine.snake.map(p => ({ x: p.x, y: p.y })),
            food: { x: engine.food.x, y: engine.food.y, kind: engine.food.kind },
            obstacles: engine.obstacles,
            pendingBlocks: engine.pendingBlocks.map(o => ({ ...o })),
            moves: engine.moves,
            points: engine.points,
            lastEatAt: engine.lastEatAt,
            gulps: myGulps,
            dir: { dx: engine.dir.dx, dy: engine.dir.dy },
            state: engine.state,
            tickMs: engine.inWallGrace ? Math.max(engine.tickMs, 115) : engine.tickMs,
            ateFood,
            eatenPos
        };

        if (nextCols !== camTargetCols) {
            if (nextCols > camTargetCols) {
                const deltaShift = (nextCols - camTargetCols) / 2;
                camFromCols = camCols;
                camTargetCols = nextCols;
                camFromShift = camShift + deltaShift;
                camZoomStart = now;
            } else {
                camCols = nextCols;
                camFromCols = nextCols;
                camTargetCols = nextCols;
                camShift = 0;
                camFromShift = 0;
            }
        }

        if (resetClock || !prevSnap || prevSnap.state !== "Jugando") {
            tickStartTime = now;
        }

        if (ateFood && eatenPos && canvas) {
            const dpr = window.devicePixelRatio || 1;
            const boardSize = canvas.width / dpr;
            const cell = boardSize / (camCols || nextCols);
            spawnParticles(eatenPos.x - camShift, eatenPos.y - camShift, cell);
        }

        onlineAfterSync(ateFood, eatenPos);
    }

    function notifyEngineHud(bannerText = null, bannerClass = null) {
        if (!dotNetRef) return;
        dotNetRef.invokeMethodAsync("OnSnakeClientHud", {
            state: engine.state,
            points: engine.points,
            record: engine.record,
            nuevoRecord: engine.nuevoRecord,
            difficultyKey: engine.diff.key,
            difficultyName: engine.diff.nombre,
            speed: Math.round((engine.diff.tickMs / engine.tickMs) * 100) / 100,
            obstacles: engine.obstacles.length,
            bannerText,
            bannerClass
        }).catch(() => {});
    }

    function resetEngine(difficultyKey) {
        if (difficultyKey && SNAKE_DIFFS[difficultyKey]) {
            engine.diff = SNAKE_DIFFS[difficultyKey];
        }
        engine.cols = 20;
        engine.rows = 20;
        const cx = 10;
        const cy = 10;
        engine.snake = [{ x: cx, y: cy }, { x: cx - 1, y: cy }, { x: cx - 2, y: cy }];
        engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
        engine.dir = { dx: 1, dy: 0 };
        engine.dirQueue = [];
        engine.points = 0;
        engine.tickMs = engine.diff.tickMs;
        engine.obstacles = [];
        engine.pendingBlocks = [];
        engine.moves = 0;
        engine.lastEatAt = 0;
        myGulps.length = 0;
        engine.inWallGrace = false;
        engine.state = "Inicio";
        engine.recordAtStart = engine.record;
        engine.nuevoRecord = false;
        engine.recordCelebrated = false;
        engine.stormShown = false;
        engine.winterShown = false;
        engine.autumnShown = false;
        engine.phaseFreezeUntil = 0;
        playedMs = 0;
        engineSpawnFood();
        particles = [];

        if (window.snakeAudio) {
            window.snakeAudio.setAutumnMode?.(false);
            window.snakeAudio.setWinterMode?.(false);
            window.snakeAudio.setStormMode?.(false);
            window.snakeAudio.setMusicMode?.("menu");
        }

        syncEngineSnapshot(false, null, true);
        notifyEngineHud(null, null);
    }

    function expandEngineBoard(newW, newH, oldFood) {
        if (newW <= engine.cols && newH <= engine.rows) return oldFood;
        const ox = Math.floor((newW - engine.cols) / 2);
        const oy = Math.floor((newH - engine.rows) / 2);
        engine.cols = newW;
        engine.rows = newH;
        engine.snake = engine.snake.map(p => ({ x: p.x + ox, y: p.y + oy }));
        engine.prevSnake = engine.prevSnake.map(p => ({ x: p.x + ox, y: p.y + oy }));
        engine.obstacles = engine.obstacles.map(o => ({ ...o, x: o.x + ox, y: o.y + oy }));
        engine.pendingBlocks = engine.pendingBlocks.map(o => ({ ...o, x: o.x + ox, y: o.y + oy }));
        return oldFood ? { x: oldFood.x + ox, y: oldFood.y + oy } : null;
    }

    function stepEngine(now) {
        if (engine.state !== "Jugando") return;

        if (engine.phaseFreezeUntil > now) {
            engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
            tickStartTime = now;
            syncEngineSnapshot(false, null, true);
            return;
        }
        engine.phaseFreezeUntil = 0;

        if (engine.dirQueue.length > 0) {
            engine.dir = engine.dirQueue.shift();
        }

        const nextHead = {
            x: engine.snake[0].x + engine.dir.dx,
            y: engine.snake[0].y + engine.dir.dy
        };

        const hitWall = nextHead.x < 0 || nextHead.x >= engine.cols || nextHead.y < 0 || nextHead.y >= engine.rows;
        if (hitWall) {
            if (!engine.inWallGrace) {
                engine.inWallGrace = true;
                engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
                syncEngineSnapshot(false, null, false);
                return;
            }
            engine.state = "GameOver";
            window.snakeAudio?.playGameOver?.();
            window.snakeAudio?.setMusicMode?.("paused");
            syncEngineSnapshot(false, null, true);
            notifyEngineHud(null, null);
            return;
        }

        engine.inWallGrace = false;
        if (isObstacle(nextHead)) {
            engine.state = "GameOver";
            window.snakeAudio?.playGameOver?.();
            window.snakeAudio?.setMusicMode?.("paused");
            syncEngineSnapshot(false, null, true);
            notifyEngineHud(null, null);
            return;
        }
        const ate = nextHead.x === engine.food.x && nextHead.y === engine.food.y;

        if (engineContains(nextHead, !ate)) {
            engine.state = "GameOver";
            window.snakeAudio?.playGameOver?.();
            window.snakeAudio?.setMusicMode?.("paused");
            syncEngineSnapshot(false, null, true);
            notifyEngineHud(null, null);
            return;
        }

        engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
        engine.snake.unshift(nextHead);
        if (!ate) engine.snake.pop();
        engine.moves++;
        if (engine.pendingBlocks.length && engineAdvanceBlocks(now)) {
            window.snakeAudio?.playTurn?.(); // golpe al caer
        }

        let eatenPos = null;
        let bannerText = null;
        let bannerClass = null;

        if (ate) {
            engine.points++;
            eatenPos = { x: engine.food.x, y: engine.food.y };
            engine.tickMs = tickForPoints(engine.diff, engine.points); // acelera (con tope)
            engine.lastEatAt = now;
            myGulps.push(now); // el "trago" baja por el cuerpo
            if (myGulps.length > 6) myGulps.shift();

            if (engine.points === 20) eatenPos = expandEngineBoard(26, 26, eatenPos);
            else if (engine.points === 45) eatenPos = expandEngineBoard(32, 32, eatenPos);
            else if (engine.points === 60) eatenPos = expandEngineBoard(38, 38, eatenPos);

            if (!engineSpawnFood()) {
                engine.state = "Victoria";
            }

            // Extremo: cada 5 puntos cae un bloque que mata
            if (engine.diff.key === "Extremo" && engine.points % OBSTACLE_EVERY === 0 && engine.state !== "Victoria") {
                if (engineSpawnObstacle()) {
                    window.snakeAudio?.playTurn?.();
                    if (engine.obstacles.length + engine.pendingBlocks.length === 1) {
                        bannerText = "¡Cuidado con los bloques!";
                        bannerClass = "storm-warning-text";
                    }
                }
            }

            // Avisos climáticos por puntos
            let phaseFreeze = false;
            if (engine.points >= 60 && !engine.autumnShown) {
                engine.stormShown = true;
                engine.winterShown = true;
                engine.autumnShown = true;
                phaseFreeze = true;
                bannerText = "Viento de otoño";
                bannerClass = "autumn-warning-text";
                window.snakeAudio?.setAutumnMode?.(true);
            } else if (engine.points >= 45 && !engine.winterShown) {
                engine.stormShown = true;
                engine.winterShown = true;
                phaseFreeze = true;
                bannerText = "Relájate...";
                bannerClass = "winter-warning-text";
                window.snakeAudio?.setWinterMode?.(true);
            } else if (engine.points >= 20 && !engine.stormShown) {
                engine.stormShown = true;
                phaseFreeze = true;
                bannerText = "Ten cuidado";
                bannerClass = "storm-warning-text";
                window.snakeAudio?.setStormMode?.(true);
            }

            let superoAhora = false;
            if (engine.points > engine.record) {
                engine.record = engine.points;
                engine.nuevoRecord = true;
                try { localStorage.setItem("culebrita_record", String(engine.record)); } catch {}
                if (engine.recordAtStart > 0 && !engine.recordCelebrated) {
                    engine.recordCelebrated = true;
                    superoAhora = true;
                    bannerText = (phaseFreeze && bannerText) ? `${bannerText} • ¡Felicidades!` : "¡Felicidades!";
                    bannerClass = phaseFreeze ? bannerClass : "record-warning-text";
                }
            }

            if (phaseFreeze) {
                engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
                engine.dirQueue = [];
                engine.phaseFreezeUntil = now + 1800;
            }

            if (engine.state === "Victoria") {
                window.snakeAudio?.playVictory?.();
                window.snakeAudio?.setMusicMode?.("menu");
            } else if (superoAhora) {
                window.snakeAudio?.playNewRecord?.();
            } else {
                window.snakeAudio?.playEat?.(engine.points);
            }

            syncEngineSnapshot(true, eatenPos, false);
            notifyEngineHud(bannerText, bannerClass);
        } else {
            syncEngineSnapshot(false, null, false);
        }
    }

    function enqueueEngineDirection(dirName) {
        if (!engine.enabled || engine.modalOpen) return;
        if (online.slot && !online.playing) return;
        const nextDir = DIRS[dirName];
        if (!nextDir) return;

        if (engine.state === "Inicio") {
            if (nextDir.dx === -engine.dir.dx && nextDir.dy === -engine.dir.dy) return;
            engine.dirQueue.push(nextDir);
            engine.state = "Jugando";
            window.snakeAudio?.playTurn?.();
            window.snakeAudio?.setMusicMode?.("playing");
            const now = performance.now();
            tickStartTime = now;
            stepEngine(now);
            notifyEngineHud(null, null);
            return;
        }

        if (engine.state !== "Jugando") return;
        if (performance.now() < engine.phaseFreezeUntil) return;
        const last = engine.dirQueue.length > 0 ? engine.dirQueue[engine.dirQueue.length - 1] : engine.dir;
        if ((nextDir.dx === last.dx && nextDir.dy === last.dy) || (nextDir.dx === -last.dx && nextDir.dy === -last.dy)) {
            return;
        }
        if (engine.dirQueue.length >= 3) return;
        engine.dirQueue.push(nextDir);
        window.snakeAudio?.playTurn?.();
    }

    function startEngineMatch(fromOnline = false) {
        if (!engine.enabled || engine.state !== "Inicio") return;
        if (online.slot && !fromOnline) return; // en online arranca el servidor
        engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
        engine.state = "Jugando";
        window.snakeAudio?.setMusicMode?.("playing");
        const now = performance.now();
        tickStartTime = now;
        stepEngine(now);
        notifyEngineHud(null, null);
    }

    function toggleEnginePause() {
        if (!engine.enabled || online.slot) return; // en online no hay pausa
        if (engine.state === "Jugando") {
            engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
            engine.state = "Pausado";
            window.snakeAudio?.playPause?.(true);
            window.snakeAudio?.setMusicMode?.("paused");
            syncEngineSnapshot(false, null, true);
            notifyEngineHud(null, null);
        } else if (engine.state === "Pausado") {
            engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
            engine.state = "Jugando";
            window.snakeAudio?.playPause?.(false);
            window.snakeAudio?.setMusicMode?.("playing");
            const now = performance.now();
            tickStartTime = now;
            stepEngine(now);
            notifyEngineHud(null, null);
        }
    }

    function readBrowserProfilesRaw() {
        try {
            const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed)) {
                return parsed
                    .filter(p => p && typeof p.id === "string" && p.id.length > 0 && p.id !== "_playerId")
                    .slice(0, MAX_BROWSER_PROFILES);
            }
        } catch {}
        return [];
    }

    function writeBrowserProfilesRaw(list) {
        try {
            localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_BROWSER_PROFILES)));
        } catch {}
    }

    function migrateLegacyProfileToArray() {
        let list = readBrowserProfilesRaw();
        try {
            const singleRaw = localStorage.getItem(PROFILE_STORAGE_KEY);
            if (singleRaw) {
                const single = JSON.parse(singleRaw);
                if (single && single.id === "_playerId") {
                    localStorage.removeItem(PROFILE_STORAGE_KEY);
                } else if (single && single.id && !list.some(p => p.id === single.id) && list.length < MAX_BROWSER_PROFILES) {
                    list.push({ id: single.id, nombre: single.nombre || "Jugador", fotoDataUrl: single.fotoDataUrl || null });
                    writeBrowserProfilesRaw(list);
                }
            }
        } catch {}
        return list;
    }

    let keyDownHandler = null;
    let touchStartHandler = null;
    let touchMoveHandler = null;
    let touchEndHandler = null;
    let touchOrigin = null;
    let swipeConsumed = false;

    function readThemeColors() {
        const styles = getComputedStyle(document.documentElement);
        const pick = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;

        themeColors = {
            boardBg: pick("--bg-board", "#0d1322"),
            boardVeil: pick("--board-veil", "rgba(7, 11, 20, 0.48)"),
            gridLine: pick("--grid-line", "rgba(148, 163, 184, 0.08)"),
            snakeHead: pick("--snake-head", "#34d399"),
            snakeBody: pick("--snake-body", "#10b981"),
            snakeTail: pick("--snake-tail", "#047857"),
            snakeGlow: pick("--snake-glow", "rgba(52, 211, 153, 0.35)"),
            eyeSclera: pick("--eye-sclera", "#ffffff"),
            eyePupil: pick("--eye-pupil", "#090d16"),
            appleShadow: pick("--apple-shadow", "rgba(239, 68, 68, 0.25)")
        };
    }

    function parseHex(hex) {
        const clean = hex.replace("#", "").trim();
        if (clean.length === 3) {
            return [
                parseInt(clean[0] + clean[0], 16),
                parseInt(clean[1] + clean[1], 16),
                parseInt(clean[2] + clean[2], 16)
            ];
        }
        if (clean.length >= 6) {
            return [
                parseInt(clean.slice(0, 2), 16),
                parseInt(clean.slice(2, 4), 16),
                parseInt(clean.slice(4, 6), 16)
            ];
        }
        return [16, 185, 129];
    }

    function lerpColor(hexA, hexB, t) {
        const a = parseHex(hexA);
        const b = parseHex(hexB);
        const r = Math.round(a[0] + (b[0] - a[0]) * t);
        const g = Math.round(a[1] + (b[1] - a[1]) * t);
        const bl = Math.round(a[2] + (b[2] - a[2]) * t);
        return `rgb(${r}, ${g}, ${bl})`;
    }

    // ---------------- Personalización de la culebra (skin) ----------------
    const SKIN_KEY = "culebrita_skin";
    const SKIN_PRESETS = {
        esmeralda: { nombre: "Esmeralda", head: "#34d399", body: "#10b981", tail: "#047857" },
        fuego: { nombre: "Fuego", head: "#fde047", body: "#f97316", tail: "#b91c1c" },
        oceano: { nombre: "Océano", head: "#7dd3fc", body: "#0ea5e9", tail: "#1e3a8a" },
        uva: { nombre: "Uva", head: "#e9d5ff", body: "#a855f7", tail: "#581c87" },
        oro: { nombre: "Oro", head: "#fef08a", body: "#eab308", tail: "#854d0e" },
        chicle: { nombre: "Chicle", head: "#fbcfe8", body: "#ec4899", tail: "#9d174d" },
        noche: { nombre: "Noche", head: "#cbd5e1", body: "#475569", tail: "#0f172a" },
        lima: { nombre: "Lima", head: "#d9f99d", body: "#84cc16", tail: "#3f6212" }
    };
    const SKIN_PATTERNS = ["liso", "rayas", "puntos", "arcoiris"];
    const SKIN_EYES = ["clasicos", "felices", "enojados", "kawaii"];
    const SKIN_ACCESSORIES = ["ninguno", "corona", "mono", "gorro", "lentes"];
    const DEFAULT_SKIN = { preset: "esmeralda", ...SKIN_PRESETS.esmeralda, pattern: "liso", eyes: "clasicos", accessory: "ninguno" };
    const HEX_RE = /^#[0-9a-f]{6}$/i;

    function sanitizeSkin(raw) {
        const s = { ...DEFAULT_SKIN };
        if (!raw || typeof raw !== "object") return s;
        if (raw.preset && (SKIN_PRESETS[raw.preset] || raw.preset === "custom")) s.preset = raw.preset;
        for (const k of ["head", "body", "tail"]) if (HEX_RE.test(raw[k] || "")) s[k] = raw[k];
        if (SKIN_PATTERNS.includes(raw.pattern)) s.pattern = raw.pattern;
        if (SKIN_EYES.includes(raw.eyes)) s.eyes = raw.eyes;
        if (SKIN_ACCESSORIES.includes(raw.accessory)) s.accessory = raw.accessory;
        delete s.nombre;
        return s;
    }

    function loadSkin() {
        try { return sanitizeSkin(JSON.parse(localStorage.getItem(SKIN_KEY) || "null")); } catch { return { ...DEFAULT_SKIN }; }
    }
    let skin = loadSkin();

    function applySkinCssVar() {
        // El borde y la tarjeta de tu tablero usan el color de tu culebra
        document.documentElement.style.setProperty("--my-snake-color", skin.body);
    }
    applySkinCssVar();

    const rgbaOfHex = (hex, a) => { const c = parseHex(hex); return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`; };
    function skinPalette(sk = skin) {
        return {
            snakeHead: sk.head,
            snakeBody: sk.body,
            snakeTail: sk.tail,
            snakeGlow: rgbaOfHex(sk.body, 0.38),
            pattern: sk.pattern,
            eyes: sk.eyes,
            accessory: sk.accessory
        };
    }

    // Colores de la culebra del RIVAL (la tuya usa los del tema: verde). Igual que su tarjeta y su borde.
    const RIVAL_PALETTE = {
        snakeHead: "#fca5a5",
        snakeBody: "#ef4444",
        snakeTail: "#991b1b",
        snakeGlow: "rgba(248, 113, 113, 0.38)"
    };

    function snakeColorAt(ratio, pal = themeColors) {
        if (ratio < 0.25) {
            return lerpColor(pal.snakeHead, pal.snakeBody, ratio / 0.25);
        }
        return lerpColor(pal.snakeBody, pal.snakeTail, (ratio - 0.25) / 0.75);
    }

    function resizeCanvas() {
        if (!canvas || !boardWrapper) return;
        const rect = boardWrapper.getBoundingClientRect();
        const size = Math.max(200, Math.floor(Math.min(rect.width, rect.height)));
        const dpr = window.devicePixelRatio || 1;

        canvas.style.width = "100%";
        canvas.style.height = "100%";
        canvas.width = Math.floor(size * dpr);
        canvas.height = Math.floor(size * dpr);

        ctx = canvas.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function spawnParticles(gridX, gridY, cell, targetParticles = particles) {
        const cx = (gridX + 0.5) * cell;
        const cy = (gridY + 0.5) * cell;
        const palette = ["#ef4444", "#f97316", "#facc15", "#4ade80", "#fca5a5"];

        for (let i = 0; i < 18; i++) {
            const angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.35;
            const speed = (1.3 + Math.random() * 2.4) * (cell / 24);
            targetParticles.push({
                x: cx,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                size: (2.2 + Math.random() * 2.8) * (cell / 24),
                alpha: 1,
                decay: 0.025 + Math.random() * 0.02,
                color: palette[Math.floor(Math.random() * palette.length)]
            });
        }
    }

    function drawRoundedRect(x, y, w, h, r, targetCtx = ctx) {
        const radius = Math.min(r, w / 2, h / 2);
        targetCtx.beginPath();
        if (targetCtx.roundRect) {
            targetCtx.roundRect(x, y, w, h, radius);
        } else {
            targetCtx.moveTo(x + radius, y);
            targetCtx.lineTo(x + w - radius, y);
            targetCtx.quadraticCurveTo(x + w, y, x + w, y + radius);
            targetCtx.lineTo(x + w, y + h - radius);
            targetCtx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
            targetCtx.lineTo(x + radius, y + h);
            targetCtx.quadraticCurveTo(x, y + h, x, y + h - radius);
            targetCtx.lineTo(x, y + radius);
            targetCtx.quadraticCurveTo(x, y, x + radius, y);
            targetCtx.closePath();
        }
        targetCtx.fill();
    }

    function drawGrid(boardWidth, cols, rows, targetCtx = ctx, boardHeight = boardWidth, offsetCells = 0, totalCols = cols, totalRows = rows) {
        const cellW = boardWidth / cols;
        const cellH = boardHeight / rows;

        targetCtx.clearRect(0, 0, boardWidth, boardHeight);
        targetCtx.fillStyle = themeColors.boardVeil;
        targetCtx.fillRect(0, 0, boardWidth, boardHeight);

        targetCtx.strokeStyle = themeColors.gridLine;
        targetCtx.lineWidth = 1;
        targetCtx.beginPath();

        for (let x = 1; x < totalCols; x++) {
            const px = Math.floor((x - offsetCells) * cellW) + 0.5;
            if (px <= 0 || px >= boardWidth) continue;
            targetCtx.moveTo(px, 0);
            targetCtx.lineTo(px, boardHeight);
        }

        for (let y = 1; y < totalRows; y++) {
            const py = Math.floor((y - offsetCells) * cellH) + 0.5;
            if (py <= 0 || py >= boardHeight) continue;
            targetCtx.moveTo(0, py);
            targetCtx.lineTo(boardWidth, py);
        }

        targetCtx.stroke();
    }

    // ---------------- Frutas por escenario (pixel art 9 x 9) ----------------
    // Verde: cereza / fresa · Lluvia: uvas / arándano · Invierno: naranja / pera
    // Otoño: manzana que toma el color del atardecer y brilla con destellos.
    const FRUITS = {
            "cereza": {
                    "rows": [
                            "......GG.",
                            "....TTG..",
                            "...T..T..",
                            "..T....T.",
                            ".RR...RR.",
                            "RHRR.RHRR",
                            "RRRR.RRRR",
                            "RRDR.RRDR",
                            ".RR...RR."
                    ],
                    "pal": {
                            "R": "#e11d48",
                            "H": "#fecdd3",
                            "D": "#9f1239",
                            "T": "#65a30d",
                            "G": "#22c55e"
                    }
            },
            "fresa": {
                    "rows": [
                            "...GGG...",
                            "..GGGGG..",
                            ".RRGGGRR.",
                            "RRYRRRYRR",
                            "RHRRYRRRR",
                            ".RYRRRYR.",
                            ".RRRYRRD.",
                            "..RRRRD..",
                            "...RRR..."
                    ],
                    "pal": {
                            "R": "#ef4444",
                            "H": "#fecaca",
                            "D": "#b91c1c",
                            "Y": "#fde68a",
                            "G": "#16a34a"
                    }
            },
            "uvas": {
                    "rows": [
                            "....GT...",
                            "...GGT...",
                            ".PHPPHP..",
                            "PPPPPPPP.",
                            ".PHPPHPP.",
                            "..PPPPPD.",
                            "...PHPD..",
                            "....PD...",
                            "........."
                    ],
                    "pal": {
                            "P": "#8b5cf6",
                            "H": "#ddd6fe",
                            "D": "#5b21b6",
                            "T": "#78350f",
                            "G": "#22c55e"
                    }
            },
            "arandano": {
                    "rows": [
                            ".........",
                            "..BBBBB..",
                            ".BHBBBBB.",
                            "BHBBBBBBB",
                            "BBBBKBBBB",
                            "BBBKBKBBB",
                            "BBBBBBBDB",
                            ".BBBBBDB.",
                            "..BBBBB.."
                    ],
                    "pal": {
                            "B": "#3b82f6",
                            "H": "#bfdbfe",
                            "D": "#1e3a8a",
                            "K": "#172554"
                    }
            },
            "naranja": {
                    "rows": [
                            "....GG...",
                            "...TG....",
                            "..OOOOO..",
                            ".OHOOOOO.",
                            "OHOOOOOOO",
                            "OOOOOOODO",
                            "OOOOOODDO",
                            ".OOOODDO.",
                            "..OOOOO.."
                    ],
                    "pal": {
                            "O": "#fb923c",
                            "H": "#fed7aa",
                            "D": "#c2410c",
                            "T": "#78350f",
                            "G": "#22c55e"
                    }
            },
            "pera": {
                    "rows": [
                            "....T....",
                            "....TG...",
                            "...YYY...",
                            "..YHYYY..",
                            "..YYYYY..",
                            ".YHYYYYY.",
                            "YYYYYYYDY",
                            "YYYYYYDDY",
                            ".YYYYDDY."
                    ],
                    "pal": {
                            "Y": "#a3e635",
                            "H": "#ecfccb",
                            "D": "#4d7c0f",
                            "T": "#78350f",
                            "G": "#22c55e"
                    }
            },
            "manzana": {
                    "rows": [
                            ".....GG..",
                            "....TG...",
                            ".RRRTRRR.",
                            "RHHHRRRDR",
                            "RHHRRRRDR",
                            "RRRRRRDDR",
                            "RRRRRDDDR",
                            ".RRRRDDR.",
                            "..RRRRR.."
                    ],
                    "pal": {
                            "R": "#D9AE35",
                            "H": "#fff3c4",
                            "D": "#8a6a12",
                            "T": "#78350f",
                            "G": "#22c55e"
                    }
            }
    };
    const SCENE_FRUITS = [["cereza", "fresa"], ["uvas", "arandano"], ["naranja", "pera"], ["manzana"]];
    const pickFruitKind = (scene, rand) => {
        const list = SCENE_FRUITS[Math.max(0, Math.min(3, scene))];
        return list[Math.floor(rand() * list.length) % list.length];
    };

    const fruitCache = new Map();
    function fruitSprite(kind, overridePal) {
        const def = FRUITS[kind];
        if (!def) return null;
        const pal = overridePal || def.pal;
        const key = kind + "|" + (overridePal ? overridePal.R : "");
        let cv = fruitCache.get(key);
        if (cv) return cv;
        cv = document.createElement("canvas");
        cv.width = 9;
        cv.height = 9;
        const c = cv.getContext("2d");
        def.rows.forEach((row, y) => {
            for (let x = 0; x < row.length; x++) {
                const col = pal[row[x]];
                if (!col) continue;
                c.fillStyle = col;
                c.fillRect(x, y, 1, 1);
            }
        });
        if (fruitCache.size > 40) fruitCache.delete(fruitCache.keys().next().value);
        fruitCache.set(key, cv);
        return cv;
    }

    const toHex = (rgb) => "#" + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
    const mixRgb = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

    // Destellos alrededor de la manzana del atardecer
    function drawSparkles(cx, cy, cell, now, color, targetCtx) {
        const n = 6;
        for (let k = 0; k < n; k++) {
            const a = now * 0.0013 + (k * Math.PI * 2) / n;
            const r = cell * (0.56 + 0.08 * Math.sin(now * 0.004 + k));
            const tw = 0.5 + 0.5 * Math.sin(now * 0.009 + k * 1.7); // titileo
            if (tw < 0.15) continue;
            const x = cx + Math.cos(a) * r;
            const y = cy + Math.sin(a) * r * 0.85;
            const s = Math.max(1.4, cell * 0.075) * (0.7 + tw);
            targetCtx.globalAlpha = 0.35 + tw * 0.65;
            targetCtx.fillStyle = k % 2 ? "#ffffff" : color;
            targetCtx.fillRect(x - s / 2, y - s * 1.6, s, s * 3.2); // estrella de 4 puntas
            targetCtx.fillRect(x - s * 1.6, y - s / 2, s * 3.2, s);
        }
        targetCtx.globalAlpha = 1;
    }

    function drawApple(food, cell, now, targetCtx = ctx, points = 0) {
        if (!food) return;
        if (food.kind && FRUITS[food.kind]) {
            const breathe = 1 + Math.sin(now * 0.0045) * 0.075;
            const size = cell * 0.84 * breathe;
            const cx = (food.x + 0.5) * cell, cy = (food.y + 0.5) * cell;
            let pal = null, glow = null;
            if (food.kind === "manzana") {
                const sun = otonoColor(Math.max(points, OTONO_INICIO));
                pal = { ...FRUITS.manzana.pal, R: toHex(sun), H: toHex(mixRgb(sun, [255, 255, 255], 0.62)), D: toHex(mixRgb(sun, [0, 0, 0], 0.42)) };
                glow = toHex(mixRgb(sun, [255, 255, 255], 0.35));
            }
            targetCtx.save();
            targetCtx.fillStyle = themeColors.appleShadow;
            targetCtx.beginPath();
            targetCtx.ellipse(cx, (food.y + 0.86) * cell, cell * 0.28 * breathe, cell * 0.1, 0, 0, Math.PI * 2);
            targetCtx.fill();
            if (glow) {
                // halo suave del color del atardecer
                targetCtx.globalAlpha = 0.28 + 0.12 * Math.sin(now * 0.005);
                targetCtx.fillStyle = glow;
                targetCtx.beginPath();
                targetCtx.arc(cx, cy, cell * 0.55, 0, Math.PI * 2);
                targetCtx.fill();
                targetCtx.globalAlpha = 1;
            }
            targetCtx.imageSmoothingEnabled = false;
            targetCtx.drawImage(fruitSprite(food.kind, pal), cx - size / 2, cy - size / 2, size, size);
            if (glow) drawSparkles(cx, cy, cell, now, glow, targetCtx);
            targetCtx.restore();
            return;
        }

        const breathe = 1 + Math.sin(now * 0.0045) * 0.075;
        const spriteSize = cell * 0.84 * breathe;
        const pixel = spriteSize / APPLE_SPRITE.length;
        const originX = (food.x + 0.5) * cell - spriteSize / 2;
        const originY = (food.y + 0.5) * cell - spriteSize / 2;

        // Sombra suave debajo de la manzana
        targetCtx.save();
        targetCtx.fillStyle = themeColors.appleShadow;
        targetCtx.beginPath();
        targetCtx.ellipse(
            (food.x + 0.5) * cell,
            (food.y + 0.86) * cell,
            cell * 0.28 * breathe,
            cell * 0.1,
            0,
            0,
            Math.PI * 2
        );
        targetCtx.fill();

        const palette = {
            R: "#ef4444",
            H: "#fecaca",
            D: "#b91c1c",
            T: "#92400e",
            G: "#22c55e"
        };

        for (let row = 0; row < APPLE_SPRITE.length; row++) {
            const line = APPLE_SPRITE[row];
            for (let col = 0; col < line.length; col++) {
                const ch = line[col];
                if (ch === ".") continue;
                targetCtx.fillStyle = palette[ch];
                targetCtx.fillRect(
                    originX + col * pixel,
                    originY + row * pixel,
                    Math.ceil(pixel),
                    Math.ceil(pixel)
                );
            }
        }
        targetCtx.restore();
    }

    // ---------------- Bloques (Extremo) ----------------
    // Aviso: recuadro rojo de 3x3 que parpadea (más rápido cuanto más cerca está) y, al final,
    // el bloque cae desde arriba sobre la casilla central con su sombra creciendo.
    function drawBlockWarnings(list, cell, t, now, cols, rows, targetCtx = ctx) {
        if (!list || !list.length) return;
        for (const pb of list) {
            const x0 = Math.max(0, pb.x - 1), y0 = Math.max(0, pb.y - 1);
            const x1 = Math.min(cols - 1, pb.x + 1), y1 = Math.min(rows - 1, pb.y + 1);
            const left = Math.max(0, pb.ticksLeft - t);           // pasos que faltan (continuo)
            const speed = left < pb.fallTicks * 2 ? 0.03 : 0.014; // parpadea más rápido al final
            const pulse = 0.5 + 0.5 * Math.sin(now * speed);
            const X = x0 * cell, Y = y0 * cell, Wd = (x1 - x0 + 1) * cell, Hd = (y1 - y0 + 1) * cell;
            targetCtx.save();
            targetCtx.fillStyle = `rgba(239, 68, 68, ${0.14 + pulse * 0.16})`;
            targetCtx.fillRect(X, Y, Wd, Hd);
            // borde discontinuo pixel
            targetCtx.strokeStyle = `rgba(254, 202, 202, ${0.55 + pulse * 0.45})`;
            targetCtx.lineWidth = Math.max(1.5, cell * 0.08);
            targetCtx.setLineDash([Math.max(3, cell * 0.28), Math.max(2, cell * 0.18)]);
            targetCtx.lineDashOffset = -now * 0.02;
            targetCtx.strokeRect(X + 1, Y + 1, Wd - 2, Hd - 2);
            targetCtx.setLineDash([]);
            // casilla central marcada con una X
            const cx = (pb.x + 0.5) * cell, cy = (pb.y + 0.5) * cell, r = cell * 0.26;
            targetCtx.strokeStyle = `rgba(239, 68, 68, ${0.7 + pulse * 0.3})`;
            targetCtx.lineWidth = Math.max(1.5, cell * 0.1);
            targetCtx.beginPath();
            targetCtx.moveTo(cx - r, cy - r); targetCtx.lineTo(cx + r, cy + r);
            targetCtx.moveTo(cx + r, cy - r); targetCtx.lineTo(cx - r, cy + r);
            targetCtx.stroke();
            // caída: últimos pasos del aviso
            if (left <= pb.fallTicks) {
                const p = Math.min(1, Math.max(0, 1 - left / pb.fallTicks)); // 0 arriba → 1 en el suelo
                const ease = p * p;                                          // acelera como si cayera
                const lift = (1 - ease) * cell * 5;
                targetCtx.fillStyle = `rgba(0, 0, 0, ${0.15 + p * 0.35})`;
                targetCtx.beginPath();
                targetCtx.ellipse(cx, cy + cell * 0.3, cell * (0.18 + p * 0.3), cell * (0.06 + p * 0.1), 0, 0, Math.PI * 2);
                targetCtx.fill();
                targetCtx.restore();
                drawStoneBlock(pb.x * cell, pb.y * cell - lift, cell, targetCtx, 0.55 + p * 0.45);
                continue;
            }
            targetCtx.restore();
        }
    }

    function drawObstacles(list, cell, now, targetCtx = ctx) {
        if (!list || !list.length) return;
        for (const o of list) {
            const age = o.born ? now - o.born : 9999;
            const x = o.x * cell, y = o.y * cell;
            if (age < 320) {
                // impacto: polvo que sale hacia los lados
                const k = age / 320;
                targetCtx.save();
                targetCtx.globalAlpha = 1 - k;
                targetCtx.fillStyle = "#d6d3d1";
                const r = cell * (0.4 + k * 0.7);
                for (let n = 0; n < 6; n++) {
                    const a = Math.PI + (n / 5) * Math.PI;
                    const sz = Math.max(1.5, cell * 0.12 * (1 - k));
                    targetCtx.fillRect(x + cell / 2 + Math.cos(a) * r - sz / 2, y + cell * 0.85 + Math.sin(a) * r * 0.35 - sz / 2, sz, sz);
                }
                targetCtx.restore();
            }
            const squash = age < 160 ? Math.sin((age / 160) * Math.PI) * 0.16 : 0; // se aplasta al caer
            drawStoneBlock(x - cell * squash / 2, y + cell * squash, cell, targetCtx, 1, 1 + squash, 1 - squash);
        }
    }

    function drawStoneBlock(x0, y0, cell, targetCtx, alpha = 1, sx = 1, sy = 1) {
        {
            const x = x0, y = y0;
            const pad = cell * 0.06, s = cell - pad * 2;
            targetCtx.save();
            targetCtx.globalAlpha = alpha;
            if (sx !== 1 || sy !== 1) {
                targetCtx.translate(x, y);
                targetCtx.scale(sx, sy);
                targetCtx.translate(-x, -y);
            }
            // piedra con bisel pixel
            targetCtx.fillStyle = "#1e1b2e";
            targetCtx.fillRect(x + pad, y + pad, s, s);
            targetCtx.fillStyle = "#57534e";
            targetCtx.fillRect(x + pad * 2, y + pad * 2, s - pad * 2, s - pad * 2);
            targetCtx.fillStyle = "#78716c";
            targetCtx.fillRect(x + pad * 2, y + pad * 2, s - pad * 2, s * 0.18);
            targetCtx.fillRect(x + pad * 2, y + pad * 2, s * 0.18, s - pad * 2);
            targetCtx.fillStyle = "#292524";
            targetCtx.fillRect(x + pad * 2, y + s - s * 0.12, s - pad * 2, s * 0.12);
            // grietas
            targetCtx.fillStyle = "#292524";
            const u = s / 8;
            targetCtx.fillRect(x + pad + 3 * u, y + pad + 2 * u, u, u * 2);
            targetCtx.fillRect(x + pad + 4 * u, y + pad + 4 * u, u * 2, u);
            targetCtx.fillRect(x + pad + 2 * u, y + pad + 5 * u, u, u);
            // pinchos rojos en las esquinas: avisan de que mata
            targetCtx.fillStyle = "#ef4444";
            const k = Math.max(1, u * 0.9);
            targetCtx.fillRect(x + pad, y + pad, k, k);
            targetCtx.fillRect(x + pad + s - k, y + pad, k, k);
            targetCtx.fillRect(x + pad, y + pad + s - k, k, k);
            targetCtx.fillRect(x + pad + s - k, y + pad + s - k, k, k);
            targetCtx.restore();
        }
    }

    // ---------------- Colores con identidad de segmento (patrones de la skin) ----------------
    const rgbOf = (str) => {
        if (str.startsWith("#")) return parseHex(str);
        const m = str.match(/\d+(\.\d+)?/g);
        return m ? [Number(m[0]), Number(m[1]), Number(m[2])] : [16, 185, 129];
    };
    const rgbStr = (c) => `rgb(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0})`;

    function segmentColor(ratio, id, pal, now) {
        const base = snakeColorAt(ratio, pal);
        switch (pal.pattern) {
            case "rayas":
                return id % 2 === 0 ? rgbStr(mixRgb(rgbOf(base), [0, 0, 0], 0.28)) : base;
            case "arcoiris": {
                const hue = ((id * 26 + now * 0.06) % 360 + 360) % 360;
                return `hsl(${hue}, 82%, ${58 - ratio * 14}%)`;
            }
            default:
                return base;
        }
    }

    function drawSnake(snapshot, cell, t, targetCtx = ctx, pal = themeColors, now = performance.now()) {
        const curr = snapshot.snake;
        const prev = snapshot.prevSnake;
        if (!curr || curr.length === 0) return;

        // Construimos la polilínea eje-alineada de cabeza a cola para que los giros no tengan huecos
        const points = [];
        const hasPrev = prev && prev.length > 0;

        if (curr.length === 1 || !hasPrev) {
            for (let i = 0; i < curr.length; i++) {
                points.push({ x: curr[i].x, y: curr[i].y });
            }
        } else {
            const headFrom = prev[0];
            const headTo = curr[0];
            points.push({
                x: headFrom.x + (headTo.x - headFrom.x) * t,
                y: headFrom.y + (headTo.y - headFrom.y) * t
            });

            const grew = curr.length > prev.length;
            const lastIdx = curr.length - 1;

            for (let i = 1; i < lastIdx; i++) {
                points.push({ x: curr[i].x, y: curr[i].y });
            }

            if (grew) {
                points.push({ x: curr[lastIdx].x, y: curr[lastIdx].y });
            } else {
                const prevTail = prev[prev.length - 1];
                const currTail = curr[lastIdx];
                points.push({
                    x: prevTail.x + (currTail.x - prevTail.x) * t,
                    y: prevTail.y + (currTail.y - prevTail.y) * t
                });
            }
        }

        const segSize = cell * 0.80;
        const halfSeg = segSize / 2;
        const radius = segSize * 0.24;

        const moves = snapshot.moves || 0;
        // Dibujar tramos continuos de cola hacia cabeza
        for (let i = points.length - 2; i >= 0; i--) {
            const a = points[i];
            const b = points[i + 1];
            const ratio = points.length <= 2 ? 0.15 : i / (points.length - 2);
            const segId = moves - (i + 1); // fijo para cada trozo de cuerpo aunque avance

            const ax = (a.x + 0.5) * cell;
            const ay = (a.y + 0.5) * cell;
            const bx = (b.x + 0.5) * cell;
            const by = (b.y + 0.5) * cell;

            const minX = Math.min(ax, bx) - halfSeg;
            const minY = Math.min(ay, by) - halfSeg;
            const width = Math.abs(ax - bx) + segSize;
            const height = Math.abs(ay - by) + segSize;

            targetCtx.fillStyle = segmentColor(ratio, segId, pal, now);
            drawRoundedRect(minX, minY, width, height, radius, targetCtx);
            if (pal.pattern === "puntos" && segId % 3 === 0 && i > 0) {
                targetCtx.fillStyle = "rgba(255, 255, 255, 0.55)";
                targetCtx.beginPath();
                targetCtx.arc(bx, by, segSize * 0.17, 0, Math.PI * 2);
                targetCtx.fill();
            }
        }

        // El "trago": un bulto que baja de la cabeza a la cola después de comer
        const gulpTick = Math.max(40, snapshot.tickMs || 120);
        for (const at of snapshot.gulps || []) {
            const pos = (now - at) / gulpTick;
            if (pos < 0.4 || pos > points.length - 1) continue;
            const k = Math.floor(pos), f = pos - k;
            const a = points[k], b = points[Math.min(points.length - 1, k + 1)];
            const gx = (a.x + (b.x - a.x) * f + 0.5) * cell;
            const gy = (a.y + (b.y - a.y) * f + 0.5) * cell;
            const ratio = points.length <= 1 ? 0 : pos / (points.length - 1);
            targetCtx.fillStyle = segmentColor(ratio, moves - k, pal, now);
            targetCtx.beginPath();
            targetCtx.arc(gx, gy, segSize * 0.62 * (1 - ratio * 0.25), 0, Math.PI * 2);
            targetCtx.fill();
        }

        // Cabeza ligeramente más brillante con brillo sutil y ojitos
        const head = points[0];
        const hx = (head.x + 0.5) * cell;
        const hy = (head.y + 0.5) * cell;
        // Bocado: la cabeza se hincha un instante al comer
        const sinceEat = snapshot.lastEatAt ? now - snapshot.lastEatAt : 9999;
        const chomp = sinceEat < 160 ? Math.sin((sinceEat / 160) * Math.PI) * 0.18 : 0;
        const headSize = segSize * 1.04 * (1 + chomp);
        const halfHead = headSize / 2;

        targetCtx.save();
        targetCtx.shadowColor = pal.snakeGlow;
        targetCtx.shadowBlur = cell * 0.45;
        targetCtx.fillStyle = pal.snakeHead;
        drawRoundedRect(hx - halfHead, hy - halfHead, headSize, headSize, radius * 1.15, targetCtx);
        targetCtx.restore();

        const dir = snapshot.dir || { dx: 1, dy: 0 };

        // Boca: se abre al acercarse a la fruta (si la tiene justo delante)
        const food = snapshot.food;
        if (food) {
            const ahead = dir.dx !== 0
                ? (Math.abs(food.y - head.y) < 0.5 ? (food.x - head.x) * dir.dx : -1)
                : (Math.abs(food.x - head.x) < 0.5 ? (food.y - head.y) * dir.dy : -1);
            const open = ahead > 0 && ahead <= 2.8 ? Math.min(1, (2.8 - ahead) / 1.6) : 0;
            if (open > 0.02) drawMouth(hx, hy, headSize, dir, open, targetCtx);
        }

        drawEyes(hx, hy, headSize, dir, targetCtx, pal.eyes || "clasicos", chomp > 0.05);
        drawAccessory(hx, hy, headSize, dir, pal.accessory || "ninguno", targetCtx);
    }

    function drawMouth(hx, hy, headSize, dir, open, targetCtx) {
        const dx = dir.dx || 0, dy = dir.dy || 0;
        const px = -dy, py = dx;
        const tipX = hx + dx * headSize * 0.54, tipY = hy + dy * headSize * 0.54;
        const back = headSize * (0.2 + open * 0.24);
        const half = headSize * 0.42 * open;
        targetCtx.save();
        targetCtx.fillStyle = "#3b0d1a";
        targetCtx.beginPath();
        targetCtx.moveTo(tipX + px * half, tipY + py * half);
        targetCtx.lineTo(tipX - dx * back, tipY - dy * back);
        targetCtx.lineTo(tipX - px * half, tipY - py * half);
        targetCtx.closePath();
        targetCtx.fill();
        // lengüita
        if (open > 0.5) {
            targetCtx.strokeStyle = "#f43f5e";
            targetCtx.lineWidth = Math.max(1, headSize * 0.06);
            targetCtx.beginPath();
            targetCtx.moveTo(tipX - dx * back * 0.6, tipY - dy * back * 0.6);
            targetCtx.lineTo(tipX + dx * headSize * 0.12 * open, tipY + dy * headSize * 0.12 * open);
            targetCtx.stroke();
        }
        targetCtx.restore();
    }

    // Accesorios (skin): se dibujan sobre la cabeza
    function drawAccessory(hx, hy, size, dir, kind, c) {
        if (!kind || kind === "ninguno") return;
        const u = size / 10;
        c.save();
        switch (kind) {
            case "corona": {
                const y0 = hy - size * 0.5 - u * 3.2, x0 = hx - u * 3.5;
                c.fillStyle = "#facc15";
                c.fillRect(x0, y0 + u * 2, u * 7, u * 2.2);
                c.fillRect(x0, y0, u * 1.4, u * 2.2);
                c.fillRect(x0 + u * 2.8, y0 - u * 0.8, u * 1.4, u * 3);
                c.fillRect(x0 + u * 5.6, y0, u * 1.4, u * 2.2);
                c.fillStyle = "#ef4444";
                c.fillRect(x0 + u * 3.1, y0 + u * 2.4, u * 0.9, u * 0.9);
                c.fillStyle = "#a16207";
                c.fillRect(x0, y0 + u * 3.6, u * 7, u * 0.6);
                break;
            }
            case "mono": {
                const x0 = hx - size * 0.34, y0 = hy - size * 0.52;
                c.fillStyle = "#ec4899";
                c.beginPath();
                c.moveTo(x0, y0); c.lineTo(x0 - u * 2.6, y0 - u * 1.8); c.lineTo(x0 - u * 2.6, y0 + u * 1.8); c.closePath();
                c.moveTo(x0, y0); c.lineTo(x0 + u * 2.6, y0 - u * 1.8); c.lineTo(x0 + u * 2.6, y0 + u * 1.8); c.closePath();
                c.fill();
                c.fillStyle = "#fbcfe8";
                c.fillRect(x0 - u * 0.7, y0 - u * 0.7, u * 1.4, u * 1.4);
                break;
            }
            case "gorro": {
                const y0 = hy - size * 0.36;
                c.fillStyle = "#dc2626";
                c.beginPath();
                c.arc(hx, y0, size * 0.36, Math.PI, 0);
                c.fill();
                c.fillStyle = "#f8fafc";
                c.fillRect(hx - size * 0.4, y0 - u * 0.2, size * 0.8, u * 1.4);
                c.beginPath();
                c.arc(hx, y0 - size * 0.38, u * 1.3, 0, Math.PI * 2);
                c.fill();
                break;
            }
            case "lentes": {
                const dx = dir.dx || 0, dy = dir.dy || 0;
                const px = -dy, py = dx;
                const fx = hx + dx * size * 0.17, fy = hy + dy * size * 0.17;
                const side = size * 0.21, r = size * 0.17;
                c.fillStyle = "#0b1120";
                for (const sgn of [1, -1]) {
                    c.beginPath();
                    c.arc(fx + px * side * sgn, fy + py * side * sgn, r, 0, Math.PI * 2);
                    c.fill();
                }
                c.strokeStyle = "#0b1120";
                c.lineWidth = Math.max(1, u * 0.8);
                c.beginPath();
                c.moveTo(fx + px * side, fy + py * side);
                c.lineTo(fx - px * side, fy - py * side);
                c.stroke();
                c.fillStyle = "rgba(255, 255, 255, 0.7)";
                for (const sgn of [1, -1]) c.fillRect(fx + px * side * sgn - r * 0.45, fy + py * side * sgn - r * 0.5, r * 0.4, r * 0.3);
                break;
            }
        }
        c.restore();
    }

    function drawEyes(hx, hy, headSize, dir, targetCtx = ctx, style = "clasicos", blink = false) {
        const dx = dir.dx || 0;
        const dy = dir.dy || 0;

        // Desplazamiento hacia adelante y separación lateral
        const forward = headSize * 0.17;
        const side = headSize * 0.21;
        const perpX = -dy;
        const perpY = dx;

        const eyeRadius = Math.max(2.2, headSize * 0.145);
        const pupilRadius = Math.max(1.2, eyeRadius * 0.54);
        const pupilShift = eyeRadius * 0.34;

        const leftEyeX = hx + dx * forward + perpX * side;
        const leftEyeY = hy + dy * forward + perpY * side;
        const rightEyeX = hx + dx * forward - perpX * side;
        const rightEyeY = hy + dy * forward - perpY * side;

        // Felices (^ ^) o al tragar: ojitos cerrados en arco
        if (style === "felices" || blink) {
            targetCtx.strokeStyle = themeColors.eyePupil;
            targetCtx.lineWidth = Math.max(1.2, eyeRadius * 0.55);
            targetCtx.lineCap = "round";
            const ang = Math.atan2(dy, dx);
            for (const [ex, ey] of [[leftEyeX, leftEyeY], [rightEyeX, rightEyeY]]) {
                targetCtx.beginPath();
                targetCtx.arc(ex - dx * eyeRadius * 0.3, ey - dy * eyeRadius * 0.3, eyeRadius * 0.8, ang - Math.PI / 2.2, ang + Math.PI / 2.2);
                targetCtx.stroke();
            }
            return;
        }

        const big = style === "kawaii" ? 1.3 : 1;
        targetCtx.fillStyle = themeColors.eyeSclera;
        targetCtx.beginPath();
        targetCtx.arc(leftEyeX, leftEyeY, eyeRadius * big, 0, Math.PI * 2);
        targetCtx.arc(rightEyeX, rightEyeY, eyeRadius * big, 0, Math.PI * 2);
        targetCtx.fill();

        targetCtx.fillStyle = themeColors.eyePupil;
        targetCtx.beginPath();
        targetCtx.arc(leftEyeX + dx * pupilShift, leftEyeY + dy * pupilShift, pupilRadius * big * (style === "kawaii" ? 1.25 : 1), 0, Math.PI * 2);
        targetCtx.arc(rightEyeX + dx * pupilShift, rightEyeY + dy * pupilShift, pupilRadius * big * (style === "kawaii" ? 1.25 : 1), 0, Math.PI * 2);
        targetCtx.fill();

        if (style === "kawaii") {
            targetCtx.fillStyle = "#ffffff";
            targetCtx.beginPath();
            targetCtx.arc(leftEyeX + dx * pupilShift - pupilRadius * 0.4, leftEyeY + dy * pupilShift - pupilRadius * 0.5, pupilRadius * 0.45, 0, Math.PI * 2);
            targetCtx.arc(rightEyeX + dx * pupilShift - pupilRadius * 0.4, rightEyeY + dy * pupilShift - pupilRadius * 0.5, pupilRadius * 0.45, 0, Math.PI * 2);
            targetCtx.fill();
        } else if (style === "enojados") {
            // cejas inclinadas hacia el centro
            targetCtx.strokeStyle = themeColors.eyePupil;
            targetCtx.lineWidth = Math.max(1.2, eyeRadius * 0.5);
            targetCtx.lineCap = "round";
            for (const [ex, ey, sgn] of [[leftEyeX, leftEyeY, 1], [rightEyeX, rightEyeY, -1]]) {
                const bx = ex - dx * eyeRadius * 1.1, by = ey - dy * eyeRadius * 1.1;
                targetCtx.beginPath();
                targetCtx.moveTo(bx + perpX * sgn * eyeRadius, by + perpY * sgn * eyeRadius);
                targetCtx.lineTo(bx - perpX * sgn * eyeRadius + dx * eyeRadius * 0.7, by - perpY * sgn * eyeRadius + dy * eyeRadius * 0.7);
                targetCtx.stroke();
            }
        }
    }

    function updateAndDrawParticles(targetCtx = ctx, targetParticles = particles) {
        for (let i = targetParticles.length - 1; i >= 0; i--) {
            const p = targetParticles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.94;
            p.vy *= 0.94;
            p.alpha -= p.decay;

            if (p.alpha <= 0) {
                targetParticles.splice(i, 1);
                continue;
            }

            targetCtx.save();
            targetCtx.globalAlpha = p.alpha;
            targetCtx.fillStyle = p.color;
            drawRoundedRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, 1.5, targetCtx);
            targetCtx.restore();
        }
    }

    // =====================================================================
    //  CLIMA POR ESCENARIO — partículas en el canvas, a 60 fps reales.
    //  (Antes lo animaban los SVG de fondo, que el navegador re-dibuja enteros cada fotograma:
    //   ahora los fondos son estáticos y el movimiento va aquí.)
    //  0 Bosque Verde: motas de luz + rayos de sol · 1 Bosque Lluvia: lluvia + relámpagos
    //  2 Bosque Invierno: nieve + aurora          · 3 Bosque Otoño: hojas cayendo + rayos cálidos
    // =====================================================================
    const sceneOf = (points) => (points >= 60 ? 3 : points >= 45 ? 2 : points >= 20 ? 1 : 0);

    // Atardecer del Bosque Otoño en 8 colores: empieza a los 60 puntos y dura 40 (hasta el 100),
    // dividido en 8 tramos de 5 puntos (uno por color). Pasado el 100 el ciclo vuelve a empezar.
    const OTONO_INICIO = 60;
    const OTONO_TRAMO = 5;
    const OTONO_COLORES = ["#D9AE35", "#36C5D9", "#8B55B5", "#E98A32", "#54A85B", "#F2D447", "#4169D8", "#E98ACB"]
        .map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    const otonoColor = (points) =>
        OTONO_COLORES[Math.floor(Math.max(0, points - OTONO_INICIO) / OTONO_TRAMO) % OTONO_COLORES.length];

    // Clima compartido (wwwroot/js/escenarios.js)
    const { makeWeather, drawWeather: drawWeatherShared } = window.escenarios;
    const drawWeather = (c, width, height, w, scene, now, points = 0) =>
        drawWeatherShared(c, width, height, w, scene, now, scene === 3 ? otonoColor(points) : null);

    const weatherMe = makeWeather(1);
    const weatherRival = makeWeather(1);
    const weatherArena = makeWeather(1.6);
    let arenaFxCanvas = null;
    let arenaFxCtx = null;

    function sizeArenaFx() {
        if (!arenaFxCanvas) return;
        const w = Math.max(1, Math.floor(window.innerWidth / 2));   // media resolución: es solo ambiente
        const h = Math.max(1, Math.floor(window.innerHeight / 2));
        if (arenaFxCanvas.width !== w || arenaFxCanvas.height !== h) {
            arenaFxCanvas.width = w;
            arenaFxCanvas.height = h;
        }
        arenaFxCtx = arenaFxCanvas.getContext("2d");
    }

    function renderFrame(now) {
        if (engine.enabled && engine.state === "Jugando" && lastClockFrame) {
            playedMs += Math.min(250, now - lastClockFrame);
        }
        lastClockFrame = now;

        if (engine.enabled && engine.state === "Jugando") {
            if (engine.phaseFreezeUntil > now) {
                tickStartTime = now;
            } else {
                const stepDelay = engine.inWallGrace ? Math.max(engine.tickMs, 115) : engine.tickMs;
                if (now - tickStartTime > stepDelay * 4) {
                    tickStartTime = now - stepDelay;
                }
                if (now - tickStartTime >= stepDelay) {
                    tickStartTime += stepDelay;
                    stepEngine(now);
                }
            }
        }

        if (ctx && canvas && currentSnapshot) {
            const dpr = window.devicePixelRatio || 1;
            const boardSize = canvas.width / dpr;
            const cols = currentSnapshot.cols || 20;
            const rows = currentSnapshot.rows || 20;

            let visCols = cols;
            let visShift = 0;
            if (camTargetCols > 0) {
                const elapsed = now - camZoomStart;
                if (elapsed < CAM_ZOOM_MS && camFromCols !== camTargetCols) {
                    const raw = Math.min(1, Math.max(0, elapsed / CAM_ZOOM_MS));
                    const ease = 1 - Math.pow(1 - raw, 3);
                    camCols = camFromCols + (camTargetCols - camFromCols) * ease;
                    camShift = camFromShift * (1 - ease);
                } else {
                    camCols = camTargetCols;
                    camShift = 0;
                }
                visCols = camCols;
                visShift = camShift;
            }

            const cell = boardSize / visCols;

            let t = 1;
            if (currentSnapshot.state === "Jugando") {
                const duration = Math.max(16, currentSnapshot.tickMs || 120);
                t = Math.min(1, Math.max(0, (now - tickStartTime) / duration));
            }

            drawGrid(boardSize, visCols, visCols, ctx, boardSize, visShift, cols, rows);

            ctx.save();
            if (visShift !== 0) {
                ctx.translate(-visShift * cell, -visShift * cell);
            }
            drawBlockWarnings(currentSnapshot.pendingBlocks, cell, t, now, cols, rows);
            drawObstacles(currentSnapshot.obstacles, cell, now);
            if (currentSnapshot.state !== "Victoria") {
                drawApple(currentSnapshot.food, cell, now, ctx, currentSnapshot.points || 0);
            }
            drawSnake(currentSnapshot, cell, t, ctx, skinPalette(), now);
            ctx.restore();
            updateAndDrawParticles();
            const myPoints = engine.enabled ? engine.points : 0;
            drawWeather(ctx, boardSize, boardSize, weatherMe, sceneOf(myPoints), now, myPoints);
        }

        if (online.rival.canvas) drawRival(now);

        if (arenaFxCtx && arenaIsFs()) {
            const w = arenaFxCanvas.width, h = arenaFxCanvas.height;
            arenaFxCtx.clearRect(0, 0, w, h);
            drawWeather(arenaFxCtx, w, h, weatherArena, sceneOf(engine.points), now, engine.points);
        }

        rafId = requestAnimationFrame(renderFrame);
    }

    function bindInputListeners() {
        keyDownHandler = (e) => {
            if (e.key === "Escape") {
                dotNetRef?.invokeMethodAsync("OnEscapePressed");
                return;
            }

            const tag = e.target?.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

            let dir = null;
            switch (e.key) {
                case "ArrowUp":
                case "w":
                case "W":
                    dir = "up";
                    break;
                case "ArrowDown":
                case "s":
                case "S":
                    dir = "down";
                    break;
                case "ArrowLeft":
                case "a":
                case "A":
                    dir = "left";
                    break;
                case "ArrowRight":
                case "d":
                case "D":
                    dir = "right";
                    break;
                case " ":
                case "Spacebar":
                    e.preventDefault();
                    if (document.activeElement?.tagName === "BUTTON") {
                        document.activeElement.blur();
                    }
                    if (engine.enabled) {
                        if (engine.modalOpen || online.slot) return;
                        if (engine.state === "Inicio") startEngineMatch();
                        else if (engine.state === "Jugando" || engine.state === "Pausado") toggleEnginePause();
                        else if (engine.state === "GameOver" || engine.state === "Victoria") resetEngine();
                    } else {
                        dotNetRef?.invokeMethodAsync("OnSpacePressed");
                    }
                    return;
            }

            if (dir) {
                e.preventDefault();
                if (engine.enabled) {
                    enqueueEngineDirection(dir);
                } else {
                    dotNetRef?.invokeMethodAsync("OnDirectionInput", dir);
                }
            } else if ((engine.enabled ? engine.state : currentSnapshot?.state) === "Inicio" && !e.metaKey && !e.ctrlKey && !e.altKey) {
                // Cualquier otra tecla inicia la partida desde la pantalla inicial
                if (e.key.length === 1 || e.key === "Enter") {
                    if (engine.enabled) {
                        if (!engine.modalOpen) startEngineMatch();
                    } else {
                        dotNetRef?.invokeMethodAsync("OnAnyStartKey");
                    }
                }
            }
        };

        touchStartHandler = (e) => {
            if (e.touches.length !== 1) return;
            touchOrigin = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY
            };
            swipeConsumed = false;
        };

        touchMoveHandler = (e) => {
            if (!touchOrigin || swipeConsumed || e.touches.length !== 1) return;
            e.preventDefault();

            const dx = e.touches[0].clientX - touchOrigin.x;
            const dy = e.touches[0].clientY - touchOrigin.y;
            const threshold = 22;

            if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;

            swipeConsumed = true;
            const dir = Math.abs(dx) > Math.abs(dy)
                ? (dx > 0 ? "right" : "left")
                : (dy > 0 ? "down" : "up");

            if (engine.enabled) {
                enqueueEngineDirection(dir);
            } else {
                dotNetRef?.invokeMethodAsync("OnDirectionInput", dir);
            }
        };

        touchEndHandler = () => {
            touchOrigin = null;
            swipeConsumed = false;
        };

        window.addEventListener("keydown", keyDownHandler);
        if (boardWrapper) {
            boardWrapper.addEventListener("touchstart", touchStartHandler, { passive: true });
            boardWrapper.addEventListener("touchmove", touchMoveHandler, { passive: false });
            boardWrapper.addEventListener("touchend", touchEndHandler, { passive: true });
        }
    }

    // =====================================================================
    //  CULEBRITA ONLINE 1 vs 1
    //  Cada uno mueve SU culebra en local (sin lag). El servidor arranca a los dos a la vez con la
    //  misma semilla de manzanas, reenvía cada tablero al rival y decide quién pierde (el primero
    //  que muere). El tablero del rival se dibuja en un segundo canvas con la misma interpolación.
    // =====================================================================
    const ONLINE_SESSION_KEY = "culebrita_online_sesion";

    function seededRandom(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let r = Math.imul(a ^ (a >>> 15), 1 | a);
            r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
            return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
        };
    }

    const online = {
        connection: null,
        slot: null,
        code: null,
        token: null,
        playing: false,       // partida en curso (mi culebra se mueve)
        starting: false,      // cuenta atrás
        partida: 0,
        startedAt: 0,
        startTimer: null,
        clockTimer: null,
        hiddenTimer: null,
        lastPoints: -1,
        rival: {
            canvas: null,
            ctx: null,
            wrapper: null,
            observer: null,
            snap: null,
            receivedAt: 0,
            particles: [],
            gulps: [],
            lastEatAt: 0,
            cam: { cols: 20, fromCols: 20, targetCols: 20, shift: 0, fromShift: 0, zoomStart: 0 }
        }
    };

    function onlineNotify(type, data = null) {
        if (!dotNetRef) return;
        dotNetRef.invokeMethodAsync("OnSnakeOnline", type, data == null ? null : String(data)).catch(() => {});
    }

    function onlineSend(method, ...args) {
        const c = online.connection;
        if (!c || c.state !== "Connected") return;
        c.send(method, ...args).catch(() => {});
    }

    function onlineSaveSession() {
        try { sessionStorage.setItem(ONLINE_SESSION_KEY, JSON.stringify({ code: online.code, token: online.token })); } catch { }
    }

    function onlineLoadSession() {
        try {
            const d = JSON.parse(sessionStorage.getItem(ONLINE_SESSION_KEY) || "null");
            return d && d.code && d.token ? d : null;
        } catch { return null; }
    }

    function onlineClearSession() {
        try { sessionStorage.removeItem(ONLINE_SESSION_KEY); } catch { }
    }

    function onlineStopTimers() {
        clearTimeout(online.startTimer);
        clearInterval(online.clockTimer);
        clearTimeout(online.hiddenTimer);
        online.startTimer = online.clockTimer = online.hiddenTimer = null;
    }

    function onlineResetFields() {
        onlineStopTimers();
        online.slot = online.code = online.token = null;
        online.playing = online.starting = false;
        online.partida = 0;
        online.lastPoints = -1;
        online.rival.snap = null;
        online.rival.particles = [];
        rngFn = Math.random;
        clearRivalCanvas();
    }

    function onlineEndSession() {
        onlineResetFields();
        onlineClearSession();
        if (engine.enabled) resetEngine(engine.diff.key);
    }

    function updateClockLabels() {
        const ms = playedMs;
        const s = Math.max(0, Math.floor(ms / 1000));
        const txt = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
        document.querySelectorAll("[data-snake-time]").forEach(el => { el.textContent = txt; });
    }

    async function onlineConnect() {
        if (online.connection && online.connection.state === "Connected") return online.connection;
        if (!window.signalR) throw new Error("No se cargó SignalR");

        const conn = new window.signalR.HubConnectionBuilder()
            .withUrl("/hubs/culebrita")
            .withAutomaticReconnect([0, 700, 1500, 3000, 5000])
            .configureLogging(window.signalR.LogLevel.Warning)
            .build();
        conn.serverTimeoutInMilliseconds = 12000;
        conn.keepAliveIntervalInMilliseconds = 4000;

        conn.on("Sala", (info) => onlineNotify("sala", JSON.stringify(info)));
        conn.on("Comienza", (msg) => onlineStartCountdown(msg));
        conn.on("Rival", (snap) => applyRivalSnapshot(snap));
        conn.on("Fin", (msg) => onlineFinish(msg));
        conn.on("RivalSalio", (msg) => onlineNotify("rival_salio", msg));
        conn.on("SalaCerrada", (msg) => {
            onlineEndSession();
            onlineNotify("sala_cerrada", msg);
        });
        conn.onreconnecting(() => { if (online.slot) onlineNotify("reconectando"); });
        conn.onreconnected(async () => {
            if (!online.code || !online.token) return;
            try {
                const res = await conn.invoke("Reconectar", online.code, online.token);
                if (res && res.ok) onlineNotify("reconectado");
                else { onlineEndSession(); onlineNotify("sala_cerrada", (res && res.error) || "La sala ya no existe."); }
            } catch {
                onlineEndSession();
                onlineNotify("desconectado");
            }
        });
        conn.onclose(() => {
            if (online.connection !== conn) return;
            online.connection = null;
            if (online.slot) {
                onlineEndSession();
                onlineNotify("desconectado");
            }
        });

        await conn.start();
        online.connection = conn;
        return conn;
    }

    function onlineBeginSession(res) {
        onlineResetFields();
        online.code = res.codigo;
        online.slot = res.slot;
        online.token = res.token;
        onlineSaveSession();
        if (engine.enabled) resetEngine(engine.diff.key);
    }

    async function onlineLeave() {
        const conn = online.connection;
        onlineResetFields();
        onlineClearSession();
        online.connection = null;
        if (engine.enabled) resetEngine(engine.diff.key);
        if (conn) {
            try { await conn.invoke("SalirSala"); } catch { }
            try { await conn.stop(); } catch { }
        }
    }

    const publicRes = (r) => ({ ok: !!(r && r.ok), error: (r && r.error) || null, codigo: (r && r.codigo) || null, slot: (r && r.slot) || 0 });

    // ---------- Partida ----------

    function onlineStartCountdown(msg) {
        if (!online.slot || !msg) return;
        onlineStopTimers();
        online.partida = msg.partida;
        online.playing = false;
        online.starting = true;
        online.lastPoints = -1;
        online.rival.snap = null;
        online.rival.particles = [];

        // Misma semilla para los dos: las manzanas salen en el mismo orden al principio
        rngFn = seededRandom(msg.semilla || 1);
        resetEngine(SNAKE_DIFFS[msg.dificultad] ? msg.dificultad : "Normal");
        updateClockLabels();
        onlineNotify("cuenta", String(msg.cuentaMs || 3000));

        online.startTimer = setTimeout(() => {
            online.starting = false;
            online.playing = true;
            online.startedAt = performance.now();
            startEngineMatch(true);
            onlineNotify("jugando");
            sendOwnState(false, null);
            if (document.hidden) onlineArmHiddenForfeit();
        }, msg.cuentaMs || 3000);
    }

    function onlineFinish(msg) {
        if (!online.slot || !msg) return;
        const won = msg.ganador === online.slot;
        online.playing = false;
        online.starting = false;
        onlineStopTimers();
        updateClockLabels();
        if (engine.state === "Jugando" || engine.state === "Pausado" || engine.state === "Inicio") {
            engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
            engine.state = "Terminado";
            syncEngineSnapshot(false, null, true);
        }
        if (won) window.snakeAudio?.playVictory?.();
        window.snakeAudio?.setMusicMode?.("menu");
        onlineNotify("fin", JSON.stringify(msg));
    }

    function flat(list) {
        const out = new Array(list.length * 2);
        for (let i = 0; i < list.length; i++) { out[i * 2] = list[i].x; out[i * 2 + 1] = list[i].y; }
        return out;
    }

    function unflat(arr) {
        const out = [];
        for (let i = 0; i + 1 < (arr || []).length; i += 2) out.push({ x: arr[i], y: arr[i + 1] });
        return out;
    }

    function sendOwnState(ateFood, eatenPos) {
        onlineSend("Estado", {
            m: online.partida,
            p: engine.points,
            c: engine.cols,
            r: engine.rows,
            s: flat(engine.snake),
            ps: flat(engine.prevSnake),
            f: [engine.food.x, engine.food.y],
            fk: engine.food.kind,
            o: flat(engine.obstacles),
            pw: engine.pendingBlocks.flatMap(o => [o.x, o.y, o.ticksLeft, o.fallTicks]),
            mv: engine.moves,
            sk: [skin.pattern, skin.eyes, skin.accessory],
            d: [engine.dir.dx, engine.dir.dy],
            st: engine.state,
            t: engine.inWallGrace ? Math.max(engine.tickMs, 115) : engine.tickMs,
            e: ateFood && eatenPos ? [eatenPos.x, eatenPos.y] : null,
            fz: engine.phaseFreezeUntil > performance.now() ? 1 : 0
        });
        if (engine.points !== online.lastPoints) {
            online.lastPoints = engine.points;
            onlineNotify("puntos", String(engine.points));
        }
    }

    // Se llama tras cada cambio del motor local
    function onlineAfterSync(ateFood, eatenPos) {
        if (!online.slot || !online.playing) return;
        sendOwnState(ateFood, eatenPos);
        if (engine.state === "GameOver") {
            online.playing = false;
            onlineStopTimers();
            onlineSend("Muerte", engine.points, "choque");
        }
    }

    function onlineArmHiddenForfeit() {
        clearTimeout(online.hiddenTimer);
        online.hiddenTimer = setTimeout(() => {
            if (!online.playing || !document.hidden) return;
            online.playing = false;
            engine.state = "Terminado";
            onlineSend("Muerte", engine.points, "abandono");
        }, 3000);
    }

    function onOnlineVisibility() {
        if (!online.playing) return;
        if (document.hidden) onlineArmHiddenForfeit();
        else clearTimeout(online.hiddenTimer);
    }

    // ---------- Tablero del rival ----------

    function sizeRivalCanvas() {
        const r = online.rival;
        if (!r.canvas || !r.wrapper) return;
        const rect = r.wrapper.getBoundingClientRect();
        const size = Math.max(10, Math.floor(Math.min(rect.width, rect.height || rect.width)));
        const dpr = window.devicePixelRatio || 1;
        r.canvas.style.width = `${size}px`;
        r.canvas.style.height = `${size}px`;
        r.canvas.width = Math.floor(size * dpr);
        r.canvas.height = Math.floor(size * dpr);
        r.ctx = r.canvas.getContext("2d");
        r.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function clearRivalCanvas() {
        const r = online.rival;
        if (r.ctx && r.canvas) r.ctx.clearRect(0, 0, r.canvas.width, r.canvas.height);
    }

    function applyRivalSnapshot(m) {
        if (!online.slot || !m || m.m !== online.partida) return;
        const r = online.rival;
        const now = performance.now();
        const snap = {
            cols: m.c || 20,
            rows: m.r || 20,
            snake: unflat(m.s),
            prevSnake: unflat(m.ps),
            food: { x: m.f?.[0] ?? 0, y: m.f?.[1] ?? 0, kind: m.fk || "cereza" },
            obstacles: unflat(m.o),
            pendingBlocks: (() => { const out = []; const a = m.pw || []; for (let i = 0; i + 3 < a.length; i += 4) out.push({ x: a[i], y: a[i + 1], ticksLeft: a[i + 2], fallTicks: a[i + 3] }); return out; })(),
            moves: m.mv || 0,
            gulps: r.gulps,
            lastEatAt: r.lastEatAt,
            pal: { ...RIVAL_PALETTE, pattern: m.sk?.[0] || "liso", eyes: m.sk?.[1] || "clasicos", accessory: m.sk?.[2] || "ninguno" },
            dir: { dx: m.d?.[0] ?? 1, dy: m.d?.[1] ?? 0 },
            state: m.st === "Jugando" && m.fz ? "Pausado" : m.st,
            tickMs: m.t || 135,
            points: m.p || 0
        };

        const cam = r.cam;
        if (snap.cols !== cam.targetCols) {
            if (snap.cols > cam.targetCols) {
                cam.fromCols = cam.cols;
                cam.fromShift = cam.shift + (snap.cols - cam.targetCols) / 2;
                cam.targetCols = snap.cols;
                cam.zoomStart = now;
            } else {
                cam.cols = cam.fromCols = cam.targetCols = snap.cols;
                cam.shift = cam.fromShift = 0;
            }
        }

        if (m.e) {
            r.gulps.push(now);
            if (r.gulps.length > 6) r.gulps.shift();
            r.lastEatAt = now;
        }
        if (m.e && r.canvas) {
            const dpr = window.devicePixelRatio || 1;
            const cell = (r.canvas.width / dpr) / (cam.cols || snap.cols);
            spawnParticles(m.e[0] - cam.shift, m.e[1] - cam.shift, cell, r.particles);
        }

        r.snap = snap;
        r.receivedAt = now;
    }

    function drawRival(now) {
        const r = online.rival;
        if (!r.ctx || !r.canvas) return;
        const dpr = window.devicePixelRatio || 1;
        const size = r.canvas.width / dpr;
        r.ctx.clearRect(0, 0, size, size);
        const snap = r.snap;
        if (!snap) {
            drawGrid(size, 20, 20, r.ctx, size, 0, 20, 20);
            drawWeather(r.ctx, size, size, weatherRival, 0, now);
            return;
        }

        const cam = r.cam;
        const elapsed = now - cam.zoomStart;
        if (elapsed < CAM_ZOOM_MS && cam.fromCols !== cam.targetCols) {
            const raw = Math.min(1, Math.max(0, elapsed / CAM_ZOOM_MS));
            const ease = 1 - Math.pow(1 - raw, 3);
            cam.cols = cam.fromCols + (cam.targetCols - cam.fromCols) * ease;
            cam.shift = cam.fromShift * (1 - ease);
        } else {
            cam.cols = cam.targetCols;
            cam.shift = 0;
        }

        const cell = size / cam.cols;
        const t = snap.state === "Jugando" ? Math.min(1, Math.max(0, (now - r.receivedAt) / Math.max(16, snap.tickMs))) : 1;
        drawGrid(size, cam.cols, cam.cols, r.ctx, size, cam.shift, snap.cols, snap.rows);
        r.ctx.save();
        if (cam.shift !== 0) r.ctx.translate(-cam.shift * cell, -cam.shift * cell);
        drawBlockWarnings(snap.pendingBlocks, cell, t, now, snap.cols, snap.rows, r.ctx);
        drawObstacles(snap.obstacles, cell, now, r.ctx);
        drawApple(snap.food, cell, now, r.ctx, snap.points || 0);
        drawSnake(snap, cell, t, r.ctx, snap.pal || RIVAL_PALETTE, now);
        r.ctx.restore();
        updateAndDrawParticles(r.ctx, r.particles);
        drawWeather(r.ctx, size, size, weatherRival, sceneOf(snap.points || 0), now, snap.points || 0);
    }

    // ---------- Pantalla completa (botón [data-snake-fs] o tecla F) ----------
    let arenaEl = null;
    let pseudoFs = false;
    const arenaIsFs = () => !!arenaEl && (document.fullscreenElement === arenaEl || pseudoFs);

    function onArenaFsChange() {
        if (!arenaEl) return;
        const on = arenaIsFs();
        if (on) arenaEl.setAttribute("data-fs", pseudoFs ? "pseudo" : "native");
        else arenaEl.removeAttribute("data-fs");
        document.documentElement.classList.toggle("tennis-fs-lock", on);
        dotNetRef?.invokeMethodAsync("OnSnakeFullscreen", on).catch(() => {});
        // Los tableros cambian de tamaño: recalcula los canvas
        setTimeout(() => { resizeCanvas(); sizeRivalCanvas(); sizeArenaFx(); }, 60);
    }

    async function toggleArenaFs() {
        if (!arenaEl) return;
        if (arenaIsFs()) {
            if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { } }
            pseudoFs = false;
            onArenaFsChange();
            return;
        }
        if (arenaEl.requestFullscreen) {
            try { await arenaEl.requestFullscreen({ navigationUI: "hide" }); return; } catch { }
        }
        pseudoFs = true;
        onArenaFsChange();
    }

    function onArenaClick(e) {
        if (e.target?.closest?.("[data-snake-fs]")) {
            e.preventDefault();
            e.stopPropagation();
            e.target.closest("button")?.blur();
            toggleArenaFs();
        }
    }

    function onArenaKey(e) {
        const tag = e.target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || e.ctrlKey || e.metaKey || e.altKey) return;
        if ((e.key === "f" || e.key === "F") && !e.repeat) toggleArenaFs();
        else if (e.key === "Escape" && pseudoFs) toggleArenaFs();
    }

    // ---------------- Vista previa de la skin (modal de personalización) ----------------
    const preview = { canvas: null, ctx: null, raf: null, skin: null, start: 0 };
    function previewFrame(now) {
        preview.raf = requestAnimationFrame(previewFrame);
        const cv = preview.canvas;
        if (!cv || !preview.ctx) return;
        const dpr = window.devicePixelRatio || 1;
        const w = cv.clientWidth || 300, h = cv.clientHeight || 140;
        if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
        const c = preview.ctx;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.clearRect(0, 0, w, h);
        const cols = 14, cell = w / cols, rows = Math.max(4, Math.floor(h / cell));
        if (!themeColors.eyeSclera) readThemeColors();
        // fondo con cuadrícula
        c.fillStyle = "rgba(7, 11, 20, 0.55)";
        c.fillRect(0, 0, w, h);
        c.strokeStyle = "rgba(148, 163, 184, 0.08)";
        c.beginPath();
        for (let x = 1; x < cols; x++) { c.moveTo(Math.floor(x * cell) + 0.5, 0); c.lineTo(Math.floor(x * cell) + 0.5, h); }
        for (let y = 1; y < rows + 1; y++) { c.moveTo(0, Math.floor(y * cell) + 0.5); c.lineTo(w, Math.floor(y * cell) + 0.5); }
        c.stroke();
        // La culebra recorre la fila, abre la boca y se come la manzana (se ve el trago)
        const midY = Math.floor(rows / 2);
        const tick = 170, len = 6, foodX = cols - 4, cycle = cols + len;
        const elapsed = now - preview.start;
        const step = Math.floor(elapsed / tick), t = (elapsed % tick) / tick;
        const headX = (step % cycle) - 1;
        const cycleStart = preview.start + (step - (step % cycle)) * tick;
        const body = [], prev = [];
        for (let i = 0; i < len; i++) {
            body.push({ x: headX - i, y: midY });
            prev.push({ x: headX - 1 - i, y: midY });
        }
        const eaten = headX >= foodX;
        const eatAt = cycleStart + (foodX + 1) * tick;
        drawApple(eaten ? null : { x: foodX, y: midY, kind: "manzana" }, cell, now, c, 60 + (Math.floor(step / cycle) % 8) * 5);
        drawSnake({
            snake: body, prevSnake: prev, dir: { dx: 1, dy: 0 }, moves: step, tickMs: tick,
            food: eaten ? null : { x: foodX, y: midY }, gulps: eaten ? [eatAt] : [], lastEatAt: eaten ? eatAt : 0
        }, cell, t, c, skinPalette(preview.skin || skin), now);
    }

    window.snakeSkin = {
        preview(canvasEl, json) {
            this.stop();
            preview.canvas = canvasEl;
            preview.ctx = canvasEl?.getContext("2d") || null;
            preview.start = performance.now();
            this.update(json);
            preview.raf = requestAnimationFrame(previewFrame);
        },
        update(json) {
            try { preview.skin = sanitizeSkin(typeof json === "string" ? JSON.parse(json) : json); } catch { }
        },
        stop() {
            if (preview.raf) cancelAnimationFrame(preview.raf);
            preview.raf = null;
            preview.canvas = preview.ctx = null;
        }
    };

    window.snakeGame = {
        init(canvasElement, wrapperElement, netRef) {
            this.dispose();

            canvas = canvasElement;
            boardWrapper = wrapperElement;
            dotNetRef = netRef;
            particles = [];
            camCols = 20;
            camFromCols = 20;
            camTargetCols = 20;
            camShift = 0;
            camFromShift = 0;
            camZoomStart = 0;

            readThemeColors();
            resizeCanvas();

            resizeObserver = new ResizeObserver(() => resizeCanvas());
            if (boardWrapper) resizeObserver.observe(boardWrapper);

            bindInputListeners();
            document.addEventListener("visibilitychange", onOnlineVisibility);
            clockLabelTimer = setInterval(updateClockLabels, 250);
            rafId = requestAnimationFrame(renderFrame);
        },

        setArena(el) {
            arenaEl = el || null;
            arenaFxCanvas = arenaEl?.querySelector("[data-arena-fx]") || null;
            sizeArenaFx();
            window.addEventListener("resize", sizeArenaFx);
            document.addEventListener("click", onArenaClick, true);
            document.addEventListener("fullscreenchange", onArenaFsChange);
            window.addEventListener("keydown", onArenaKey);
        },

        initLocal(canvasElement, wrapperElement, netRef, difficultyKey = "Normal", initialRecord = 0) {
            this.init(canvasElement, wrapperElement, netRef);
            engine.enabled = true;
            engine.modalOpen = false;
            engine.record = Math.max(0, Number(initialRecord) || 0);
            resetEngine(difficultyKey);
        },

        startLocalMatch() {
            startEngineMatch();
        },

        toggleLocalPause() {
            toggleEnginePause();
        },

        resetLocal(difficultyKey) {
            resetEngine(difficultyKey);
        },

        setLocalRecord(record, force = false) {
            const val = Math.max(0, Number(record) || 0);
            if (force || val > engine.record) engine.record = val;
            if (engine.state === "Inicio") engine.recordAtStart = engine.record;
        },

        setModalOpen(isOpen) {
            engine.modalOpen = !!isOpen;
        },

        // Solo para pruebas: localStorage.snake_debug = "1"
        _debug() {
            try { if (localStorage.getItem("snake_debug") !== "1") return null; } catch { return null; }
            return { engine, turn: (d) => enqueueEngineDirection(d), spawnFood: () => engineSpawnFood() };
        },

        // ---- Personalización ----
        getSkin() {
            return JSON.stringify(skin);
        },
        setSkin(json) {
            try { skin = sanitizeSkin(typeof json === "string" ? JSON.parse(json) : json); } catch { return JSON.stringify(skin); }
            try { localStorage.setItem(SKIN_KEY, JSON.stringify(skin)); } catch { }
            applySkinCssVar();
            return JSON.stringify(skin);
        },
        skinOptions() {
            return JSON.stringify({ presets: SKIN_PRESETS, patterns: SKIN_PATTERNS, eyes: SKIN_EYES, accessories: SKIN_ACCESSORIES });
        },

        // ---- Online ----
        setRivalBoard(canvasEl, wrapperEl) {
            const r = online.rival;
            if (r.observer) r.observer.disconnect();
            r.canvas = canvasEl || null;
            r.wrapper = wrapperEl || null;
            r.ctx = null;
            if (r.canvas && r.wrapper) {
                sizeRivalCanvas();
                r.observer = new ResizeObserver(() => sizeRivalCanvas());
                r.observer.observe(r.wrapper);
            }
        },

        async onlineCreate(name, playerId) {
            await onlineLeave();
            try { await onlineConnect(); } catch { return publicRes({ error: "No se pudo conectar con el servidor." }); }
            const res = await online.connection.invoke("CrearSala", name || "", playerId || "");
            if (res && res.ok) onlineBeginSession(res);
            return publicRes(res);
        },

        async onlineJoin(code, name, playerId) {
            await onlineLeave();
            try { await onlineConnect(); } catch { return publicRes({ error: "No se pudo conectar con el servidor." }); }
            const res = await online.connection.invoke("UnirseSala", code || "", name || "", playerId || "");
            if (res && res.ok) onlineBeginSession(res);
            else {
                const c = online.connection;
                online.connection = null;
                try { await c?.stop(); } catch { }
            }
            return publicRes(res);
        },

        async onlineResume() {
            const saved = onlineLoadSession();
            if (!saved) return null;
            try {
                await onlineConnect();
                const res = await online.connection.invoke("Reconectar", saved.code, saved.token);
                if (res && res.ok) {
                    onlineBeginSession(res);
                    // Si había una partida en curso, al recargar se perdió el tablero: cuenta como derrota
                    onlineSend("Muerte", 0, "recarga");
                    return publicRes(res);
                }
            } catch { }
            onlineClearSession();
            const c = online.connection;
            online.connection = null;
            try { await c?.stop(); } catch { }
            return null;
        },

        async onlineLeave() {
            await onlineLeave();
        },

        onlineReady(ready) {
            onlineSend("Listo", !!ready);
        },

        onlineConfigure(difficultyKey) {
            onlineSend("Configurar", difficultyKey);
        },

        isOnline() {
            return !!online.slot;
        },

        updateState(snapshot) {
            const wasPlaying = currentSnapshot?.state === "Jugando";
            const now = performance.now();
            currentSnapshot = snapshot;

            const nextCols = snapshot.cols || 20;
            if (nextCols !== camTargetCols) {
                if (nextCols > camTargetCols) {
                    const deltaShift = (nextCols - camTargetCols) / 2;
                    camFromCols = camCols;
                    camTargetCols = nextCols;
                    camFromShift = camShift + deltaShift;
                    camZoomStart = now;
                } else {
                    camCols = nextCols;
                    camFromCols = nextCols;
                    camTargetCols = nextCols;
                    camShift = 0;
                    camFromShift = 0;
                }
            }

            if (snapshot.state === "Jugando") {
                tickStartTime = now;
            } else if (!wasPlaying) {
                tickStartTime = now;
            }

            if (snapshot.ateFood && snapshot.eatenPos && canvas) {
                const dpr = window.devicePixelRatio || 1;
                const boardSize = canvas.width / dpr;
                const cell = boardSize / (camCols || nextCols);
                spawnParticles(snapshot.eatenPos.x - camShift, snapshot.eatenPos.y - camShift, cell);
            }
        },

        setTheme(theme) {
            document.documentElement.setAttribute("data-theme", theme);
            localStorage.setItem("culebrita_theme", theme);
            readThemeColors();
        },

        getStorage(key, fallback) {
            try {
                const val = localStorage.getItem(key);
                return val !== null ? val : fallback;
            } catch {
                return fallback;
            }
        },

        setStorage(key, value) {
            try {
                localStorage.setItem(key, String(value));
            } catch {
                // Ignorar si almacenamiento privado bloquea localStorage
            }
        },

        getOrCreatePlayerId() {
            try {
                let id = localStorage.getItem(PLAYER_ID_KEY);
                if (id === "_playerId") {
                    id = null;
                    localStorage.removeItem(PLAYER_ID_KEY);
                }
                if (!id) {
                    const list = migrateLegacyProfileToArray();
                    if (list.length > 0) {
                        id = list[0].id;
                    } else {
                        id = (typeof crypto !== "undefined" && crypto.randomUUID)
                            ? crypto.randomUUID()
                            : `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
                    }
                    localStorage.setItem(PLAYER_ID_KEY, id);
                }
                return id;
            } catch {
                return `tmp_${Date.now()}`;
            }
        },

        getBrowserProfiles() {
            return migrateLegacyProfileToArray();
        },

        saveBrowserProfile(profile) {
            if (!profile || !profile.id) return [];
            const list = migrateLegacyProfileToArray();
            const clean = {
                id: String(profile.id),
                nombre: String(profile.nombre || "Jugador"),
                fotoDataUrl: profile.fotoDataUrl || null
            };
            const idx = list.findIndex(p => p.id === clean.id);
            if (idx >= 0) {
                list[idx] = clean;
            } else if (list.length < MAX_BROWSER_PROFILES) {
                list.push(clean);
            } else {
                return list;
            }
            writeBrowserProfilesRaw(list);
            try {
                localStorage.setItem(PLAYER_ID_KEY, clean.id);
                localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(clean));
            } catch {}
            return list;
        },

        setActivePlayerId(id) {
            if (!id) return null;
            const list = migrateLegacyProfileToArray();
            const cleanId = String(id);
            try {
                localStorage.setItem(PLAYER_ID_KEY, cleanId);
                const found = list.find(p => p.id === cleanId);
                if (found) {
                    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(found));
                }
            } catch {}
            return cleanId;
        },

        createSecondPlayerId() {
            const list = migrateLegacyProfileToArray();
            if (list.length >= MAX_BROWSER_PROFILES) return null;
            const newId = (typeof crypto !== "undefined" && crypto.randomUUID)
                ? crypto.randomUUID()
                : `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
            return newId;
        },

        logoutActiveProfile() {
            const newId = (typeof crypto !== "undefined" && crypto.randomUUID)
                ? crypto.randomUUID()
                : `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
            try {
                localStorage.setItem(PLAYER_ID_KEY, newId);
                localStorage.removeItem(PROFILE_STORAGE_KEY);
            } catch {}
            return newId;
        },

        removeBrowserProfile(id) {
            const list = migrateLegacyProfileToArray().filter(p => p.id !== String(id));
            writeBrowserProfilesRaw(list);
            let newActiveId = null;
            try {
                if (localStorage.getItem(PLAYER_ID_KEY) === String(id)) {
                    newActiveId = this.logoutActiveProfile();
                }
            } catch {}
            return { profiles: list, newActiveId };
        },

        scrollIntoView(element) {
            if (!element || typeof element.scrollIntoView !== "function") return;
            requestAnimationFrame(() => {
                element.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });
        },

        resizeAvatarFromInput(inputElement) {
            return new Promise((resolve) => {
                const file = inputElement?.files?.[0];
                if (!file || !file.type.startsWith("image/")) {
                    resolve(null);
                    return;
                }

                const reader = new FileReader();
                reader.onerror = () => resolve(null);
                reader.onload = () => {
                    const img = new Image();
                    img.onerror = () => resolve(null);
                    img.onload = () => {
                        const size = 128;
                        const offscreen = document.createElement("canvas");
                        offscreen.width = size;
                        offscreen.height = size;
                        const octx = offscreen.getContext("2d");

                        // Recorte cuadrado centrado (cover)
                        const minSide = Math.min(img.width, img.height);
                        const sx = (img.width - minSide) / 2;
                        const sy = (img.height - minSide) / 2;

                        octx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

                        let dataUrl = offscreen.toDataURL("image/webp", 0.82);
                        if (!dataUrl.startsWith("data:image/webp")) {
                            dataUrl = offscreen.toDataURL("image/jpeg", 0.82);
                        }
                        resolve(dataUrl);
                    };
                    img.src = reader.result;
                };
                reader.readAsDataURL(file);
            });
        },

        dispose() {
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            if (resizeObserver) {
                resizeObserver.disconnect();
                resizeObserver = null;
            }
            if (keyDownHandler) {
                window.removeEventListener("keydown", keyDownHandler);
                keyDownHandler = null;
            }
            if (boardWrapper) {
                if (touchStartHandler) boardWrapper.removeEventListener("touchstart", touchStartHandler);
                if (touchMoveHandler) boardWrapper.removeEventListener("touchmove", touchMoveHandler);
                if (touchEndHandler) boardWrapper.removeEventListener("touchend", touchEndHandler);
            }
            touchStartHandler = null;
            touchMoveHandler = null;
            touchEndHandler = null;
            document.removeEventListener("visibilitychange", onOnlineVisibility);
            clearInterval(clockLabelTimer);
            clockLabelTimer = null;
            document.removeEventListener("click", onArenaClick, true);
            document.removeEventListener("fullscreenchange", onArenaFsChange);
            window.removeEventListener("keydown", onArenaKey);
            window.removeEventListener("resize", sizeArenaFx);
            arenaFxCanvas = arenaFxCtx = null;
            if (arenaIsFs()) {
                if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                document.documentElement.classList.remove("tennis-fs-lock");
            }
            pseudoFs = false;
            arenaEl = null;
            if (online.connection || online.slot) onlineLeave();
            if (online.rival.observer) online.rival.observer.disconnect();
            online.rival.observer = null;
            online.rival.canvas = online.rival.ctx = online.rival.wrapper = null;
            engine.enabled = false;
            dotNetRef = null;
        }
    };

    // Animación autónoma de la culebrita para el Hero de la página principal
    let heroCanvas = null;
    let heroCtx = null;
    let heroWrapper = null;
    let heroResizeObs = null;
    let heroRafId = null;
    let heroParticles = [];

    const HERO_COLS = 16;
    const HERO_ROWS = 10;
    const HERO_TICK_MS = 135;

    let heroSnake = [];
    let heroPrevSnake = [];
    let heroDir = { dx: 1, dy: 0 };
    let heroFood = { x: 11, y: 5 };
    let heroLastTick = performance.now();

    function heroReset() {
        heroSnake = [
            { x: 5, y: 5 },
            { x: 4, y: 5 },
            { x: 3, y: 5 },
            { x: 2, y: 5 }
        ];
        heroPrevSnake = heroSnake.map(p => ({ ...p }));
        heroDir = { dx: 1, dy: 0 };
        heroSpawnFood();
    }

    function heroContains(pt, list) {
        return list.some(s => s.x === pt.x && s.y === pt.y);
    }

    function heroSpawnFood() {
        for (let i = 0; i < 60; i++) {
            const cand = {
                x: Math.floor(Math.random() * HERO_COLS),
                y: Math.floor(Math.random() * HERO_ROWS)
            };
            if (!heroContains(cand, heroSnake)) {
                heroFood = cand;
                return;
            }
        }
        heroFood = { x: 12, y: 2 };
    }

    function heroChooseDirection() {
        const head = heroSnake[0];
        const candidates = [
            { dx: 1, dy: 0 },
            { dx: -1, dy: 0 },
            { dx: 0, dy: 1 },
            { dx: 0, dy: -1 }
        ].filter(d => !(d.dx === -heroDir.dx && d.dy === -heroDir.dy));

        const valid = candidates.filter(d => {
            const nx = head.x + d.dx;
            const ny = head.y + d.dy;
            if (nx < 0 || nx >= HERO_COLS || ny < 0 || ny >= HERO_ROWS) return false;
            return !heroContains({ x: nx, y: ny }, heroSnake.slice(0, -1));
        });

        if (valid.length === 0) return null;

        valid.sort((a, b) => {
            const da = Math.abs((head.x + a.dx) - heroFood.x) + Math.abs((head.y + a.dy) - heroFood.y);
            const db = Math.abs((head.x + b.dx) - heroFood.x) + Math.abs((head.y + b.dy) - heroFood.y);
            return da - db;
        });

        return valid[0];
    }

    function heroResize() {
        if (!heroCanvas || !heroWrapper) return;
        const rect = heroWrapper.getBoundingClientRect();
        const w = Math.max(240, Math.floor(rect.width));
        const h = Math.max(150, Math.floor(w * (HERO_ROWS / HERO_COLS)));
        const dpr = window.devicePixelRatio || 1;

        heroCanvas.style.width = "100%";
        heroCanvas.style.height = "100%";
        heroCanvas.width = Math.floor(w * dpr);
        heroCanvas.height = Math.floor(h * dpr);

        heroCtx = heroCanvas.getContext("2d");
        heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    let heroVisible = true;
    let heroIo = null;

    function heroFrame(now) {
        if (!heroVisible) { heroLastTick = now; heroRafId = requestAnimationFrame(heroFrame); return; }
        if (heroCtx && heroCanvas) {
            if (now - heroLastTick >= HERO_TICK_MS) {
                heroLastTick = now;
                const nextDir = heroChooseDirection();
                if (!nextDir || heroSnake.length >= 16) {
                    heroReset();
                } else {
                    heroDir = nextDir;
                    heroPrevSnake = heroSnake.map(p => ({ ...p }));
                    const nextHead = {
                        x: heroSnake[0].x + heroDir.dx,
                        y: heroSnake[0].y + heroDir.dy
                    };
                    heroSnake.unshift(nextHead);

                    if (nextHead.x === heroFood.x && nextHead.y === heroFood.y) {
                        const dpr = window.devicePixelRatio || 1;
                        const cell = (heroCanvas.width / dpr) / HERO_COLS;
                        spawnParticles(heroFood.x, heroFood.y, cell, heroParticles);
                        heroSpawnFood();
                    } else {
                        heroSnake.pop();
                    }
                }
            }

            const dpr = window.devicePixelRatio || 1;
            const w = heroCanvas.width / dpr;
            const h = heroCanvas.height / dpr;
            const cell = w / HERO_COLS;
            const t = Math.min(1, Math.max(0, (now - heroLastTick) / HERO_TICK_MS));

            drawGrid(w, HERO_COLS, HERO_ROWS, heroCtx, h);
            drawApple(heroFood, cell, now, heroCtx);
            drawSnake({ snake: heroSnake, prevSnake: heroPrevSnake, dir: heroDir }, cell, t, heroCtx);
            updateAndDrawParticles(heroCtx, heroParticles);
        }

        heroRafId = requestAnimationFrame(heroFrame);
    }

    window.snakeHero = {
        init(canvasElement, wrapperElement) {
            this.dispose();
            heroCanvas = canvasElement;
            heroWrapper = wrapperElement;
            heroParticles = [];

            readThemeColors();
            heroReset();
            heroResize();

            heroResizeObs = new ResizeObserver(() => heroResize());
            if (heroWrapper) heroResizeObs.observe(heroWrapper);
            heroVisible = true;
            heroIo = new IntersectionObserver(([en]) => { heroVisible = en.isIntersecting; });
            heroIo.observe(heroWrapper || heroCanvas);

            heroLastTick = performance.now();
            heroRafId = requestAnimationFrame(heroFrame);
        },

        dispose() {
            if (heroRafId !== null) {
                cancelAnimationFrame(heroRafId);
                heroRafId = null;
            }
            if (heroResizeObs) {
                heroResizeObs.disconnect();
                heroResizeObs = null;
            }
            heroIo?.disconnect();
            heroIo = null;
            heroCanvas = null;
            heroCtx = null;
            heroWrapper = null;
        }
    };
})();
