// =====================================================================
//  ESCENARIOS COMPARTIDOS (Culebrita y Buscaminas)
//  Clima por escenario dibujado en canvas a 60 fps reales (los fondos SVG son estáticos):
//  0 Bosque Verde: motas + rayos · 1 Bosque Lluvia: lluvia + relámpagos
//  2 Bosque Invierno: nieve + aurora · 3 Bosque Otoño: atardecer de 8 colores + hojas
// =====================================================================
(() => {
    const OTONO_COLORES = ["#D9AE35", "#36C5D9", "#8B55B5", "#E98A32", "#54A85B", "#F2D447", "#4169D8", "#E98ACB"]
        .map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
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
    function drawWeather(c, width, height, w, scene, now, sunTarget = null) {
        const dt = w.last ? Math.min(0.05, Math.max(0, (now - w.last) / 1000)) : 0;
        w.last = now;
        if (scene !== w.scene) resetWeather(w, scene);
        const unit = Math.min(width, height) / 400; // tamaño relativo de las partículas
        const t = now / 1000;

        // Color del atardecer: se acerca suavemente al del tramo actual (≈1 s de transición)
        if (scene === 3) {
            const target = sunTarget || OTONO_COLORES[0];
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

    window.escenarios = {
        OTONO_COLORES,
        makeWeather,
        drawWeather,
        mix3,
        rgbaOf
    };
})();
