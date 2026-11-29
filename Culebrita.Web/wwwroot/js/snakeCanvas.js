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

        canvas.style.width = `${size}px`;
        canvas.style.height = `${size}px`;
        canvas.width = Math.floor(size * dpr);
        canvas.height = Math.floor(size * dpr);

        ctx = canvas.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function spawnParticles(gridX, gridY, cell) {
        const cx = (gridX + 0.5) * cell;
        const cy = (gridY + 0.5) * cell;
        const palette = ["#ef4444", "#f97316", "#facc15", "#4ade80", "#fca5a5"];

        for (let i = 0; i < 18; i++) {
            const angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.35;
            const speed = (1.3 + Math.random() * 2.4) * (cell / 24);
            particles.push({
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

    function drawRoundedRect(x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(x, y, w, h, radius);
        } else {
            ctx.moveTo(x + radius, y);
            ctx.lineTo(x + w - radius, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
            ctx.lineTo(x + w, y + h - radius);
            ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
            ctx.lineTo(x + radius, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
            ctx.lineTo(x, y + radius);
            ctx.quadraticCurveTo(x, y, x + radius, y);
            ctx.closePath();
        }
        ctx.fill();
    }

    function drawGrid(boardSize, cols, rows) {
        const cellW = boardSize / cols;
        const cellH = boardSize / rows;

        ctx.fillStyle = themeColors.boardBg;
        ctx.fillRect(0, 0, boardSize, boardSize);

        ctx.strokeStyle = themeColors.gridLine;
        ctx.lineWidth = 1;
        ctx.beginPath();

        for (let x = 1; x < cols; x++) {
            const px = Math.floor(x * cellW) + 0.5;
            ctx.moveTo(px, 0);
            ctx.lineTo(px, boardSize);
        }

        for (let y = 1; y < rows; y++) {
            const py = Math.floor(y * cellH) + 0.5;
            ctx.moveTo(0, py);
            ctx.lineTo(boardSize, py);
        }

        ctx.stroke();
    }

    function drawApple(food, cell, now) {
        if (!food) return;

        const breathe = 1 + Math.sin(now * 0.0045) * 0.075;
        const spriteSize = cell * 0.84 * breathe;
        const pixel = spriteSize / APPLE_SPRITE.length;
        const originX = (food.x + 0.5) * cell - spriteSize / 2;
        const originY = (food.y + 0.5) * cell - spriteSize / 2;

        // Sombra suave debajo de la manzana
        ctx.save();
        ctx.fillStyle = themeColors.appleShadow;
        ctx.beginPath();
        ctx.ellipse(
            (food.x + 0.5) * cell,
            (food.y + 0.86) * cell,
            cell * 0.28 * breathe,
            cell * 0.1,
            0,
            0,
            Math.PI * 2
        );
        ctx.fill();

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
                ctx.fillStyle = palette[ch];
                ctx.fillRect(
                    originX + col * pixel,
                    originY + row * pixel,
                    Math.ceil(pixel),
                    Math.ceil(pixel)
                );
            }
        }
        ctx.restore();
    }

    function drawSnake(snapshot, cell, t) {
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

            ctx.fillStyle = snakeColorAt(ratio);
            drawRoundedRect(minX, minY, width, height, radius);
        }

        // Cabeza ligeramente más brillante con brillo sutil y ojitos
        const head = points[0];
        const hx = (head.x + 0.5) * cell;
        const hy = (head.y + 0.5) * cell;
        const headSize = segSize * 1.04;
        const halfHead = headSize / 2;

        ctx.save();
        ctx.shadowColor = themeColors.snakeGlow;
        ctx.shadowBlur = cell * 0.45;
        ctx.fillStyle = themeColors.snakeHead;
        drawRoundedRect(hx - halfHead, hy - halfHead, headSize, headSize, radius * 1.15);
        ctx.restore();

        drawEyes(hx, hy, headSize, snapshot.dir || { dx: 1, dy: 0 });
    }

    function drawEyes(hx, hy, headSize, dir) {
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

        ctx.fillStyle = themeColors.eyeSclera;
        ctx.beginPath();
        ctx.arc(leftEyeX, leftEyeY, eyeRadius, 0, Math.PI * 2);
        ctx.arc(rightEyeX, rightEyeY, eyeRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = themeColors.eyePupil;
        ctx.beginPath();
        ctx.arc(leftEyeX + dx * pupilShift, leftEyeY + dy * pupilShift, pupilRadius, 0, Math.PI * 2);
        ctx.arc(rightEyeX + dx * pupilShift, rightEyeY + dy * pupilShift, pupilRadius, 0, Math.PI * 2);
        ctx.fill();
    }

    function updateAndDrawParticles() {
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.94;
            p.vy *= 0.94;
            p.alpha -= p.decay;

            if (p.alpha <= 0) {
                particles.splice(i, 1);
                continue;
            }

            ctx.save();
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = p.color;
            drawRoundedRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, 1.5);
            ctx.restore();
        }
    }

    function renderFrame(now) {
        if (ctx && canvas && currentSnapshot) {
            const dpr = window.devicePixelRatio || 1;
            const boardSize = canvas.width / dpr;
            const cols = currentSnapshot.cols || 20;
            const rows = currentSnapshot.rows || 20;
            const cell = boardSize / cols;

            let t = 1;
            if (currentSnapshot.state === "Jugando") {
                const duration = Math.max(16, currentSnapshot.tickMs || 120);
                t = Math.min(1, Math.max(0, (now - tickStartTime) / duration));
            }

            drawGrid(boardSize, cols, rows);
            if (currentSnapshot.state !== "Victoria") {
                drawApple(currentSnapshot.food, cell, now);
            }
            drawSnake(currentSnapshot, cell, t);
            updateAndDrawParticles();
        }

        rafId = requestAnimationFrame(renderFrame);
    }

    function bindInputListeners() {
        keyDownHandler = (e) => {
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
                    dotNetRef?.invokeMethodAsync("OnSpacePressed");
                    return;
            }

            if (dir) {
                e.preventDefault();
                dotNetRef?.invokeMethodAsync("OnDirectionInput", dir);
            } else if (currentSnapshot?.state === "Inicio" && !e.metaKey && !e.ctrlKey && !e.altKey) {
                // Cualquier otra tecla inicia la partida desde la pantalla inicial
                if (e.key.length === 1 || e.key === "Enter") {
                    dotNetRef?.invokeMethodAsync("OnAnyStartKey");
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

            dotNetRef?.invokeMethodAsync("OnDirectionInput", dir);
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

            readThemeColors();
            resizeCanvas();

            resizeObserver = new ResizeObserver(() => resizeCanvas());
            if (boardWrapper) resizeObserver.observe(boardWrapper);

            bindInputListeners();
            rafId = requestAnimationFrame(renderFrame);
        },

        updateState(snapshot) {
            const wasPlaying = currentSnapshot?.state === "Jugando";
            currentSnapshot = snapshot;

            if (snapshot.state === "Jugando") {
                tickStartTime = performance.now();
            } else if (!wasPlaying) {
                tickStartTime = performance.now();
            }

            if (snapshot.ateFood && snapshot.eatenPos && canvas) {
                const dpr = window.devicePixelRatio || 1;
                const boardSize = canvas.width / dpr;
                const cell = boardSize / (snapshot.cols || 20);
                spawnParticles(snapshot.eatenPos.x, snapshot.eatenPos.y, cell);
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
            dotNetRef = null;
        }
    };
})();
