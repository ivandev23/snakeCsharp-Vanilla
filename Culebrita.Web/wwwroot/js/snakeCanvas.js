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
    const SNAKE_DIFFS = {
        Facil: { key: "Facil", nombre: "Fácil", initialMs: 195, minMs: 120, accel: 1 },
        Normal: { key: "Normal", nombre: "Normal", initialMs: 120, minMs: 60, accel: 4 },
        Dificil: { key: "Dificil", nombre: "Difícil", initialMs: 95, minMs: 46, accel: 5 },
        Extremo: { key: "Extremo", nombre: "Extremo", initialMs: 78, minMs: 36, accel: 7 }
    };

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
                    x: Math.floor(Math.random() * engine.cols),
                    y: Math.floor(Math.random() * engine.rows)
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
        engine.food = free[Math.floor(Math.random() * free.length)];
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
        engine.tickMs = engine.diff.initialMs;
        engine.inWallGrace = false;
        engine.state = "Inicio";
        engine.recordAtStart = engine.record;
        engine.nuevoRecord = false;
        engine.recordCelebrated = false;
        engine.stormShown = false;
        engine.winterShown = false;
        engine.autumnShown = false;
        engine.phaseFreezeUntil = 0;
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

            if (engine.points === 45) {
                engine.tickMs = Math.min(engine.diff.initialMs, engine.tickMs + 28);
            } else if (engine.points >= 70) {
                const extra = 2 + Math.floor((engine.points - 70) / 4);
                const floorMs = Math.max(30, engine.diff.minMs - 20);
                engine.tickMs = Math.max(floorMs, engine.tickMs - (engine.diff.accel + extra));
            } else {
                engine.tickMs = Math.max(engine.diff.minMs, engine.tickMs - engine.diff.accel);
            }

            if (!engineSpawnFood()) {
                engine.state = "Victoria";
            }

            // Avisos climáticos por puntos
            let phaseFreeze = false;
            if (engine.points >= 70 && !engine.autumnShown) {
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

    function startEngineMatch() {
        if (!engine.enabled || engine.state !== "Inicio") return;
        engine.prevSnake = engine.snake.map(p => ({ x: p.x, y: p.y }));
        engine.state = "Jugando";
        window.snakeAudio?.setMusicMode?.("playing");
        const now = performance.now();
        tickStartTime = now;
        stepEngine(now);
        notifyEngineHud(null, null);
    }

    function toggleEnginePause() {
        if (!engine.enabled) return;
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

    function snakeColorAt(ratio) {
        if (ratio < 0.25) {
            return lerpColor(themeColors.snakeHead, themeColors.snakeBody, ratio / 0.25);
        }
        return lerpColor(themeColors.snakeBody, themeColors.snakeTail, (ratio - 0.25) / 0.75);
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

    function drawSnake(snapshot, cell, t, targetCtx = ctx) {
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

            targetCtx.fillStyle = snakeColorAt(ratio);
            drawRoundedRect(minX, minY, width, height, radius, targetCtx);
        }

        // Cabeza ligeramente más brillante con brillo sutil y ojitos
        const head = points[0];
        const hx = (head.x + 0.5) * cell;
        const hy = (head.y + 0.5) * cell;
        const headSize = segSize * 1.04;
        const halfHead = headSize / 2;

        targetCtx.save();
        targetCtx.shadowColor = themeColors.snakeGlow;
        targetCtx.shadowBlur = cell * 0.45;
        targetCtx.fillStyle = themeColors.snakeHead;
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

    function renderFrame(now) {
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
                        if (engine.modalOpen) return;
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
            rafId = requestAnimationFrame(renderFrame);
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
