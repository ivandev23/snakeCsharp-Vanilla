// Fondo pixel art animado para el tenis en pantalla completa.
// Cambia según la superficie (grass | clay | hard) y el clima (day | sunset | lluvia).
// Se dibuja a baja resolución (180 px de alto) y el CSS lo escala con image-rendering: pixelated.
(() => {
    // =====================================================================
    //  ATARDECER DE 8 COLORES ("Tarde Otoño" del tenis)
    //  Cada color dura SUNSET_SEG_MS; el último 25 % del tramo se funde con el siguiente.
    //  Lo usan el fondo de pantalla completa y la cancha (tennisGame.js).
    // =====================================================================
    const SUNSET_COLORS = ["#D9AE35", "#36C5D9", "#8B55B5", "#E98A32", "#54A85B", "#F2D447", "#4169D8", "#E98ACB"]
        .map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    const SUNSET_SEG_MS = 15000;

    const mixRgb = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const rgba = (c, a = 1) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;
    const WHITE = [255, 255, 255];
    const BLACK = [0, 0, 0];

    function sunsetColor(ms) {
        const pos = (ms / SUNSET_SEG_MS) % SUNSET_COLORS.length;
        const i = Math.floor(pos);
        const frac = pos - i;
        const blend = frac < 0.75 ? 0 : (frac - 0.75) / 0.25;
        const k = blend * blend * (3 - 2 * blend); // suave
        return mixRgb(SUNSET_COLORS[i], SUNSET_COLORS[(i + 1) % SUNSET_COLORS.length], k);
    }

    window.tennisSunset = {
        color: sunsetColor,
        mix: mixRgb,
        rgba,
        light: (c, t) => mixRgb(c, WHITE, t),
        dark: (c, t) => mixRgb(c, BLACK, t)
    };

    const H = 180;

    const SKY = {
        day: ["#1d6fe8", "#3f9ff5", "#8fd3ff", "#d7f0ff"],
        sunset: ["#2b1244", "#6b1f4f", "#b8344a", "#e8743a", "#fbbf24"],
        lluvia: ["#111827", "#1f2937", "#334155", "#475569"]
    };
    const HILLS = {
        day: ["#7cc3a0", "#4f9e6c", "#2f7a4c"],
        sunset: ["#8a3b55", "#6d2a3f", "#4a1d2e"],
        lluvia: ["#3a5257", "#2b4045", "#1d2f33"]
    };
    const FOLIAGE = {
        day: ["#15803d", "#16a34a", "#22c55e", "#86efac"],
        sunset: ["#9a3412", "#c2410c", "#f97316", "#fdba74"],
        lluvia: ["#0b3b36", "#115e59", "#0f766e", "#2dd4bf"]
    };
    const TRUNK = { day: "#6b4226", sunset: "#4a2617", lluvia: "#2e2620" };
    const COURT = {
        grass: { a: "#2f7d47", b: "#378d52", out: "#1d5230", line: "#f4f7f2" },
        clay: { a: "#c75832", b: "#bc502c", out: "#9c4024", line: "#faf3eb" },
        hard: { a: "#25579e", b: "#204e8f", out: "#19696b", line: "#f2f7ff" }
    };
    const MUSHROOM = { day: "#ef4444", sunset: "#f59e0b", lluvia: "#a855f7" };

    let canvas = null, ctx = null, rafId = null;
    let W = 320;
    let court = "grass", tod = "day";
    let staticLayer = null;
    let particles = [];
    let clouds = [];
    let lastFrame = 0;
    let SCALE = 3;
    let flash = 0, nextFlash = 6;
    let t = 0;

    // ---------- utilidades ----------
    function rng(seed) {
        return () => {
            seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
            let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
            return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
        };
    }

    function disc(c, cx, cy, r, color) {
        c.fillStyle = color;
        for (let y = -r; y <= r; y++) {
            const w = Math.floor(Math.sqrt(r * r - y * y));
            c.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
        }
    }

    function band(c, colors, y0, y1) {
        const n = colors.length;
        const h = (y1 - y0) / n;
        colors.forEach((col, i) => {
            c.fillStyle = col;
            c.fillRect(0, Math.floor(y0 + i * h), W, Math.ceil(h) + 1);
        });
        // Bordes "dither" entre franjas para el look 16-bit
        for (let i = 1; i < n; i++) {
            const y = Math.floor(y0 + i * h);
            c.fillStyle = colors[i - 1];
            for (let x = (i % 2); x < W; x += 2) c.fillRect(x, y, 1, 1);
        }
    }

    // ---------- capa estática ----------
    function buildStatic() {
        const off = document.createElement("canvas");
        off.width = W;
        off.height = H;
        const c = off.getContext("2d");
        const r = rng(court.length * 97 + tod.length * 13 + W);
        const horizon = Math.round(H * 0.56);

        // Cielo
        band(c, SKY[tod], 0, horizon);

        // Colinas lejanas (tres capas con siluetas suaves)
        HILLS[tod].forEach((col, layer) => {
            c.fillStyle = col;
            const base = horizon - 30 + layer * 9;
            const amp = 10 - layer * 2;
            const freq = 0.018 + layer * 0.011;
            const phase = r() * 10;
            for (let x = 0; x < W; x++) {
                const y = Math.round(base - Math.abs(Math.sin(x * freq + phase)) * amp - Math.sin(x * freq * 2.7) * 2);
                c.fillRect(x, y, 1, horizon - y + 1);
            }
        });

        // Línea de árboles en el horizonte
        const fol = FOLIAGE[tod];
        for (let x = -4; x < W + 4; x += 5 + Math.floor(r() * 4)) {
            const h = 6 + Math.floor(r() * 7);
            disc(c, x, horizon - h, 4 + Math.floor(r() * 2), fol[Math.floor(r() * 2)]);
            c.fillStyle = fol[0];
            c.fillRect(x - 3, horizon - h, 7, h);
        }

        // Pista en perspectiva (suelo)
        const k = COURT[court];
        c.fillStyle = k.out;
        c.fillRect(0, horizon, W, H - horizon);
        const rows = 9;
        let y = horizon;
        for (let i = 0; i < rows; i++) {
            const h = Math.max(2, Math.round(2 + i * 1.9));
            c.fillStyle = i % 2 ? k.a : k.b;
            const inset = Math.round((rows - i) * W * 0.018);
            c.fillRect(inset, y, W - inset * 2, h);
            y += h;
            if (y >= H) break;
        }
        // Líneas blancas que convergen al centro del horizonte
        c.fillStyle = k.line;
        const vx = W / 2;
        [-0.95, -0.62, 0.62, 0.95].forEach((s) => {
            for (let yy = horizon + 2; yy < H; yy++) {
                const tt = (yy - horizon) / (H - horizon);
                const x = Math.round(vx + s * tt * W * 0.75);
                c.fillRect(x, yy, 1, 1);
            }
        });
        c.fillRect(0, Math.round(horizon + (H - horizon) * 0.55), W, 1);

        // Árboles grandes a la izquierda (primer plano)
        bigTree(c, Math.round(W * 0.05), H + 10, 34, r);
        bigTree(c, Math.round(W * 0.15), H + 16, 26, r);
        bigTree(c, Math.round(W * 0.95), H + 18, 30, r);

        // Arbustos y setas
        for (let i = 0; i < 7; i++) {
            const bx = i < 4 ? r() * W * 0.22 : W - r() * W * 0.2;
            disc(c, bx, H - 4, 6 + Math.floor(r() * 4), fol[1]);
            disc(c, bx - 2, H - 6, 4, fol[2]);
        }
        mushroom(c, Math.round(W * 0.09), H - 7, r);
        mushroom(c, Math.round(W * 0.2), H - 4, r);
        mushroom(c, Math.round(W * 0.88), H - 5, r);

        // Raqueta apoyada a la derecha
        racket(c, Math.round(W * 0.83), H - 10);

        // Lluvia: oscurece todo un poco
        if (tod === "lluvia") {
            c.fillStyle = "rgba(15, 23, 42, 0.25)";
            c.fillRect(0, 0, W, H);
        }
        return off;
    }

    function bigTree(c, x, baseY, size, r) {
        const fol = FOLIAGE[tod];
        c.fillStyle = TRUNK[tod];
        c.fillRect(x - 3, baseY - size * 3, 7, size * 3);
        c.fillStyle = "rgba(0,0,0,0.25)";
        c.fillRect(x + 2, baseY - size * 3, 2, size * 3);
        const cy = baseY - size * 3;
        for (let i = 0; i < 9; i++) {
            const ox = (r() - 0.5) * size * 1.6;
            const oy = (r() - 0.6) * size * 1.2;
            disc(c, x + ox, cy + oy, Math.round(size * (0.35 + r() * 0.3)), fol[i % 3]);
        }
        for (let i = 0; i < 6; i++) {
            disc(c, x + (r() - 0.6) * size, cy + (r() - 0.9) * size * 0.8, 2, fol[3]);
        }
    }

    function mushroom(c, x, y, r) {
        c.fillStyle = "#f1e7d0";
        c.fillRect(x - 1, y - 4, 3, 5);
        const col = MUSHROOM[tod];
        disc(c, x, y - 5, 4, col);
        c.fillStyle = "rgba(0,0,0,0.2)";
        c.fillRect(x - 4, y - 4, 9, 1);
        c.fillStyle = "#ffffff";
        c.fillRect(x - 2, y - 7, 1, 1);
        c.fillRect(x + 1, y - 6, 1, 1);
        if (r() > 0.5) c.fillRect(x + 2, y - 8, 1, 1);
    }

    function racket(c, x, y) {
        c.save();
        c.translate(x, y);
        c.rotate(-0.35);
        c.fillStyle = "#3f2a1d";
        c.fillRect(-1, -2, 3, 14);
        c.strokeStyle = "#dc2626";
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(0, -11, 7, 10, 0, 0, Math.PI * 2);
        c.stroke();
        c.strokeStyle = "rgba(255,255,255,0.6)";
        c.lineWidth = 0.6;
        for (let i = -5; i <= 5; i += 2.5) {
            c.beginPath(); c.moveTo(i, -19); c.lineTo(i, -3); c.stroke();
            c.beginPath(); c.moveTo(-6, -11 + i); c.lineTo(6, -11 + i); c.stroke();
        }
        c.restore();
    }

    // ---------- capa animada ----------
    function initDynamic() {
        const r = rng(W * 7 + tod.length);
        clouds = Array.from({ length: tod === "lluvia" ? 9 : 6 }, () => ({
            x: r() * W, y: 6 + r() * H * 0.3, s: 1 + Math.floor(r() * 2), v: 2 + r() * 4
        }));
        const count = tod === "lluvia" ? 140 : tod === "sunset" ? 40 : 26;
        particles = Array.from({ length: count }, () => newParticle(r, true));
    }

    function newParticle(r, anywhere) {
        const rnd = r || Math.random;
        if (tod === "lluvia") {
            return { x: rnd() * (W + 40) - 20, y: anywhere ? rnd() * H : -10, vx: -25, vy: 190 + rnd() * 90, len: 4 + rnd() * 5 };
        }
        if (tod === "sunset") {
            return { x: rnd() * W, y: anywhere ? rnd() * H : -6, vx: -8 - rnd() * 10, vy: 12 + rnd() * 14, ph: rnd() * 6, shade: rnd() * 0.6 - 0.3 };
        }
        return { x: rnd() * W, y: anywhere ? rnd() * H : H + 4, vx: 2 - rnd() * 4, vy: -4 - rnd() * 6, ph: rnd() * 6 };
    }

    // Disco sin redondear (para lo que se mueve: así no avanza a saltos de "píxel grande")
    function discSoft(c, cx, cy, r, color) {
        c.fillStyle = color;
        c.beginPath();
        c.arc(cx, cy, r, 0, Math.PI * 2);
        c.fill();
    }

    function cloud(c, x, y, s, top, shade) {
        c.fillStyle = shade;
        c.fillRect(x - 9 * s, y + 2 * s, 18 * s, 3 * s);
        c.fillStyle = top;
        c.fillRect(x - 8 * s, y, 16 * s, 3 * s);
        c.fillRect(x - 5 * s, y - 2 * s, 9 * s, 2 * s);
        c.fillRect(x - 1 * s, y - 3 * s, 4 * s, 1 * s);
    }

    function frame(now) {
        rafId = requestAnimationFrame(frame);
        if (!ctx) return;
        // 60 fps y movimiento por tiempo real (dt): nada de saltos
        const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0.016;
        lastFrame = now;
        t += dt;

        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(staticLayer, 0, 0);

        // Sol / luna de fondo
        if (tod === "day") {
            const pulse = 1 + Math.sin(t * 1.5) * 0.5;
            ctx.fillStyle = "rgba(255, 244, 179, 0.25)";
            discSoft(ctx, W * 0.24, 24, 13 + pulse, "rgba(255, 244, 179, 0.25)");
            disc(ctx, W * 0.24, 24, 9, "#fff1a6");
            disc(ctx, W * 0.24 - 2, 22, 5, "#fffbe0");
        } else if (tod === "sunset") {
            const sc = sunsetColor(now);
            discSoft(ctx, W * 0.72, H * 0.5, 20, rgba(mixRgb(sc, WHITE, 0.3), 0.35));
            discSoft(ctx, W * 0.72, H * 0.5, 15, rgba(sc));
            discSoft(ctx, W * 0.72, H * 0.5 - 2, 11, rgba(mixRgb(sc, WHITE, 0.4)));
        }

        // Nubes
        const sunC = tod === "sunset" ? sunsetColor(now) : null;
        const cTop = tod === "day" ? "#ffffff" : tod === "sunset" ? rgba(mixRgb(sunC, WHITE, 0.55)) : "#64748b";
        const cShade = tod === "day" ? "#cfe9ff" : tod === "sunset" ? rgba(mixRgb(sunC, BLACK, 0.35)) : "#3b4a5e";
        for (const cl of clouds) {
            cl.x += cl.v * dt;
            if (cl.x - 20 * cl.s > W) cl.x = -20 * cl.s;
            cloud(ctx, cl.x, cl.y, cl.s, cTop, cShade);
        }

        // Pelota gigante flotando en la esquina superior derecha (como en el póster)
        const bx = W - 22, by = 22 + Math.sin(t * 1.6) * 4;
        discSoft(ctx, bx, by, 15, "rgba(198, 233, 74, 0.18)");
        discSoft(ctx, bx, by, 12.5, "#171322");
        discSoft(ctx, bx, by, 11.2, "#c6e94a");
        discSoft(ctx, bx - 3, by - 4, 4, "#e7f9a4");
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(bx - 13, by, 10, -0.9, 0.9);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx + 13, by, 10, Math.PI - 0.9, Math.PI + 0.9);
        ctx.stroke();

        // Partículas según el clima
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (tod === "lluvia") {
                ctx.fillStyle = "rgba(186, 212, 255, 0.55)";
                ctx.fillRect(p.x, p.y, 0.7, p.len);
                if (p.y > H) {
                    ctx.fillStyle = "rgba(186, 212, 255, 0.7)";
                    ctx.fillRect(p.x - 1, H - 2, 3, 0.7);
                    particles[i] = newParticle(null, false);
                }
            } else if (tod === "sunset") {
                p.ph += dt * 3;
                ctx.fillStyle = rgba(p.shade >= 0 ? mixRgb(sunC, WHITE, p.shade) : mixRgb(sunC, BLACK, -p.shade));
                const sx = p.x + Math.sin(p.ph) * 3;
                ctx.save();
                ctx.translate(sx, p.y);
                ctx.rotate(Math.sin(p.ph * 0.7) * 0.9);
                ctx.fillRect(-1, -0.5, 2, 1);
                ctx.fillRect(0, 0.5, 1, 1);
                ctx.restore();
                if (p.y > H + 4 || p.x < -6) particles[i] = newParticle(null, false);
            } else {
                p.ph += dt * 4;
                const a = 0.35 + Math.sin(p.ph) * 0.3;
                ctx.fillStyle = `rgba(255, 250, 200, ${a.toFixed(2)})`;
                discSoft(ctx, p.x, p.y, 0.6, ctx.fillStyle);
                if (p.y < -4) particles[i] = newParticle(null, false);
            }
        }

        // Relámpagos en lluvia
        if (tod === "lluvia") {
            nextFlash -= dt;
            if (nextFlash <= 0) {
                flash = 0.35;
                nextFlash = 7 + Math.random() * 8;
            }
            if (flash > 0) {
                ctx.fillStyle = `rgba(226, 232, 255, ${(flash * 0.9).toFixed(2)})`;
                ctx.fillRect(0, 0, W, H);
                flash = Math.max(0, flash - dt);
            }
        }

        if (tod === "sunset") {
            ctx.save();
            ctx.globalCompositeOperation = "color";
            ctx.fillStyle = rgba(sunC, 0.6);
            ctx.fillRect(0, 0, W, H * 0.56);
            ctx.globalCompositeOperation = "soft-light";
            ctx.fillStyle = rgba(sunC, 0.45);
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
        }

        // Viñeta suave para que el centro destaque
        const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.7);
        g.addColorStop(0, "rgba(0,0,0,0)");
        g.addColorStop(1, "rgba(0,0,0,0.45)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
    }

    function resize() {
        if (!canvas) return;
        const aspect = Math.max(1, (window.innerWidth || 16) / (window.innerHeight || 9));
        W = Math.round(H * aspect);
        // Resolución interna ~ la de la pantalla (máx. 4x): el pixel art se escala nítido
        // y las partículas se mueven en sub-píxeles
        SCALE = Math.max(2, Math.min(4, Math.round((window.innerHeight || 720) * (window.devicePixelRatio || 1) / H / 1.5)));
        canvas.width = W * SCALE;
        canvas.height = H * SCALE;
        ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        staticLayer = buildStatic();
        initDynamic();
    }

    window.tennisBackdrop = {
        start(canvasEl, newCourt, newTod) {
            if (!canvasEl) return;
            canvas = canvasEl;
            court = COURT[newCourt] ? newCourt : "grass";
            tod = SKY[newTod] ? newTod : "day";
            resize();
            window.addEventListener("resize", resize);
            if (rafId === null) {
                lastFrame = 0;
                rafId = requestAnimationFrame(frame);
            }
        },

        setTheme(newCourt, newTod) {
            const c = COURT[newCourt] ? newCourt : court;
            const d = SKY[newTod] ? newTod : tod;
            if (c === court && d === tod) return;
            court = c;
            tod = d;
            if (canvas) resize();
        },

        stop() {
            if (rafId !== null) cancelAnimationFrame(rafId);
            rafId = null;
            window.removeEventListener("resize", resize);
            canvas = null;
            ctx = null;
        }
    };
})();
