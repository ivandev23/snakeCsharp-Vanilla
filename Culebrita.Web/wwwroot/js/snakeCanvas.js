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
    // Velocidad CONSTANTE por dificultad (ms por casilla), como el Snake de Google:
    // no acelera al comer. Normal ≈ 7,4 casillas/s.
    const SNAKE_DIFFS = {
        Facil: { key: "Facil", nombre: "Fácil", tickMs: 180 },
        Normal: { key: "Normal", nombre: "Normal", tickMs: 135 },
        Dificil: { key: "Dificil", nombre: "Difícil", tickMs: 105 },
        Extremo: { key: "Extremo", nombre: "Extremo", tickMs: 80 }
    };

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
        food: { x: 14, y: 10 },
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

    function engineSpawnFood() {
        const total = engine.cols * engine.rows;
        if (engine.snake.length >= total) return false;

        if (engine.snake.length < total * 0.75) {
            for (let i = 0; i < 256; i++) {
                const cand = {
                    x: Math.floor(rngFn() * engine.cols),
                    y: Math.floor(rngFn() * engine.rows)
                };
                if (!engineContains(cand, false)) {
                    engine.food = cand;
                    return true;
                }
            }
        }

        const free = [];
        for (let y = 0; y < engine.rows; y++) {
            for (let x = 0; x < engine.cols; x++) {
                const p = { x, y };
                if (!engineContains(p, false)) free.push(p);
            }
        }
        if (free.length === 0) return false;
        engine.food = free[Math.floor(rngFn() * free.length)];
        return true;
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
            food: { x: engine.food.x, y: engine.food.y },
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

        let eatenPos = null;
        let bannerText = null;
        let bannerClass = null;

        if (ate) {
            engine.points++;
            eatenPos = { x: engine.food.x, y: engine.food.y };

            if (engine.points === 20) eatenPos = expandEngineBoard(26, 26, eatenPos);
            else if (engine.points === 45) eatenPos = expandEngineBoard(32, 32, eatenPos);
            else if (engine.points === 60) eatenPos = expandEngineBoard(38, 38, eatenPos);

            if (!engineSpawnFood()) {
                engine.state = "Victoria";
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

    function drawApple(food, cell, now, targetCtx = ctx) {
        if (!food) return;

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

    function drawSnake(snapshot, cell, t, targetCtx = ctx, pal = themeColors) {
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

        // Dibujar tramos continuos de cola hacia cabeza
        for (let i = points.length - 2; i >= 0; i--) {
            const a = points[i];
            const b = points[i + 1];
            const ratio = points.length <= 2 ? 0.15 : i / (points.length - 2);

            const ax = (a.x + 0.5) * cell;
            const ay = (a.y + 0.5) * cell;
            const bx = (b.x + 0.5) * cell;
            const by = (b.y + 0.5) * cell;

            const minX = Math.min(ax, bx) - halfSeg;
            const minY = Math.min(ay, by) - halfSeg;
            const width = Math.abs(ax - bx) + segSize;
            const height = Math.abs(ay - by) + segSize;

            targetCtx.fillStyle = snakeColorAt(ratio, pal);
            drawRoundedRect(minX, minY, width, height, radius, targetCtx);
        }

        // Cabeza ligeramente más brillante con brillo sutil y ojitos
        const head = points[0];
        const hx = (head.x + 0.5) * cell;
        const hy = (head.y + 0.5) * cell;
        const headSize = segSize * 1.04;
        const halfHead = headSize / 2;

        targetCtx.save();
        targetCtx.shadowColor = pal.snakeGlow;
        targetCtx.shadowBlur = cell * 0.45;
        targetCtx.fillStyle = pal.snakeHead;
        drawRoundedRect(hx - halfHead, hy - halfHead, headSize, headSize, radius * 1.15, targetCtx);
        targetCtx.restore();

        drawEyes(hx, hy, headSize, snapshot.dir || { dx: 1, dy: 0 }, targetCtx);
    }

    function drawEyes(hx, hy, headSize, dir, targetCtx = ctx) {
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

        targetCtx.fillStyle = themeColors.eyeSclera;
        targetCtx.beginPath();
        targetCtx.arc(leftEyeX, leftEyeY, eyeRadius, 0, Math.PI * 2);
        targetCtx.arc(rightEyeX, rightEyeY, eyeRadius, 0, Math.PI * 2);
        targetCtx.fill();

        targetCtx.fillStyle = themeColors.eyePupil;
        targetCtx.beginPath();
        targetCtx.arc(leftEyeX + dx * pupilShift, leftEyeY + dy * pupilShift, pupilRadius, 0, Math.PI * 2);
        targetCtx.arc(rightEyeX + dx * pupilShift, rightEyeY + dy * pupilShift, pupilRadius, 0, Math.PI * 2);
        targetCtx.fill();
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
    const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const rgbaOf = (c, a) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;

    function makeWeather(density = 1) {
        return { scene: -1, parts: [], last: 0, flash: 0, nextFlash: 5 + Math.random() * 6, density };
    }

    function newWeatherParticle(scene, fresh) {
        const r = Math.random;
        switch (scene) {
            case 1: return { x: r() * 1.3, y: fresh ? r() : -0.1 - r() * 0.2, v: 1.05 + r() * 0.6, len: 0.025 + r() * 0.03, a: 0.25 + r() * 0.3 };
            case 2: return { x: r(), y: fresh ? r() : -0.05, v: 0.05 + r() * 0.09, s: 0.6 + r() * 1.6, ph: r() * 6.28, a: 0.55 + r() * 0.4 };
            case 3: return { x: r() * 1.2, y: fresh ? r() : -0.06, v: 0.07 + r() * 0.08, s: 0.8 + r() * 0.8, ph: r() * 6.28, rot: r() * 6.28, vr: (r() - 0.5) * 3, shade: r() * 0.7 - 0.35 };
            default: return { x: r(), y: fresh ? r() : 1.05, v: 0.02 + r() * 0.035, s: 0.6 + r() * 1.2, ph: r() * 6.28 };
        }
    }

    function resetWeather(w, scene) {
        const base = scene === 1 ? 90 : scene === 2 ? 70 : scene === 3 ? 26 : 30;
        w.scene = scene;
        w.parts = Array.from({ length: Math.round(base * w.density) }, () => newWeatherParticle(scene, true));
    }

    // Dibuja el clima sobre un canvas de w×h píxeles CSS (ya con su transformación de DPR)
    function drawWeather(c, width, height, w, scene, now, points = 0) {
        const dt = w.last ? Math.min(0.05, Math.max(0, (now - w.last) / 1000)) : 0;
        w.last = now;
        if (scene !== w.scene) resetWeather(w, scene);
        const unit = Math.min(width, height) / 400; // tamaño relativo de las partículas
        const t = now / 1000;

        // Color del atardecer: se acerca suavemente al del tramo actual (≈1 s de transición)
        if (scene === 3) {
            const target = otonoColor(points);
            w.sun = w.sun ? mix3(w.sun, target, 1 - Math.exp(-dt / 0.35)) : target.slice();
        }

        c.save();
        if (scene === 3) {
            // Tinte del atardecer sobre todo el tablero
            c.fillStyle = rgbaOf(w.sun, 0.14);
            c.fillRect(0, 0, width, height);
        }
        if (scene === 0 || scene === 3) {
            // Rayos de luz diagonales que respiran despacio
            const warm = scene === 3;
            for (let i = 0; i < 2; i++) {
                const a = (warm ? 0.07 : 0.06) + Math.sin(t * 0.6 + i * 2.1) * 0.03;
                const x0 = width * (0.18 + i * 0.38) + Math.sin(t * 0.25 + i) * width * 0.04;
                c.fillStyle = warm ? rgbaOf(mix3(w.sun, [255, 255, 255], 0.35), (a * 1.3).toFixed(3)) : `rgba(255, 249, 196, ${a.toFixed(3)})`;
                c.beginPath();
                c.moveTo(x0, 0);
                c.lineTo(x0 + width * 0.12, 0);
                c.lineTo(x0 - width * 0.12, height);
                c.lineTo(x0 - width * 0.3, height);
                c.closePath();
                c.fill();
            }
        } else if (scene === 2) {
            // Aurora suave arriba
            const g = c.createLinearGradient(0, 0, width, 0);
            const a = 0.08 + Math.sin(t * 0.5) * 0.04;
            g.addColorStop(0, "rgba(45, 212, 191, 0)");
            g.addColorStop(0.35 + Math.sin(t * 0.3) * 0.1, `rgba(45, 212, 191, ${a.toFixed(3)})`);
            g.addColorStop(0.7, `rgba(167, 139, 250, ${(a * 0.8).toFixed(3)})`);
            g.addColorStop(1, "rgba(167, 139, 250, 0)");
            c.fillStyle = g;
            c.fillRect(0, 0, width, height * 0.28);
        }

        for (let i = 0; i < w.parts.length; i++) {
            const p = w.parts[i];
            if (scene === 1) {
                p.y += p.v * dt;
                p.x -= p.v * 0.22 * dt;
                if (p.y > 1.05) w.parts[i] = newWeatherParticle(1, false);
                c.strokeStyle = `rgba(191, 219, 254, ${p.a.toFixed(2)})`;
                c.lineWidth = Math.max(1, unit * 1.1);
                c.beginPath();
                c.moveTo(p.x * width, p.y * height);
                c.lineTo((p.x + p.len * 0.22) * width, (p.y - p.len) * height);
                c.stroke();
            } else if (scene === 2) {
                p.y += p.v * dt;
                p.ph += dt * 1.4;
                const x = (p.x + Math.sin(p.ph) * 0.012) * width;
                if (p.y > 1.04) w.parts[i] = newWeatherParticle(2, false);
                c.fillStyle = `rgba(255, 255, 255, ${p.a.toFixed(2)})`;
                c.beginPath();
                c.arc(x, p.y * height, Math.max(0.8, p.s * unit * 1.6), 0, Math.PI * 2);
                c.fill();
            } else if (scene === 3) {
                p.y += p.v * dt;
                p.x -= 0.035 * dt;
                p.ph += dt * 2;
                p.rot += p.vr * dt;
                if (p.y > 1.06 || p.x < -0.1) w.parts[i] = newWeatherParticle(3, false);
                const s = p.s * unit * 4;
                c.save();
                c.translate((p.x + Math.sin(p.ph) * 0.02) * width, p.y * height);
                c.rotate(p.rot);
                c.fillStyle = rgbaOf(p.shade >= 0 ? mix3(w.sun, [255, 255, 255], p.shade) : mix3(w.sun, [0, 0, 0], -p.shade), 1);
                c.beginPath();
                c.moveTo(0, -s);
                c.quadraticCurveTo(s * 0.9, 0, 0, s);
                c.quadraticCurveTo(-s * 0.9, 0, 0, -s);
                c.fill();
                c.restore();
            } else {
                p.y -= p.v * dt;
                p.ph += dt * 2.2;
                if (p.y < -0.04) w.parts[i] = newWeatherParticle(0, false);
                const a = 0.35 + Math.sin(p.ph) * 0.3;
                c.fillStyle = `rgba(254, 249, 195, ${Math.max(0, a).toFixed(2)})`;
                c.beginPath();
                c.arc((p.x + Math.sin(p.ph * 0.5) * 0.01) * width, p.y * height, Math.max(0.8, p.s * unit * 1.5), 0, Math.PI * 2);
                c.fill();
            }
        }

        if (scene === 1) {
            // Relámpago de vez en cuando
            w.nextFlash -= dt;
            if (w.nextFlash <= 0) {
                w.flash = 0.22;
                w.nextFlash = 7 + Math.random() * 9;
            }
            if (w.flash > 0) {
                c.fillStyle = `rgba(226, 232, 255, ${(w.flash * 0.9).toFixed(3)})`;
                c.fillRect(0, 0, width, height);
                w.flash = Math.max(0, w.flash - dt * 1.4);
            }
        }
        c.restore();
    }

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
            if (currentSnapshot.state !== "Victoria") {
                drawApple(currentSnapshot.food, cell, now);
            }
            drawSnake(currentSnapshot, cell, t);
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
            food: { x: m.f?.[0] ?? 0, y: m.f?.[1] ?? 0 },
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
        drawApple(snap.food, cell, now, r.ctx);
        drawSnake(snap, cell, t, r.ctx, RIVAL_PALETTE);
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

    function heroFrame(now) {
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
            heroCanvas = null;
            heroCtx = null;
            heroWrapper = null;
        }
    };
})();
