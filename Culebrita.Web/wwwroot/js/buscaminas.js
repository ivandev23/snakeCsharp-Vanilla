// =====================================================================
//  BUSCAMINAS — motor, render en canvas, controles, sonido, online y demo del inicio.
//  · El motor no toca el DOM (se testea en Node).
//  · El primer clic nunca es mina (ni sus 8 vecinas) → siempre abre un hueco.
//  · Escenarios por progreso: Verde < 25 % < Lluvia < 50 % < Invierno < 75 % ≤ Otoño.
//    El Otoño (75-100 %) se divide en 8 tramos, uno por color del atardecer.
// =====================================================================
(() => {
    "use strict";

    const DIFFS = {
        Facil: { key: "Facil", nombre: "Fácil", cols: 9, rows: 9, mines: 10 },
        Normal: { key: "Normal", nombre: "Normal", cols: 16, rows: 16, mines: 40 },
        Dificil: { key: "Dificil", nombre: "Difícil", cols: 30, rows: 16, mines: 99 }
    };

    // ------------------------------------------------------------------ RNG con semilla
    function mulberry32(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let r = Math.imul(a ^ (a >>> 15), 1 | a);
            r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
            return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
        };
    }

    // ================================================================== MOTOR
    // st: 0 oculta · 1 abierta · 2 bandera
    function createEngine(diffKey) {
        const d = DIFFS[diffKey] || DIFFS.Normal;
        const total = d.cols * d.rows;
        return {
            key: d.key, cols: d.cols, rows: d.rows, mines: d.mines, total,
            mine: new Uint8Array(total),
            adj: new Uint8Array(total),
            st: new Uint8Array(total),
            generated: false,
            status: "ready",          // ready | playing | won | lost
            opened: 0,
            flags: 0,
            exploded: -1,
            startedAt: 0,
            endedAt: 0
        };
    }

    function forNeighbors(e, i, cb) {
        const x = i % e.cols, y = (i / e.cols) | 0;
        for (let dy = -1; dy <= 1; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= e.rows) continue;
            for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                const nx = x + dx;
                if (nx < 0 || nx >= e.cols) continue;
                cb(ny * e.cols + nx);
            }
        }
    }

    // Coloca las minas evitando la casilla segura y sus vecinas (con Fisher-Yates parcial)
    function generate(e, safeIdx, rand) {
        const excluded = new Uint8Array(e.total);
        excluded[safeIdx] = 1;
        forNeighbors(e, safeIdx, n => { excluded[n] = 1; });
        let cand = [];
        for (let i = 0; i < e.total; i++) if (!excluded[i]) cand.push(i);
        if (cand.length < e.mines) {
            cand = [];
            for (let i = 0; i < e.total; i++) if (i !== safeIdx) cand.push(i);
        }
        e.mine.fill(0);
        for (let k = 0; k < e.mines; k++) {
            const j = k + Math.floor(rand() * (cand.length - k));
            const tmp = cand[k]; cand[k] = cand[j]; cand[j] = tmp;
            e.mine[cand[k]] = 1;
        }
        for (let i = 0; i < e.total; i++) {
            let n = 0;
            forNeighbors(e, i, k => { n += e.mine[k]; });
            e.adj[i] = n;
        }
        e.generated = true;
    }

    function lose(e, i, now) {
        e.status = "lost";
        e.exploded = i;
        e.st[i] = 1; // la casilla que explotó queda a la vista (en rojo)
        e.endedAt = now;
    }

    function checkWin(e, now) {
        if (e.status !== "playing") return;
        if (e.opened === e.total - e.mines) {
            e.status = "won";
            e.endedAt = now;
            // Marca todas las minas con bandera
            for (let i = 0; i < e.total; i++) {
                if (e.mine[i] && e.st[i] !== 2) { e.st[i] = 2; }
            }
            e.flags = e.mines;
        }
    }

    // Abre una casilla (y el hueco si es 0). Devuelve las casillas abiertas en orden de distancia.
    function reveal(e, i, now, rand = Math.random) {
        const res = { opened: [], hitMine: false };
        if (e.status === "won" || e.status === "lost") return res;
        if (i < 0 || i >= e.total || e.st[i] !== 0) return res;
        if (!e.generated) generate(e, i, rand);
        if (e.status === "ready") {
            e.status = "playing";
            e.startedAt = now;
        }
        if (e.mine[i]) {
            res.hitMine = true;
            lose(e, i, now);
            return res;
        }
        // Inundación (BFS) desde la casilla
        const queue = [i];
        const dist = new Map([[i, 0]]);
        e.st[i] = 1;
        e.opened++;
        res.opened.push({ i, d: 0 });
        for (let q = 0; q < queue.length; q++) {
            const c = queue[q];
            if (e.adj[c] !== 0) continue;
            const dc = dist.get(c);
            forNeighbors(e, c, n => {
                if (e.st[n] !== 0 || e.mine[n]) return;
                e.st[n] = 1;
                e.opened++;
                dist.set(n, dc + 1);
                res.opened.push({ i: n, d: dc + 1 });
                queue.push(n);
            });
        }
        checkWin(e, now);
        return res;
    }

    // Clic en un número con todas sus banderas puestas: abre las vecinas ocultas
    function chord(e, i, now) {
        const res = { opened: [], hitMine: false, valid: false };
        if (e.status !== "playing" || e.st[i] !== 1 || e.adj[i] === 0) return res;
        let flags = 0, hidden = 0;
        forNeighbors(e, i, n => { if (e.st[n] === 2) flags++; else if (e.st[n] === 0) hidden++; });
        if (flags !== e.adj[i] || hidden === 0) return res;
        res.valid = true;
        const targets = [];
        forNeighbors(e, i, n => { if (e.st[n] === 0) targets.push(n); });
        // Primero la mina (si la hay): pierdes con esa casilla
        const mineTarget = targets.find(n => e.mine[n]);
        if (mineTarget !== undefined) {
            res.hitMine = true;
            lose(e, mineTarget, now);
            return res;
        }
        for (const n of targets) {
            const r = reveal(e, n, now);
            for (const o of r.opened) res.opened.push({ i: o.i, d: o.d + 1 });
        }
        return res;
    }

    function toggleFlag(e, i) {
        if (e.status === "won" || e.status === "lost") return false;
        if (i < 0 || i >= e.total || e.st[i] === 1) return false;
        if (e.st[i] === 0) { e.st[i] = 2; e.flags++; }
        else { e.st[i] = 0; e.flags--; }
        return true;
    }

    const progressOf = (e) => (e.total - e.mines > 0 ? e.opened / (e.total - e.mines) : 0);

    // Escenario por progreso y tramo de otoño (8 colores entre 75 % y 100 %)
    function sceneOfProgress(p) {
        return p >= 0.75 ? 3 : p >= 0.5 ? 2 : p >= 0.25 ? 1 : 0;
    }
    function otonoIndex(p) {
        if (p < 0.75) return -1;
        return Math.min(7, Math.floor((p - 0.75) / (0.25 / 8)));
    }

    // Máscara de casillas (bits) en base64 — para el online
    function encodeMask(e, value) {
        const bytes = new Uint8Array(Math.ceil(e.total / 8));
        for (let i = 0; i < e.total; i++) if (e.st[i] === value) bytes[i >> 3] |= 1 << (i & 7);
        let s = "";
        for (let k = 0; k < bytes.length; k++) s += String.fromCharCode(bytes[k]);
        return btoa(s);
    }
    function decodeMask(b64, total) {
        const out = new Uint8Array(total);
        try {
            const s = atob(b64 || "");
            for (let i = 0; i < total; i++) out[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1;
        } catch { }
        return out;
    }

    window.buscaminasEngine = {
        DIFFS, mulberry32, createEngine, generate, reveal, chord, toggleFlag,
        progressOf, sceneOfProgress, otonoIndex, encodeMask, decodeMask, forNeighbors
    };

    // Lo de abajo necesita navegador
    if (typeof document === "undefined") return;

    // ================================================================== SONIDO (WebAudio)
    let audioCtx = null;
    let muted = false;
    try { muted = localStorage.getItem("culebrita_muted") === "true"; } catch { }

    function ac() {
        if (muted) return null;
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        if (!audioCtx) audioCtx = new Ctor();
        if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        return audioCtx;
    }

    function tone(freq, dur, type = "square", vol = 0.05, when = 0, slideTo = null) {
        const a = ac();
        if (!a) return;
        const t = a.currentTime + when;
        const o = a.createOscillator();
        const g = a.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, t);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        o.connect(g).connect(a.destination);
        o.start(t);
        o.stop(t + dur + 0.02);
    }

    function noise(dur, vol = 0.12, freq = 900) {
        const a = ac();
        if (!a) return;
        const len = Math.floor(a.sampleRate * dur);
        const buf = a.createBuffer(1, len, a.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
        const src = a.createBufferSource();
        src.buffer = buf;
        const f = a.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = freq;
        const g = a.createGain();
        g.gain.value = vol;
        src.connect(f).connect(g).connect(a.destination);
        src.start();
    }

    const sfx = {
        reveal: (n) => tone(520 + Math.min(n, 30) * 12, 0.06, "square", 0.035),
        flag: (on) => on ? (tone(660, 0.05, "square", 0.04), tone(880, 0.07, "square", 0.04, 0.05)) : tone(440, 0.07, "square", 0.035),
        chordFail: () => tone(180, 0.08, "triangle", 0.05),
        boom: () => { noise(0.55, 0.2, 700); tone(110, 0.5, "sawtooth", 0.08, 0, 40); },
        win: () => [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => tone(f, 0.22, "square", 0.045, k * 0.09)),
        tick: () => tone(880, 0.05, "square", 0.04),
        go: () => tone(1320, 0.18, "square", 0.05)
    };

    // ================================================================== RENDER
    const SCENE_TILE = [[47, 107, 61], [44, 74, 99], [92, 122, 146], [180, 110, 40]];
    const NUM_COLORS = ["", "#60a5fa", "#4ade80", "#f87171", "#c084fc", "#fb923c", "#2dd4bf", "#f472b6", "#e2e8f0"];
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const css = (c, a = 1) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${a})`;
    const REVEAL_STEP_MS = 14;
    const REVEAL_ANIM_MS = 150;

    function createView(canvas, frame, area, opts = {}) {
        return {
            canvas, frame, area,
            ctx: canvas.getContext("2d"),
            e: null,                 // motor (o tablero del rival con máscara)
            mask: null,              // rival: Uint8Array de abiertas
            revealAt: null,          // Float64Array: cuándo se abrió cada casilla (animación)
            cell: 24, vcols: 9, vrows: 9, transposed: false,
            hover: -1, pressed: -1,
            particles: [],
            shake: 0,
            weather: window.escenarios ? window.escenarios.makeWeather(opts.weatherDensity || 0.75) : null,
            tile: SCENE_TILE[0],
            sun: null,
            opts
        };
    }

    function viewSetEngine(v, e) {
        v.e = e;
        v.zoom = 1;
        v.panX = v.panY = 0;
        v.revealAt = new Float64Array(e.total);
        v.particles = [];
        v.shake = 0;
        layoutView(v);
        if (typeof game !== "undefined" && game.view === v) notifyZoom();
    }

    function layoutView(v) {
        const e = v.e;
        if (!e || !v.area) return;
        let rect = v.area.getBoundingClientRect();
        const cs = getComputedStyle(v.area);
        const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
        const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        rect = { width: rect.width - padX, height: rect.height - padY };
        const availW = Math.max(60, rect.width);
        const availH = v.opts.fixedHeight && v.opts.fixedHeight()
            ? Math.max(60, rect.height)
            : Math.max(160, v.opts.maxH ? v.opts.maxH() : window.innerHeight * 0.7);
        // Solo con la pantalla en vertical (móvil) se gira el tablero ancho; en escritorio nunca,
        // aunque su hueco sea estrecho (p. ej. el tablero del rival en online)
        const portrait = window.innerHeight > window.innerWidth;
        v.transposed = e.cols > e.rows && portrait && availH > availW * 1.1;
        v.vcols = v.transposed ? e.rows : e.cols;
        v.vrows = v.transposed ? e.cols : e.rows;
        const cell = Math.max(10, Math.floor(Math.min(availW / v.vcols, availH / v.vrows)));
        v.cell = cell;
        const w = cell * v.vcols, h = cell * v.vrows;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        v.canvas.width = Math.round(w * dpr);
        v.canvas.height = Math.round(h * dpr);
        v.canvas.style.width = `${w}px`;
        v.canvas.style.height = `${h}px`;
        if (v.frame) {
            v.frame.style.width = `${w}px`;
            v.frame.style.height = `${h}px`;
            // La tarjeta del jugador toma el ancho del tablero
            v.frame.closest(".arena-player")?.style.setProperty("--board-w", `${w}px`);
        }
        v.ctx = v.canvas.getContext("2d");
        v.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        v.zoom = Math.min(v.zoom || 1, maxZoom(v));
        clampPan(v);
    }

    // ---------------- Zoom (cámara dentro del tablero) ----------------
    // v.cell = tamaño que cabe en pantalla; con zoom se dibuja a v.cell * v.zoom y se desplaza (pan).
    const viewCell = (v) => v.cell * (v.zoom || 1);
    const maxZoom = (v) => Math.max(1, Math.min(4, 46 / Math.max(1, v.cell)));

    function clampPan(v) {
        const W = v.cell * v.vcols, H = v.cell * v.vrows, z = v.zoom || 1;
        v.panX = Math.max(0, Math.min(W * z - W, v.panX || 0));
        v.panY = Math.max(0, Math.min(H * z - H, v.panY || 0));
    }

    // Cambia el zoom manteniendo fijo el punto (cx, cy) del lienzo
    function setZoom(v, z, cx, cy) {
        if (!v || !v.e) return;
        const old = v.zoom || 1;
        const nz = Math.max(1, Math.min(maxZoom(v), z));
        if (Math.abs(nz - old) < 1e-3) return;
        const W = v.cell * v.vcols, H = v.cell * v.vrows;
        if (cx == null) { cx = W / 2; cy = H / 2; }
        v.panX = ((v.panX || 0) + cx) * (nz / old) - cx;
        v.panY = ((v.panY || 0) + cy) * (nz / old) - cy;
        v.zoom = nz;
        clampPan(v);
        notifyZoom();
    }

    function resetZoom(v) {
        if (!v) return;
        v.zoom = 1;
        v.panX = v.panY = 0;
        notifyZoom();
    }

    function notifyZoom() {
        const z = game.view?.zoom || 1;
        document.querySelectorAll("[data-bm-zoom-label]").forEach(el => { el.textContent = `${Math.round(z * 100)}%`; });
        document.querySelectorAll("[data-bm-zoom='out'], [data-bm-zoom='reset']").forEach(el => { el.disabled = z <= 1.001; });
        document.querySelectorAll("[data-bm-zoom='in']").forEach(el => { el.disabled = !game.view || z >= maxZoom(game.view) - 0.001; });
    }

    // Vista ↔ lógica (el tablero ancho se puede mostrar girado)
    function cellAt(v, px, py) {
        const cs = viewCell(v);
        const vx = Math.floor((px + (v.panX || 0)) / cs), vy = Math.floor((py + (v.panY || 0)) / cs);
        if (vx < 0 || vy < 0 || vx >= v.vcols || vy >= v.vrows) return -1;
        const x = v.transposed ? vy : vx, y = v.transposed ? vx : vy;
        return y * v.e.cols + x;
    }
    function cellRect(v, i) {
        const x = i % v.e.cols, y = (i / v.e.cols) | 0;
        const vx = v.transposed ? y : x, vy = v.transposed ? x : y;
        const cs = viewCell(v);
        return [vx * cs - (v.panX || 0), vy * cs - (v.panY || 0)];
    }

    function burst(v, i, colors, n = 22, power = 1) {
        const [x, y] = cellRect(v, i);
        const c = viewCell(v);
        for (let k = 0; k < n; k++) {
            const a = Math.random() * Math.PI * 2, s = (40 + Math.random() * 160) * power * (c / 24);
            v.particles.push({ x: x + c / 2, y: y + c / 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60 * power, life: 0.6 + Math.random() * 0.5, t: 0, size: (2 + Math.random() * 3) * (c / 24), color: colors[k % colors.length] });
        }
    }

    function confetti(v) {
        const w = v.cell * v.vcols;
        const colors = ["#D9AE35", "#36C5D9", "#8B55B5", "#E98A32", "#54A85B", "#F2D447", "#4169D8", "#E98ACB"];
        for (let k = 0; k < 90; k++) {
            v.particles.push({ x: Math.random() * w, y: -10 - Math.random() * 80, vx: (Math.random() - 0.5) * 60, vy: 40 + Math.random() * 120, life: 2.4, t: 0, size: 3 + Math.random() * 3, color: colors[k % 8], spin: Math.random() * 6 });
        }
    }

    function roundRect(c, x, y, w, h, r) {
        c.beginPath();
        c.moveTo(x + r, y);
        c.arcTo(x + w, y, x + w, y + h, r);
        c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r);
        c.arcTo(x, y, x + w, y, r);
        c.closePath();
    }

    // Casilla tapada: bloque pixel con bisel suave (sin rayas) y una junta oscura entre casillas
    // Caché de sprites: cada casilla se dibuja una vez por (color, tamaño, estado) y luego
    // solo se copia con drawImage. Antes eran un degradado y tres rutas por casilla y fotograma.
    const SPRITE_DPR = () => Math.min(2, window.devicePixelRatio || 1);
    const tileCache = new Map();
    const numCache = new Map();
    function cachePut(map, key, value) {
        if (map.size > 96) map.delete(map.keys().next().value); // la transición de color genera claves nuevas
        map.set(key, value);
        return value;
    }

    function tileSprite(base, s, variant) {
        const q = (n) => Math.round(n / 2) * 2; // menos claves durante la transición de color
        const key = `${q(base[0])},${q(base[1])},${q(base[2])}|${s}|${variant}`;
        let spr = tileCache.get(key);
        if (spr) return spr;
        const dpr = SPRITE_DPR();
        spr = document.createElement("canvas");
        spr.width = spr.height = Math.max(1, Math.ceil(s * dpr));
        const sc = spr.getContext("2d");
        sc.scale(dpr, dpr);
        drawTileRaw(sc, 0, 0, s, base, variant === 1, variant === 2);
        return cachePut(tileCache, key, spr);
    }

    function drawTile(c, x, y, s, base, hover, pressed) {
        const size = Math.max(1, Math.round(s));
        c.drawImage(tileSprite(base, size, hover ? 1 : pressed ? 2 : 0), x, y, s, s);
    }

    function numSprite(n, s) {
        const key = `${n}|${s}`;
        let spr = numCache.get(key);
        if (spr) return spr;
        const dpr = SPRITE_DPR();
        spr = document.createElement("canvas");
        spr.width = spr.height = Math.max(1, Math.ceil(s * dpr));
        const c = spr.getContext("2d");
        c.scale(dpr, dpr);
        c.font = `${Math.max(8, Math.round(s * 0.5))}px "Press Start 2P", monospace`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        const sh = Math.max(1, s / 16);
        c.fillStyle = "#0b1120";
        c.fillText(String(n), s / 2 + sh, s / 2 + sh + 1);
        c.fillStyle = NUM_COLORS[n];
        c.fillText(String(n), s / 2, s / 2 + 1);
        return cachePut(numCache, key, spr);
    }

    // La fuente pixel puede llegar después: los números se rehacen con ella
    document.fonts?.ready?.then(() => numCache.clear()).catch(() => {});

    function drawTileRaw(c, x, y, s, base, hover, pressed) {
        const b = hover ? mix(base, [255, 255, 255], 0.16) : base;
        const g = Math.max(1, Math.round(s / 22));          // junta
        const r = Math.max(1.5, s / 7);
        const ix = x + g, iy = y + g, is = s - g * 2;
        c.fillStyle = css(mix(base, [6, 10, 18], 0.72));
        c.fillRect(x, y, s, s);
        if (pressed) {
            c.fillStyle = css(mix(b, [0, 0, 0], 0.22));
            roundRect(c, ix, iy, is, is, r);
            c.fill();
            return;
        }
        // sombra inferior (da volumen)
        c.fillStyle = css(mix(b, [0, 0, 0], 0.42));
        roundRect(c, ix, iy, is, is, r);
        c.fill();
        // cara superior con degradado vertical
        const grad = c.createLinearGradient(0, iy, 0, iy + is);
        grad.addColorStop(0, css(mix(b, [255, 255, 255], 0.2)));
        grad.addColorStop(1, css(mix(b, [0, 0, 0], 0.08)));
        c.fillStyle = grad;
        roundRect(c, ix, iy, is, is - Math.max(2, s / 9), r);
        c.fill();
        // brillo pixel en la esquina
        const px = Math.max(1.5, s / 10);
        c.fillStyle = "rgba(255, 255, 255, 0.28)";
        c.fillRect(ix + r * 0.7, iy + r * 0.55, px * 1.6, px * 0.8);
    }

    function drawFlag(c, x, y, s, now, wrong) {
        const u = s / 12;
        const wave = Math.sin(now / 180 + x * 0.1) * u * 0.6;
        c.fillStyle = "#e2e8f0";
        c.fillRect(x + 5 * u, y + 2.5 * u, 1.2 * u, 7.5 * u);
        c.fillStyle = "#ef4444";
        c.beginPath();
        c.moveTo(x + 6.2 * u, y + 2.5 * u);
        c.lineTo(x + 10 * u + wave, y + 4.2 * u);
        c.lineTo(x + 6.2 * u, y + 6 * u);
        c.closePath();
        c.fill();
        c.fillStyle = "#0f172a";
        c.fillRect(x + 3.5 * u, y + 9.6 * u, 4.6 * u, 1.1 * u);
        if (wrong) {
            c.strokeStyle = "#fde047";
            c.lineWidth = Math.max(2, u * 1.2);
            c.beginPath();
            c.moveTo(x + 2.5 * u, y + 2.5 * u); c.lineTo(x + 9.5 * u, y + 9.5 * u);
            c.moveTo(x + 9.5 * u, y + 2.5 * u); c.lineTo(x + 2.5 * u, y + 9.5 * u);
            c.stroke();
        }
    }

    function drawMine(c, x, y, s) {
        const cx = x + s / 2, cy = y + s / 2, r = s * 0.24;
        c.strokeStyle = "#0b1120";
        c.lineWidth = Math.max(1.5, s / 14);
        c.beginPath();
        for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 4;
            c.moveTo(cx - Math.cos(a) * r * 1.6, cy - Math.sin(a) * r * 1.6);
            c.lineTo(cx + Math.cos(a) * r * 1.6, cy + Math.sin(a) * r * 1.6);
        }
        c.stroke();
        c.fillStyle = "#0b1120";
        c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#e2e8f0";
        c.fillRect(cx - r * 0.55, cy - r * 0.55, r * 0.45, r * 0.45);
    }

    function renderView(v, now, dt) {
        const e = v.e;
        if (!e || !v.ctx) return;
        const c = v.ctx, s = viewCell(v);
        const W = v.cell * v.vcols, H = v.cell * v.vrows;
        c.clearRect(0, 0, W, H);

        // Clima del escenario (se ve por las casillas abiertas)
        if (v.weather && window.escenarios) {
            window.escenarios.drawWeather(c, W, H, v.weather, v.scene || 0, now, v.sun);
        }

        c.save();
        if (v.shake > 0) {
            c.translate((Math.random() - 0.5) * v.shake * 10, (Math.random() - 0.5) * v.shake * 10);
            v.shake = Math.max(0, v.shake - dt * 2.2);
        }

        const ended = e.status === "won" || e.status === "lost";
        const fontPx = Math.max(8, Math.round(s * 0.5));
        c.font = `${fontPx}px "Press Start 2P", monospace`;
        c.textAlign = "center";
        c.textBaseline = "middle";

        for (let i = 0; i < e.total; i++) {
            const [x, y] = cellRect(v, i);
            if (x > W || y > H || x + s < 0 || y + s < 0) continue; // fuera de la vista (con zoom)
            const isOpen = v.mask ? v.mask[i] === 1 : e.st[i] === 1;
            const t = isOpen ? now - (v.revealAt ? v.revealAt[i] : 0) : -1;

            if (!isOpen || t < 0) {
                drawTile(c, x, y, s, v.tile, i === v.hover && !ended, i === v.pressed);
                if (!v.mask && e.st[i] === 2) {
                    const wrong = e.status === "lost" && !e.mine[i];
                    drawFlag(c, x, y, s, now, wrong);
                } else if (!v.mask && e.status === "lost" && e.mine[i]) {
                    drawMine(c, x, y, s);
                }
                continue;
            }

            // Casilla abierta: vidrio oscuro (el escenario se ve detrás)
            const exploded = !v.mask && i === e.exploded;
            c.fillStyle = exploded ? "rgba(220, 38, 38, 0.85)" : "rgba(7, 11, 20, 0.5)";
            c.fillRect(x, y, s, s);
            c.fillStyle = "rgba(255, 255, 255, 0.06)";
            c.fillRect(x, y, s, 1);
            c.fillRect(x, y, 1, s);

            if (!v.mask) {
                if (e.mine[i]) drawMine(c, x, y, s);
                else if (e.adj[i] > 0) {
                    const n = e.adj[i];
                    const a = Math.min(1, t / REVEAL_ANIM_MS);
                    c.globalAlpha = a;
                    c.drawImage(numSprite(n, Math.max(1, Math.round(s))), x, y, s, s);
                    c.globalAlpha = 1;
                }
            }

            // Animación: la tapa se encoge y se desvanece
            if (t < REVEAL_ANIM_MS) {
                const k = t / REVEAL_ANIM_MS;
                const sc = 1 - k * 0.6;
                const off = (s - s * sc) / 2;
                c.globalAlpha = 1 - k;
                drawTile(c, x + off, y + off, s * sc, v.tile, false, false);
                c.globalAlpha = 1;
            }
        }

        // Partículas (explosión, confeti, banderas)
        for (let k = v.particles.length - 1; k >= 0; k--) {
            const p = v.particles[k];
            p.t += dt;
            if (p.t >= p.life) { v.particles.splice(k, 1); continue; }
            p.vy += 260 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            c.globalAlpha = Math.max(0, 1 - p.t / p.life);
            c.fillStyle = p.color;
            if (p.spin !== undefined) {
                c.save();
                c.translate(p.x, p.y);
                c.rotate(p.t * p.spin);
                c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
                c.restore();
            } else {
                c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
            }
        }
        c.globalAlpha = 1;
        c.restore();
    }

    // Color de las casillas y del clima según el escenario
    function applyScene(v, progress) {
        const scene = sceneOfProgress(progress);
        const oi = otonoIndex(progress);
        v.scene = scene;
        v.sun = oi >= 0 && window.escenarios ? window.escenarios.OTONO_COLORES[oi] : null;
        const target = scene === 3 && v.sun ? mix(v.sun, [40, 28, 18], 0.35) : SCENE_TILE[scene];
        v.tile = v.tileTarget ? v.tile : target;
        v.tileTarget = target;
    }

    function stepTile(v, dt) {
        if (!v.tileTarget) return;
        v.tile = mix(v.tile, v.tileTarget, 1 - Math.exp(-dt / 0.35));
    }

    // ================================================================== JUEGO EN LA PÁGINA
    const game = {
        dotNet: null,
        view: null,
        rivalView: null,
        e: null,
        diff: "Normal",
        flagMode: false,
        rafId: null,
        last: 0,
        clockTimer: null,
        lastNotified: "",
        resizeObs: null,
        pointer: null,
        longTimer: null,
        arena: null,
        fxCanvas: null,
        fxCtx: null,
        fxWeather: null,
        pseudoFs: false
    };

    const online = {
        connection: null, slot: null, code: null, token: null,
        playing: false, partida: 0, seed: 0, start: -1,
        countdownTimer: null,
        rivalProgress: 0
    };

    const nowMs = () => Date.now();

    function notify(type, data) {
        game.dotNet?.invokeMethodAsync("OnBuscaminas", type, data == null ? null : String(data)).catch(() => {});
    }

    function stateSnapshot() {
        const e = game.e;
        const p = progressOf(e);
        return {
            status: online.slot && !online.playing && e.status === "ready" ? "lobby" : e.status,
            progreso: Math.round(p * 1000) / 10,
            escena: sceneOfProgress(p),
            otono: otonoIndex(p),
            minas: e.mines - e.flags,
            tiempoMs: e.startedAt ? (e.endedAt || nowMs()) - e.startedAt : 0
        };
    }

    // Avisa a Blazor solo cuando cambia algo que muestra (estado, escenario, tramo, progreso entero)
    function notifyState(force = false) {
        if (!game.e) return;
        const s = stateSnapshot();
        const sig = `${s.status}|${s.escena}|${s.otono}|${Math.floor(s.progreso)}`;
        if (!force && sig === game.lastNotified) return;
        game.lastNotified = sig;
        notify("estado", JSON.stringify(s));
    }

    function updateLabels() {
        const e = game.e;
        if (!e) return;
        const ms = e.startedAt ? (e.endedAt || nowMs()) - e.startedAt : 0;
        const sec = Math.floor(ms / 1000);
        const txt = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
        document.querySelectorAll("[data-bm-time]").forEach(el => { if (el.textContent !== txt) el.textContent = txt; });
        const mines = String(e.mines - e.flags).padStart(3, "0");
        document.querySelectorAll("[data-bm-mines]").forEach(el => { if (el.textContent !== mines) el.textContent = mines; });
    }

    function newGame(diffKey) {
        game.diff = DIFFS[diffKey] ? diffKey : game.diff;
        game.e = createEngine(game.diff);
        viewSetEngine(game.view, game.e);
        applyScene(game.view, 0);
        game.view.tile = game.view.tileTarget;
        updateLabels();
        notifyState(true);
    }

    function canPlay() {
        const e = game.e;
        if (!e || e.status === "won" || e.status === "lost") return false;
        if (online.slot) return online.playing;
        return true;
    }

    function afterAction(res, i, kind) {
        const e = game.e, v = game.view;
        const now = performance.now();
        if (res.opened.length) {
            for (const o of res.opened) v.revealAt[o.i] = now + o.d * REVEAL_STEP_MS;
            sfx.reveal(res.opened.length);
        }
        if (e.status === "lost") {
            v.revealAt[e.exploded] = now;
            v.shake = 1;
            burst(v, e.exploded, ["#f97316", "#facc15", "#ef4444", "#0b1120"], 40, 1.4);
            sfx.boom();
            navigator.vibrate?.(120);
        } else if (e.status === "won") {
            confetti(v);
            sfx.win();
        }
        applyScene(v, progressOf(e));
        updateLabels();
        notifyState(e.status === "won" || e.status === "lost");
        if (online.slot) onlineAfterAction();
    }

    function doReveal(i) {
        if (!canPlay() || i < 0) return;
        const e = game.e;
        if (e.st[i] === 1) {
            const r = chord(e, i, nowMs());
            if (!r.valid) { if (e.adj[i] > 0) sfx.chordFail(); return; }
            afterAction(r, i, "chord");
            return;
        }
        if (e.st[i] === 2) return;
        afterAction(reveal(e, i, nowMs()), i, "reveal");
    }

    function doFlag(i) {
        if (!canPlay() || i < 0) return;
        const e = game.e;
        if (!toggleFlag(e, i)) return;
        sfx.flag(e.st[i] === 2);
        if (e.st[i] === 2) burst(game.view, i, ["#ef4444", "#fecaca"], 8, 0.5);
        updateLabels();
        notifyState();
        if (online.slot) onlineAfterAction();
    }

    // ---------------------------------------------------------------- entrada (ratón y táctil)
    function localPos(ev) {
        const r = game.view.canvas.getBoundingClientRect();
        return [ev.clientX - r.left, ev.clientY - r.top];
    }

    const touches = new Map(); // dedos sobre el tablero (para pellizcar)
    let pinch = null;

    function onPointerDown(ev) {
        if (!game.e) return;
        ev.preventDefault();
        ac();
        if (ev.pointerType !== "mouse") {
            touches.set(ev.pointerId, [ev.clientX, ev.clientY]);
            if (touches.size === 2) {
                // Dos dedos: zoom y desplazamiento, nunca abre casillas
                clearTimeout(game.longTimer);
                if (game.pointer) game.pointer.used = true;
                game.view.pressed = -1;
                const [a, b] = [...touches.values()];
                const [mx, my] = localPos({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 });
                pinch = { dist: Math.hypot(a[0] - b[0], a[1] - b[1]), zoom: game.view.zoom || 1, mx, my };
                try { game.view.canvas.setPointerCapture(ev.pointerId); } catch { }
                return;
            }
        }
        const [px, py] = localPos(ev);
        const i = cellAt(game.view, px, py);
        game.pointer = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, i, button: ev.button, type: ev.pointerType, used: false, panning: false };
        game.view.pressed = canPlay() && i >= 0 && game.e.st[i] === 0 ? i : -1;
        clearTimeout(game.longTimer);
        if (ev.pointerType !== "mouse" && ev.button === 0) {
            // Mantener pulsado = bandera
            game.longTimer = setTimeout(() => {
                if (!game.pointer || game.pointer.id !== ev.pointerId) return;
                game.pointer.used = true;
                game.view.pressed = -1;
                navigator.vibrate?.(18);
                if (game.flagMode) doReveal(i); else doFlag(i);
            }, 380);
        }
        try { game.view.canvas.setPointerCapture(ev.pointerId); } catch { }
    }

    function onPointerMove(ev) {
        if (!game.e) return;
        const v = game.view;
        if (touches.has(ev.pointerId)) touches.set(ev.pointerId, [ev.clientX, ev.clientY]);
        if (pinch && touches.size >= 2) {
            const [a, b] = [...touches.values()];
            const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
            const [mx, my] = localPos({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 });
            setZoom(v, pinch.zoom * (d / Math.max(1, pinch.dist)), mx, my);
            v.panX -= mx - pinch.mx; v.panY -= my - pinch.my; // los dos dedos también arrastran
            pinch.mx = mx; pinch.my = my;
            clampPan(v);
            return;
        }
        const [px, py] = localPos(ev);
        const i = cellAt(v, px, py);
        if (ev.pointerType === "mouse") v.hover = i;
        const p = game.pointer;
        if (p && p.id === ev.pointerId && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 10) {
            clearTimeout(game.longTimer);
            p.used = true;
            v.pressed = -1;
            if ((v.zoom || 1) > 1.001 && p.button !== 2) p.panning = true;
        }
        if (p && p.id === ev.pointerId && p.panning) {
            v.panX -= ev.clientX - p.lx;
            v.panY -= ev.clientY - p.ly;
            clampPan(v);
            v.canvas.style.cursor = "grabbing";
        }
        if (p && p.id === ev.pointerId) { p.lx = ev.clientX; p.ly = ev.clientY; }
    }

    function onWheel(ev) {
        if (!game.view?.e || maxZoom(game.view) <= 1.001) return;
        ev.preventDefault(); // la rueda sobre el tablero hace zoom (no mueve la página)
        const [px, py] = localPos(ev);
        setZoom(game.view, (game.view.zoom || 1) * Math.exp(-ev.deltaY * 0.0018), px, py);
    }

    function onPointerUp(ev) {
        touches.delete(ev.pointerId);
        if (pinch) {
            if (touches.size < 2) pinch = null;
            game.pointer = null;
            return;
        }
        if (game.view) game.view.canvas.style.cursor = "";
        const p = game.pointer;
        game.pointer = null;
        clearTimeout(game.longTimer);
        game.view.pressed = -1;
        if (!p || p.id !== ev.pointerId || p.used) return;
        const [px, py] = localPos(ev);
        const i = cellAt(game.view, px, py);
        if (i !== p.i || i < 0) return;
        if (p.button === 2) doFlag(i);
        else if (p.button === 1) doReveal(i);
        else if (p.button === 0) {
            if (game.flagMode && game.e.st[i] !== 1) doFlag(i);
            else doReveal(i);
        }
    }

    function onPointerLeave() {
        game.view.hover = -1;
    }

    // ---------------------------------------------------------------- bucle
    function loop(now) {
        game.rafId = requestAnimationFrame(loop);
        const dt = game.last ? Math.min(0.05, (now - game.last) / 1000) : 0.016;
        game.last = now;
        if (game.view) { stepTile(game.view, dt); renderView(game.view, now, dt); }
        if (game.rivalView && game.rivalView.e && online.slot) { stepTile(game.rivalView, dt); renderView(game.rivalView, now, dt); }
        if (game.fxCtx && arenaIsFs()) {
            const w = game.fxCanvas.width, h = game.fxCanvas.height;
            game.fxCtx.clearRect(0, 0, w, h);
            if (window.escenarios && game.e) window.escenarios.drawWeather(game.fxCtx, w, h, game.fxWeather, game.view.scene || 0, now, game.view.sun);
        }
    }

    // ---------------------------------------------------------------- pantalla completa
    const arenaIsFs = () => !!game.arena && (document.fullscreenElement === game.arena || game.pseudoFs);

    function sizeFx() {
        if (!game.fxCanvas) return;
        game.fxCanvas.width = Math.max(1, Math.floor(window.innerWidth / 2));
        game.fxCanvas.height = Math.max(1, Math.floor(window.innerHeight / 2));
        game.fxCtx = game.fxCanvas.getContext("2d");
    }

    function onFsChange() {
        if (!game.arena) return;
        const on = arenaIsFs();
        if (on) game.arena.setAttribute("data-fs", game.pseudoFs ? "pseudo" : "native");
        else game.arena.removeAttribute("data-fs");
        document.documentElement.classList.toggle("tennis-fs-lock", on);
        game.dotNet?.invokeMethodAsync("OnBuscaminasFullscreen", on).catch(() => {});
        setTimeout(() => { relayout(); sizeFx(); }, 60);
    }

    async function toggleFs() {
        if (!game.arena) return;
        if (arenaIsFs()) {
            if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { } }
            game.pseudoFs = false;
            onFsChange();
            return;
        }
        if (game.arena.requestFullscreen) {
            try { await game.arena.requestFullscreen({ navigationUI: "hide" }); return; } catch { }
        }
        game.pseudoFs = true;
        onFsChange();
    }

    function onDocClick(ev) {
        const zb = ev.target?.closest?.("[data-bm-zoom]");
        if (zb && game.view) {
            ev.preventDefault();
            const k = zb.getAttribute("data-bm-zoom");
            if (k === "in") setZoom(game.view, (game.view.zoom || 1) * 1.35);
            else if (k === "out") setZoom(game.view, (game.view.zoom || 1) / 1.35);
            else resetZoom(game.view);
            return;
        }
        if (ev.target?.closest?.("[data-bm-fs]")) {
            ev.preventDefault();
            ev.target.closest("button")?.blur();
            toggleFs();
        }
    }

    function onKey(ev) {
        const tag = ev.target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if ((ev.key === "f" || ev.key === "F") && !ev.repeat) toggleFs();
        else if ((ev.key === "+" || ev.key === "=") && game.view) setZoom(game.view, (game.view.zoom || 1) * 1.35);
        else if ((ev.key === "-" || ev.key === "_") && game.view) setZoom(game.view, (game.view.zoom || 1) / 1.35);
        else if (ev.key === "0" && game.view) resetZoom(game.view);
        else if (ev.key === "Escape" && game.pseudoFs) toggleFs();
    }

    function relayout() {
        if (game.view?.e) layoutView(game.view);
        if (game.rivalView?.e) layoutView(game.rivalView);
    }

    // ================================================================== ONLINE
    const SESSION_KEY = "buscaminas_online_sesion";
    const MATCH_KEY = "buscaminas_partida_online";
    const ss = {
        get(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch { return null; } },
        set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { } },
        del(k) { try { sessionStorage.removeItem(k); } catch { } }
    };

    function osend(method, ...args) {
        const c = online.connection;
        if (!c || c.state !== "Connected") return;
        c.send(method, ...args).catch(() => {});
    }

    function onlineReset() {
        clearTimeout(online.countdownTimer);
        online.slot = online.code = online.token = null;
        online.playing = false;
        online.partida = 0;
        online.rivalProgress = 0;
        if (game.rivalView) { game.rivalView.e = null; game.rivalView.mask = null; }
    }

    async function connect() {
        if (online.connection && online.connection.state === "Connected") return online.connection;
        if (!window.signalR) throw new Error("SignalR");
        const conn = new window.signalR.HubConnectionBuilder()
            .withUrl("/hubs/buscaminas")
            .withAutomaticReconnect([0, 700, 1500, 3000, 5000])
            .configureLogging(window.signalR.LogLevel.Warning)
            .build();
        conn.serverTimeoutInMilliseconds = 12000;
        conn.keepAliveIntervalInMilliseconds = 4000;
        conn.on("Sala", (info) => notify("sala", JSON.stringify(info)));
        conn.on("Comienza", (m) => onlineStart(m, false));
        conn.on("Rival", (m) => applyRival(m));
        conn.on("Fin", (m) => onlineFinish(m));
        conn.on("RivalSalio", (m) => notify("rival_salio", m));
        conn.on("SalaCerrada", (m) => { endSession(); notify("sala_cerrada", m); });
        conn.onreconnecting(() => { if (online.slot) notify("reconectando"); });
        conn.onreconnected(async () => {
            if (!online.code || !online.token) return;
            try {
                const r = await conn.invoke("Reconectar", online.code, online.token);
                if (r && r.ok) { notify("reconectado"); onlineAfterAction(); }
                else { endSession(); notify("sala_cerrada", (r && r.error) || "La sala ya no existe."); }
            } catch { endSession(); notify("desconectado"); }
        });
        conn.onclose(() => {
            if (online.connection !== conn) return;
            online.connection = null;
            if (online.slot) { endSession(); notify("desconectado"); }
        });
        await conn.start();
        online.connection = conn;
        return conn;
    }

    function endSession() {
        onlineReset();
        ss.del(SESSION_KEY);
        ss.del(MATCH_KEY);
        if (game.view) newGame(game.diff);
    }

    function beginSession(r) {
        onlineReset();
        online.code = r.codigo;
        online.slot = r.slot;
        online.token = r.token;
        ss.set(SESSION_KEY, { code: online.code, token: online.token });
        newGame(game.diff);
    }

    async function leave() {
        const c = online.connection;
        onlineReset();
        ss.del(SESSION_KEY);
        ss.del(MATCH_KEY);
        online.connection = null;
        if (game.view) newGame(game.diff);
        if (c) {
            try { await c.invoke("SalirSala"); } catch { }
            try { await c.stop(); } catch { }
        }
    }

    const pub = (r) => ({ ok: !!(r && r.ok), error: (r && r.error) || null, codigo: (r && r.codigo) || null, slot: (r && r.slot) || 0 });

    // Crea el tablero de la partida (idéntico para los dos: misma semilla y misma salida)
    function buildMatchEngine(m) {
        const e = createEngine(m.dificultad);
        const start = Math.max(0, Math.min(e.total - 1, m.inicio | 0));
        generate(e, start, mulberry32(m.semilla || 1));
        return { e, start };
    }

    function onlineStart(m, restoring) {
        if (!online.slot || !m) return;
        clearTimeout(online.countdownTimer);
        online.partida = m.partida;
        online.playing = false;
        online.rivalProgress = 0;
        game.diff = DIFFS[m.dificultad] ? m.dificultad : game.diff;

        const { e, start } = buildMatchEngine(m);
        game.e = e;
        viewSetEngine(game.view, e);
        applyScene(game.view, 0);
        game.view.tile = game.view.tileTarget;

        // Tablero del rival: misma forma, se pinta con su máscara
        const re = createEngine(m.dificultad);
        game.rivalView.mask = new Uint8Array(re.total);
        viewSetEngine(game.rivalView, re);
        applyScene(game.rivalView, 0);
        game.rivalView.tile = game.rivalView.tileTarget;

        ss.set(MATCH_KEY, { code: online.code, partida: m.partida, semilla: m.semilla, inicio: start, dificultad: m.dificultad, abiertas: null, banderas: null, startedAt: 0 });
        updateLabels();
        notifyState(true);

        const go = () => {
            online.playing = true;
            const res = reveal(e, start, nowMs());
            sfx.go();
            const saved = ss.get(MATCH_KEY);
            if (saved) { saved.startedAt = e.startedAt; ss.set(MATCH_KEY, saved); }
            afterAction(res, start, "start");
        };
        if (restoring) return;
        notify("cuenta", String(m.cuentaMs || 3000));
        let left = Math.ceil((m.cuentaMs || 3000) / 1000);
        const tick = () => {
            if (online.partida !== m.partida) return;
            if (left <= 0) { go(); return; }
            sfx.tick();
            left--;
            online.countdownTimer = setTimeout(tick, 1000);
        };
        tick();
    }

    function onlineAfterAction() {
        const e = game.e;
        if (!online.slot || !e || !online.partida) return;
        const k = encodeMask(e, 1);
        const saved = ss.get(MATCH_KEY);
        if (saved && saved.partida === online.partida) {
            saved.abiertas = k;
            saved.banderas = encodeMask(e, 2);
            saved.startedAt = e.startedAt;
            ss.set(MATCH_KEY, saved);
        }
        osend("Progreso", { m: online.partida, o: e.opened, f: e.flags, p: Math.round(progressOf(e) * 1000) / 10, k });
        if (online.playing && (e.status === "won" || e.status === "lost")) {
            online.playing = false;
            osend("Resultado", online.partida, e.status === "won" ? "gano" : "mina", Math.max(0, e.endedAt - e.startedAt));
        }
    }

    function applyRival(m) {
        if (!online.slot || !m || m.m !== online.partida || !game.rivalView.e) return;
        const rv = game.rivalView;
        const now = performance.now();
        const mask = decodeMask(m.k, rv.e.total);
        for (let i = 0; i < mask.length; i++) {
            if (mask[i] && !rv.mask[i]) rv.revealAt[i] = now;
        }
        rv.mask = mask;
        online.rivalProgress = (m.p || 0) / 100;
        applyScene(rv, online.rivalProgress);
    }

    function onlineFinish(m) {
        if (!online.slot || !m) return;
        clearTimeout(online.countdownTimer);
        online.playing = false;
        const e = game.e;
        if (e && e.status === "playing") e.endedAt = nowMs(); // el reloj se para
        ss.del(MATCH_KEY);
        if (m.ganador === online.slot && e && e.status !== "won") sfx.win();
        updateLabels();
        notifyState(true);
        notify("fin", JSON.stringify(m));
    }

    // Tras recargar en plena partida: rehace el tablero y sigue donde ibas
    function tryRestoreMatch(r) {
        const saved = ss.get(MATCH_KEY);
        if (!saved || saved.code !== r.codigo || saved.partida !== r.partida || !saved.startedAt) return false;
        onlineStart({ partida: saved.partida, semilla: saved.semilla, inicio: saved.inicio, dificultad: saved.dificultad }, true);
        const e = game.e;
        const open = decodeMask(saved.abiertas, e.total);
        const flags = decodeMask(saved.banderas, e.total);
        for (let i = 0; i < e.total; i++) {
            if (open[i] && !e.mine[i]) { e.st[i] = 1; e.opened++; }
            else if (flags[i]) { e.st[i] = 2; e.flags++; }
        }
        e.status = "playing";
        e.startedAt = saved.startedAt;
        online.playing = true;
        applyScene(game.view, progressOf(e));
        game.view.tile = game.view.tileTarget;
        updateLabels();
        notifyState(true);
        onlineAfterAction();
        return true;
    }

    // ================================================================== API PÚBLICA (página)
    window.buscaminas = {
        init(canvas, frame, area, rivalCanvas, rivalFrame, rivalArea, arena, dotNet, diffKey) {
            this.dispose();
            game.dotNet = dotNet;
            game.arena = arena || null;
            const fixed = () => arenaIsFs();
            const maxH = () => Math.min(window.innerHeight * 0.72, 760);
            game.view = createView(canvas, frame, area, { fixedHeight: fixed, maxH, weatherDensity: 0.8 });
            game.rivalView = rivalCanvas ? createView(rivalCanvas, rivalFrame, rivalArea, { fixedHeight: fixed, maxH, weatherDensity: 0.6 }) : null;
            game.fxCanvas = arena?.querySelector("[data-bm-fx]") || null;
            game.fxWeather = window.escenarios ? window.escenarios.makeWeather(1.5) : null;
            sizeFx();
            try { muted = localStorage.getItem("culebrita_muted") === "true"; } catch { }

            canvas.addEventListener("pointerdown", onPointerDown);
            canvas.addEventListener("pointermove", onPointerMove);
            canvas.addEventListener("pointerup", onPointerUp);
            canvas.addEventListener("pointercancel", onPointerUp);
            canvas.addEventListener("pointerleave", onPointerLeave);
            canvas.addEventListener("contextmenu", e => e.preventDefault());
            canvas.addEventListener("wheel", onWheel, { passive: false });
            document.addEventListener("click", onDocClick, true);
            document.addEventListener("fullscreenchange", onFsChange);
            window.addEventListener("keydown", onKey);
            window.addEventListener("resize", relayout);
            window.addEventListener("resize", sizeFx);
            game.resizeObs = new ResizeObserver(() => relayout());
            if (area) game.resizeObs.observe(area);
            if (rivalArea) game.resizeObs.observe(rivalArea);

            newGame(diffKey);
            game.clockTimer = setInterval(updateLabels, 250);
            // La fuente pixel puede tardar: se vuelve a pintar al cargar
            document.fonts?.load?.('16px "Press Start 2P"').catch(() => {});
            game.last = 0;
            game.rafId = requestAnimationFrame(loop);
        },

        newGame(diffKey) {
            if (online.slot) return;
            newGame(diffKey);
        },

        setFlagMode(on) { game.flagMode = !!on; },
        setMuted(on) { muted = !!on; },

        // ---- Online ----
        async onlineCreate(name, playerId) {
            await leave();
            try { await connect(); } catch { return pub({ error: "No se pudo conectar con el servidor." }); }
            const r = await online.connection.invoke("CrearSala", name || "", playerId || "");
            if (r && r.ok) beginSession(r);
            return pub(r);
        },
        async onlineJoin(code, name, playerId) {
            await leave();
            try { await connect(); } catch { return pub({ error: "No se pudo conectar con el servidor." }); }
            const r = await online.connection.invoke("UnirseSala", code || "", name || "", playerId || "");
            if (r && r.ok) beginSession(r);
            else { const c = online.connection; online.connection = null; try { await c?.stop(); } catch { } }
            return pub(r);
        },
        async onlineResume() {
            const saved = ss.get(SESSION_KEY);
            if (!saved) return null;
            try {
                await connect();
                const r = await online.connection.invoke("Reconectar", saved.code, saved.token);
                if (r && r.ok) {
                    onlineReset();
                    online.code = r.codigo; online.slot = r.slot; online.token = r.token;
                    ss.set(SESSION_KEY, { code: online.code, token: online.token });
                    if (r.estado === "jugando") {
                        // Si no se puede rehacer el tablero, cuenta como derrota (recarga)
                        if (!tryRestoreMatch(r)) {
                            newGame(game.diff);
                            osend("Resultado", r.partida, "recarga", 0);
                        }
                    } else {
                        newGame(game.diff);
                    }
                    return pub(r);
                }
            } catch { }
            ss.del(SESSION_KEY);
            const c = online.connection; online.connection = null;
            try { await c?.stop(); } catch { }
            return null;
        },
        async onlineLeave() { await leave(); },
        onlineReady(v) { osend("Listo", !!v); },
        onlineConfigure(diffKey) { osend("Configurar", diffKey); },

        debugInfo() {
            const e = game.e;
            if (!e) return null;
            return { diff: e.key, status: e.status, opened: e.opened, flags: e.flags, mines: e.mines, total: e.total, generated: e.generated, progress: progressOf(e), online: online.slot, playing: online.playing, partida: online.partida, cell: game.view?.cell, transposed: game.view?.transposed };
        },

        // Solo para pruebas: localStorage.buscaminas_debug = "1"
        _debug() {
            try { if (localStorage.getItem("buscaminas_debug") !== "1") return null; } catch { return null; }
            const e = game.e, v = game.view;
            if (!e || !v) return null;
            const r = v.canvas.getBoundingClientRect();
            const point = (i) => { const [x, y] = cellRect(v, i); return [r.left + x + viewCell(v) / 2, r.top + y + viewCell(v) / 2]; };
            return { mines: Array.from(e.mine), st: Array.from(e.st), point, total: e.total };
        },

        dispose() {
            if (game.rafId) cancelAnimationFrame(game.rafId);
            game.rafId = null;
            clearInterval(game.clockTimer);
            clearTimeout(game.longTimer);
            const cv = game.view?.canvas;
            if (cv) {
                cv.removeEventListener("pointerdown", onPointerDown);
                cv.removeEventListener("pointermove", onPointerMove);
                cv.removeEventListener("pointerup", onPointerUp);
                cv.removeEventListener("pointercancel", onPointerUp);
                cv.removeEventListener("pointerleave", onPointerLeave);
                cv.removeEventListener("wheel", onWheel);
            }
            document.removeEventListener("click", onDocClick, true);
            document.removeEventListener("fullscreenchange", onFsChange);
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("resize", relayout);
            window.removeEventListener("resize", sizeFx);
            game.resizeObs?.disconnect();
            if (arenaIsFs()) {
                if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                document.documentElement.classList.remove("tennis-fs-lock");
            }
            game.pseudoFs = false;
            if (online.connection || online.slot) leave();
            game.view = game.rivalView = game.e = null;
            game.dotNet = null;
            game.arena = null;
        }
    };

    // ================================================================== DEMO DEL INICIO
    // Una "IA" que juega sola un 9x9 usando deducciones simples.
    const hero = { view: null, e: null, rafId: null, last: 0, nextAt: 0, restartAt: 0, obs: null };

    function heroNew() {
        hero.e = createEngine("Facil");
        viewSetEngine(hero.view, hero.e);
        applyScene(hero.view, 0);
        hero.view.tile = hero.view.tileTarget;
        hero.restartAt = 0;
    }

    function heroStep(now) {
        const e = hero.e;
        if (e.status === "won" || e.status === "lost") {
            if (!hero.restartAt) hero.restartAt = now + 1800;
            else if (now > hero.restartAt) heroNew();
            return;
        }
        const t = Date.now();
        if (!e.generated) {
            const res = reveal(e, Math.floor(e.total / 2), t);
            for (const o of res.opened) hero.view.revealAt[o.i] = now + o.d * REVEAL_STEP_MS;
            applyScene(hero.view, progressOf(e));
            return;
        }
        // Deducciones: números con todas sus minas marcadas → abrir; ocultas == faltantes → bandera
        for (let i = 0; i < e.total; i++) {
            if (e.st[i] !== 1 || e.adj[i] === 0) continue;
            const hidden = [], flags = [];
            forNeighbors(e, i, n => { if (e.st[n] === 0) hidden.push(n); else if (e.st[n] === 2) flags.push(n); });
            if (!hidden.length) continue;
            if (flags.length === e.adj[i]) {
                const res = reveal(e, hidden[0], t);
                for (const o of res.opened) hero.view.revealAt[o.i] = now + o.d * REVEAL_STEP_MS;
                applyScene(hero.view, progressOf(e));
                if (e.status === "won") confetti(hero.view);
                return;
            }
            if (hidden.length + flags.length === e.adj[i]) {
                toggleFlag(e, hidden[0]);
                return;
            }
        }
        // Sin deducción: abre una oculta al azar (a veces explota, como un humano)
        const hidden = [];
        for (let i = 0; i < e.total; i++) if (e.st[i] === 0) hidden.push(i);
        const pick = hidden[Math.floor(Math.random() * hidden.length)];
        const res = reveal(e, pick, t);
        for (const o of res.opened) hero.view.revealAt[o.i] = now + o.d * REVEAL_STEP_MS;
        if (e.status === "lost") { hero.view.revealAt[e.exploded] = now; hero.view.shake = 0.7; burst(hero.view, e.exploded, ["#f97316", "#facc15", "#ef4444"], 30, 1.2); }
        applyScene(hero.view, progressOf(e));
    }

    function heroSyncScene() {
        const a = hero.view?.area;
        if (a && a.dataset.scene !== String(hero.view.scene || 0)) a.dataset.scene = String(hero.view.scene || 0);
    }

    function heroLoop(now) {
        hero.rafId = requestAnimationFrame(heroLoop);
        if (!hero.visible) { hero.last = now; return; } // fuera de pantalla: no dibuja
        const dt = hero.last ? Math.min(0.05, (now - hero.last) / 1000) : 0.016;
        hero.last = now;
        if (now >= hero.nextAt) { hero.nextAt = now + 240; heroStep(now); }
        heroSyncScene();
        stepTile(hero.view, dt);
        renderView(hero.view, now, dt);
    }

    window.buscaminasHero = {
        init(canvas, frame, area) {
            this.dispose();
            hero.view = createView(canvas, frame, area, { fixedHeight: () => true, weatherDensity: 0.6 });
            heroNew();
            hero.obs = new ResizeObserver(() => layoutView(hero.view));
            hero.obs.observe(area);
            hero.visible = true;
            hero.io = new IntersectionObserver(([en]) => { hero.visible = en.isIntersecting; });
            hero.io.observe(area);
            hero.last = 0;
            hero.rafId = requestAnimationFrame(heroLoop);
        },
        dispose() {
            if (hero.rafId) cancelAnimationFrame(hero.rafId);
            hero.rafId = null;
            hero.obs?.disconnect();
            hero.io?.disconnect();
            hero.view = hero.e = null;
        }
    };
})();
