(() => {
    const W = 320;
    const H = 220;
    const PIXEL_SCALE = 2;
    let renderScale = PIXEL_SCALE; // la demo del inicio dibuja a 1x (pixel art escalado por CSS)
    const GRAVITY = 380;
    const NET_HEIGHT = 11;

    const COURTS = {
        grass: {
            name: "Césped",
            outer: "#1d5230",
            stripeA: "#2f7d47",
            stripeB: "#378d52",
            line: "#f4f7f2",
            wall: "#143822",
            netColor: "#e6ece8"
        },
        clay: {
            name: "Arcilla",
            outer: "#9c4024",
            stripeA: "#c75832",
            stripeB: "#bc502c",
            line: "#faf3eb",
            wall: "#692817",
            netColor: "#f2ece4"
        },
        hard: {
            name: "Pista Dura",
            outer: "#19696b",
            stripeA: "#25579e",
            stripeB: "#204e8f",
            line: "#f2f7ff",
            wall: "#15223d",
            netColor: "#e8eef7"
        }
    };

    // Generador de torso/cabeza pixel-art anime chibi (pre-rasterizados a 64x68 px; las piernas se animan aparte en Canvas2D)
    function buildAnimeGirlUpper(cfg) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 86">
          <g>
            <!-- Pantaloneta deportiva blanca -->
            <g stroke="#171322" stroke-width="2.2" stroke-linejoin="round">
              <path d="M 27 72 L 53 72 L 56 83 L 42 83 L 40 78 L 38 83 L 24 83 Z" fill="#f8fafc"/>
              <path d="M 26 80 L 38 80 M 42 80 L 54 80" stroke="#cbd5e1" stroke-width="1.5"/>
            </g>
            <!-- Camisa deportiva de tenis (azul o roja con cuello y franjas blancas) -->
            <g stroke="#171322" stroke-width="2.2" stroke-linejoin="round">
              <path d="M 26 57 L 19 65 L 24 68 L 28 63 L 28 73 L 52 73 L 52 63 L 56 68 L 61 65 L 54 57 Z" fill="${cfg.shirt}"/>
              <path d="M 28 64 C 35 67, 45 67, 52 64 L 52 72 L 28 72 Z" fill="${cfg.shirtDark}" opacity="0.45" stroke="none"/>
              <!-- Brazos -->
              <path d="M 20 66 C 17 70, 17 74, 20 75 C 23 75, 24 71, 24 68 Z" fill="#ffe4da"/>
              <path d="M 60 66 C 63 70, 63 74, 60 75 C 57 75, 56 71, 56 68 Z" fill="#ffe4da"/>
              <!-- Cuello deportivo V y rayitas blancas -->
              ${cfg.backView
                ? `<path d="M 33 56 Q 40 60, 47 56" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
                   <path d="M 21 63 L 25 58 M 59 63 L 55 58" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>`
                : `<path d="M 33 56 L 40 64 L 47 56" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>
                   <path d="M 21 63 L 25 58 M 59 63 L 55 58" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>`
              }
            </g>
            <!-- Cabeza y cabello corto anime bob -->
            <g>
              ${cfg.backView
                ? `<!-- Vista trasera de espaldas mirando hacia la cancha -->
                   <rect x="36" y="51" width="8" height="7" fill="#ffe4da" stroke="#171322" stroke-width="1.8"/>
                   <path d="M 19 36 C 17 48, 20 56, 26 57 L 31 53 L 35 58 L 40 54 L 45 58 L 49 53 L 54 57 C 60 56, 63 48, 61 36 C 61 17, 52 10, 40 10 C 28 10, 19 17, 19 36 Z"
                         fill="${cfg.hair}" stroke="#171322" stroke-width="2.4" stroke-linejoin="round"/>
                   <path d="M 26 24 Q 40 18, 54 24" fill="none" stroke="${cfg.hairShine}" stroke-width="2.8" stroke-linecap="round" opacity="0.82"/>
                   <path d="M 29 42 C 33 49, 36 52, 38 54 M 51 42 C 47 49, 44 52, 42 54" fill="none" stroke="${cfg.hairShine}" stroke-width="1.3" stroke-linecap="round" opacity="0.45"/>
                   <rect x="21" y="21" width="38" height="4.2" rx="2" fill="${cfg.band}" stroke="#171322" stroke-width="1.5"/>
                   <circle cx="52" cy="25" r="2.8" fill="${cfg.clip}" stroke="#171322" stroke-width="1.3"/>`
                : `<!-- Cabello trasero corto bob -->
                   <path d="M 19 36 C 17 49, 20 58, 28 60 L 52 60 C 60 58, 63 49, 61 36 C 61 17, 52 10, 40 10 C 28 10, 19 17, 19 36 Z"
                         fill="${cfg.hair}" stroke="#171322" stroke-width="2.4" stroke-linejoin="round"/>
                   <!-- Cuello -->
                   <rect x="36" y="52" width="8" height="7" fill="#ffe4da" stroke="#171322" stroke-width="1.8"/>
                   <!-- Rostro anime bonito -->
                   <path d="M 23 34 C 23 47, 30 55, 40 57 C 50 55, 57 47, 57 34 C 57 19, 49 14, 40 14 C 31 14, 23 19, 23 34 Z"
                         fill="#ffe8df" stroke="#171322" stroke-width="2.3" stroke-linejoin="round"/>
                   <!-- Rubor anime -->
                   <ellipse cx="29" cy="45" rx="4.2" ry="2.2" fill="#ff85a1" opacity="0.6"/>
                   <ellipse cx="51" cy="45" rx="4.2" ry="2.2" fill="#ff85a1" opacity="0.6"/>
                   <!-- Sonrisa dulce -->
                   <path d="M 37 49 Q 40 52, 43 49" fill="none" stroke="#7a3b46" stroke-width="1.7" stroke-linecap="round"/>
                   <!-- Ojos grandes anime con iris, pestañas y brillos -->
                   <g>
                     <ellipse cx="31.5" cy="39" rx="4.5" ry="5.2" fill="#ffffff"/>
                     <ellipse cx="32" cy="39.5" rx="3.5" ry="4.3" fill="${cfg.iris}"/>
                     <ellipse cx="32" cy="39.8" rx="1.6" ry="2.4" fill="#171322"/>
                     <circle cx="30.2" cy="37.4" r="1.7" fill="#ffffff"/>
                     <circle cx="33.5" cy="41.8" r="0.8" fill="#ffffff"/>
                     <path d="M 26.2 38.5 C 28 33.2, 35 33.2, 36.8 38.5" fill="none" stroke="#171322" stroke-width="2.5" stroke-linecap="round"/>
                     <path d="M 26.2 38.5 L 24.5 36.8" fill="none" stroke="#171322" stroke-width="1.7" stroke-linecap="round"/>
                   </g>
                   <g>
                     <ellipse cx="48.5" cy="39" rx="4.5" ry="5.2" fill="#ffffff"/>
                     <ellipse cx="48" cy="39.5" rx="3.5" ry="4.3" fill="${cfg.iris}"/>
                     <ellipse cx="48" cy="39.8" rx="1.6" ry="2.4" fill="#171322"/>
                     <circle cx="46.2" cy="37.4" r="1.7" fill="#ffffff"/>
                     <circle cx="49.5" cy="41.8" r="0.8" fill="#ffffff"/>
                     <path d="M 43.2 38.5 C 45 33.2, 52 33.2, 53.8 38.5" fill="none" stroke="#171322" stroke-width="2.5" stroke-linecap="round"/>
                     <path d="M 53.8 38.5 L 55.5 36.8" fill="none" stroke="#171322" stroke-width="1.7" stroke-linecap="round"/>
                   </g>
                   <!-- Flequillo y mechones cortos bob enmarcando el rostro -->
                   <path d="M 20 35
                            C 19 18, 29 10, 40 10
                            C 51 10, 61 18, 60 35
                            C 61 45, 59 53, 55 57
                            C 53 50, 54 42, 55 34
                            C 52 29, 49 25, 46 22
                            C 45 28, 43 32, 41 34
                            C 40 29, 39 25, 38 22
                            C 35 28, 33 32, 31 34
                            C 30 29, 29 25, 27 23
                            C 25 32, 26 45, 25 57
                            C 21 53, 19 45, 20 35 Z"
                         fill="${cfg.hair}" stroke="#171322" stroke-width="2.2" stroke-linejoin="round"/>
                   <!-- Brillo anime en el cabello -->
                   <path d="M 26 22 Q 40 17, 54 22" fill="none" stroke="${cfg.hairShine}" stroke-width="2.8" stroke-linecap="round" opacity="0.8"/>
                   <!-- Cinta deportiva / hebilla -->
                   <rect x="23" y="18" width="34" height="4.2" rx="2" fill="${cfg.band}" stroke="#171322" stroke-width="1.5"/>
                   <circle cx="52" cy="24" r="3" fill="${cfg.clip}" stroke="#171322" stroke-width="1.3"/>`
              }
            </g>
          </g>
        </svg>`;

        const off = document.createElement("canvas");
        off.width = 64;
        off.height = 68;
        const octx = off.getContext("2d");
        octx.imageSmoothingEnabled = false;

        const img = new Image();
        img.onload = () => {
            octx.clearRect(0, 0, 64, 68);
            octx.imageSmoothingEnabled = false;
            octx.drawImage(img, 0, 0, 64, 68);
        };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        return off;
    }

    // P1 (abajo): De espaldas mirando la cancha, cabello corto negro, camisa deportiva azul, pantaloneta blanca
    const GIRL_P1_UPPER = buildAnimeGirlUpper({
        backView: true,
        hair: "#1a1d2e",
        hairShine: "#6377a8",
        iris: "#2563eb",
        shirt: "#2563eb",
        shirtDark: "#1e3a8a",
        band: "#f8fafc",
        clip: "#60a5fa"
    });

    // P2 (arriba): De frente, cabello corto rosado, camisa deportiva roja, pantaloneta blanca
    const GIRL_P2_UPPER = buildAnimeGirlUpper({
        backView: false,
        hair: "#f472b6",
        hairShine: "#fce7f3",
        iris: "#db2777",
        shirt: "#dc2626",
        shirtDark: "#7f1d1d",
        band: "#f8fafc",
        clip: "#fde047"
    });

    function buildRacketSprite(frameColor, accentColor) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 44">
          <!-- Rejilla de cuerdas -->
          <ellipse cx="18" cy="13" rx="8.5" ry="10.5" fill="rgba(241, 245, 249, 0.35)"/>
          <g stroke="#e2e8f0" stroke-width="0.9">
            <line x1="13" y1="4" x2="13" y2="22"/>
            <line x1="16" y1="3" x2="16" y2="23"/>
            <line x1="20" y1="3" x2="20" y2="23"/>
            <line x1="23" y1="4" x2="23" y2="22"/>
            <line x1="10" y1="8" x2="26" y2="8"/>
            <line x1="9.5" y1="12" x2="26.5" y2="12"/>
            <line x1="9.5" y1="16" x2="26.5" y2="16"/>
            <line x1="11" y1="20" x2="25" y2="20"/>
          </g>
          <!-- Cuello en V de la raqueta (throat) -->
          <path d="M 13 22 L 16.5 31 M 23 22 L 19.5 31" stroke="#171322" stroke-width="4.2" stroke-linecap="round"/>
          <path d="M 13 22 L 16.5 31 M 23 22 L 19.5 31" stroke="${frameColor}" stroke-width="2.2" stroke-linecap="round"/>
          <!-- Aro ovalado deportivo -->
          <ellipse cx="18" cy="13" rx="9" ry="11" fill="none" stroke="#171322" stroke-width="4.4"/>
          <ellipse cx="18" cy="13" rx="9" ry="11" fill="none" stroke="${frameColor}" stroke-width="2.4"/>
          <path d="M 11 7 A 9 11 0 0 1 25 7" fill="none" stroke="${accentColor}" stroke-width="1.6" stroke-linecap="round"/>
          <!-- Mango / Grip -->
          <rect x="15.8" y="30" width="4.4" height="11" rx="1.6" fill="#f8fafc" stroke="#171322" stroke-width="1.8"/>
          <line x1="16" y1="33" x2="20" y2="34.5" stroke="#94a3b8" stroke-width="1.1"/>
          <line x1="16" y1="36.5" x2="20" y2="38" stroke="#94a3b8" stroke-width="1.1"/>
          <rect x="15.2" y="39.5" width="5.6" height="2.4" rx="1" fill="${frameColor}" stroke="#171322" stroke-width="1.4"/>
        </svg>`;

        const off = document.createElement("canvas");
        off.width = 36;
        off.height = 44;
        const octx = off.getContext("2d");
        octx.imageSmoothingEnabled = false;

        const img = new Image();
        img.onload = () => {
            octx.clearRect(0, 0, 36, 44);
            octx.imageSmoothingEnabled = false;
            octx.drawImage(img, 0, 0, 36, 44);
        };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        return off;
    }

    const RACKET_P1 = buildRacketSprite("#2563eb", "#93c5fd");
    const RACKET_P2 = buildRacketSprite("#dc2626", "#fde047");

    // Estado interno
    let canvas = null;
    let ctx = null;
    let dotNetRef = null;

    // Bloquear click derecho, selección y copiado en toda la página
    const blockInteractions = (e) => {
        // Deja escribir/pegar en campos de texto (p. ej. el código de sala online)
        const tag = e.target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
    };

    // Tras hacer clic en un botón se le quita el foco: así Espacio/Enter no lo vuelven a pulsar
    // (p. ej. "Reiniciar partido") mientras juegas con el teclado.
    const blurClickedButton = (e) => {
        const btn = e.target?.closest?.("button");
        if (btn) setTimeout(() => btn.blur(), 0);
    };
    let rafId = null;
    let lastTime = 0;

    let audioCtx = null;
    let masterGain = null;
    let sfxBus = null;
    let musicBus = null;
    let crowdGain = null;
    let crowdSource = null;
    let crowdBuffer = null;
    let noiseBuffer = null;
    let musicTimer = null;
    let musicStep = 0;
    let musicRunning = false;
    let muted = false;
    let visibilityBound = false;
    let matchCounter = 0;
    let lastTimerSyncSec = -1;
    let demoMode = false;
    let heroVisible = true;
    let heroIo = null;
    let p1DemoServeDelay = 0.55;

    const keys = new Set();
    const touchState = { dx: 0, dy: 0, swing: false, smash: false };
    const cursorAim = { active: false, x: 0, y: -0.72 };

    // Estado del multijugador online (ver sección MULTIJUGADOR ONLINE más abajo)
    const online = {
        connection: null,
        slot: null,          // 1 (anfitrión, abajo en el mundo) | 2 (invitado) | null
        code: null,
        token: null,
        room: null,
        seq: -1,
        actionId: 0,
        pred: null,          // golpe propio predicho esperando confirmación
        predictedIds: new Set(),
        opT: null,           // última posición conocida del rival
        paused: null,
        frozen: false,
        rtt: 0.08,
        pingTimer: null,
        sendTimer: 0,
        hudSig: "",
        lastBounceAt: 0,
        names: null,
        pendingRoom: null,
        // Suavizado visual: la pelota se dibuja en (simulada + offset) y el offset se desvanece,
        // así las correcciones del servidor nunca la hacen "teletransportarse".
        ballOff: { x: 0, y: 0, z: 0 },
        ballTau: 0.06
    };
    const isOnline = () => config.mode === "online" && online.slot !== null;
    // Apuntado con cursor: contra la CPU y en online (cada quien con su ratón)
    const usesCursorAim = () => config.mode !== "pvp";

    let config = {
        mode: "cpu",        // "cpu" | "pvp" | "online"
        difficulty: "normal", // "easy" | "normal" | "pro"
        court: "grass",     // "grass" | "clay" | "hard"
        timeOfDay: "day",   // "day" | "sunset"
        gamesToWin: 3,
        jugador1Name: "P1"
    };

    const autumnLeaves = Array.from({ length: 18 }, (_, i) => ({
        x: (i * 23) % W,
        y: (i * 19) % H,
        vx: -14 - (i % 4) * 5,
        vy: 14 + (i % 3) * 6,
        phase: i * 0.9,
        color: ["#f97316", "#ef4444", "#facc15", "#fb923c", "#e11d48"][i % 5]
    }));

    const rainDrops = Array.from({ length: 44 }, (_, i) => ({
        x: (i * 29) % W,
        y: (i * 17) % H,
        vy: 160 + (i % 6) * 45,
        length: 7 + (i % 5) * 5,
        alpha: 0.4 + (i % 4) * 0.15
    }));

    // Música de fondo (archivos MP3)
    let bgMusic = null;
    let rainMusic = null;

    let state = null;

    function buildNoiseBuffers(ac) {
        if (!noiseBuffer) {
            const len = Math.floor(ac.sampleRate * 0.5);
            noiseBuffer = ac.createBuffer(1, len, ac.sampleRate);
            const d = noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        }
        if (!crowdBuffer) {
            // 4 segundos de murmullo cálido de estadio (ruido rosa suavizado con crossfade)
            const len = Math.floor(ac.sampleRate * 4);
            crowdBuffer = ac.createBuffer(1, len, ac.sampleRate);
            const d = crowdBuffer.getChannelData(0);
            let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
            for (let i = 0; i < len; i++) {
                const w = Math.random() * 2 - 1;
                b0 = 0.99886 * b0 + w * 0.0555179;
                b1 = 0.99332 * b1 + w * 0.0750759;
                b2 = 0.96900 * b2 + w * 0.1538520;
                b3 = 0.86650 * b3 + w * 0.3104856;
                b4 = 0.55000 * b4 + w * 0.5329522;
                b5 = -0.7616 * b5 - w * 0.0168980;
                const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.095;
                b6 = w * 0.115926;
                d[i] = Math.max(-1, Math.min(1, pink));
            }
            const fade = Math.floor(ac.sampleRate * 0.08);
            for (let i = 0; i < fade; i++) {
                const r = i / fade;
                d[i] *= r;
                d[len - 1 - i] *= r;
            }
        }
    }

    function ensureAudio() {
        if (demoMode) return null;
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;

        if (!audioCtx) {
            audioCtx = new Ctor();

            masterGain = audioCtx.createGain();
            masterGain.gain.value = (muted || document.hidden) ? 0 : 0.88;
            masterGain.connect(audioCtx.destination);

            sfxBus = audioCtx.createBiquadFilter();
            sfxBus.type = "lowpass";
            sfxBus.frequency.value = 5400;
            sfxBus.connect(masterGain);

            // Bus cálido de piano con eco ligero estilo sala Nintendo
            const musicFilter = audioCtx.createBiquadFilter();
            musicFilter.type = "lowpass";
            musicFilter.frequency.value = 2900;

            musicBus = audioCtx.createGain();
            musicBus.gain.value = 0.34;
            musicBus.connect(musicFilter);
            musicFilter.connect(masterGain);

            const delay = audioCtx.createDelay(1.0);
            delay.delayTime.value = 0.24;
            const fb = audioCtx.createGain();
            fb.gain.value = 0.2;
            const wet = audioCtx.createGain();
            wet.gain.value = 0.22;
            musicFilter.connect(delay);
            delay.connect(fb);
            fb.connect(delay);
            delay.connect(wet);
            wet.connect(masterGain);

            // Bus de audiencia de estadio en vivo
            buildNoiseBuffers(audioCtx);
            crowdGain = audioCtx.createGain();
            crowdGain.gain.value = 0.065;

            const crowdHP = audioCtx.createBiquadFilter();
            crowdHP.type = "highpass";
            crowdHP.frequency.value = 210;

            const crowdLP = audioCtx.createBiquadFilter();
            crowdLP.type = "lowpass";
            crowdLP.frequency.value = 1480;

            crowdGain.connect(crowdHP);
            crowdHP.connect(crowdLP);
            crowdLP.connect(masterGain);
        }

        if (audioCtx.state === "suspended" && !muted) {
            audioCtx.resume().catch(() => {});
        }

        startCrowdAmbience();
        setMusicMode();
        return audioCtx;
    }

    function startCrowdAmbience() {
        if (!audioCtx || !crowdGain || crowdSource || muted || document.hidden) return;
        buildNoiseBuffers(audioCtx);
        crowdSource = audioCtx.createBufferSource();
        crowdSource.buffer = crowdBuffer;
        crowdSource.loop = true;
        crowdSource.connect(crowdGain);
        crowdSource.start();
    }

    function stopCrowdAmbience() {
        if (crowdSource) {
            try { crowdSource.stop(); } catch {}
            crowdSource.disconnect();
            crowdSource = null;
        }
    }

    function swellCrowd(strength = 0.24, holdMs = 1100) {
        if (!audioCtx || !crowdGain || muted) return;
        const now = audioCtx.currentTime;
        crowdGain.gain.cancelScheduledValues(now);
        crowdGain.gain.setTargetAtTime(strength, now, 0.08);
        crowdGain.gain.setTargetAtTime(0.065, now + holdMs / 1000, 0.35);

        // Pequeños aplausos dispersos del público
        const claps = strength > 0.28 ? 8 : 5;
        for (let i = 0; i < claps; i++) {
            const delayMs = 60 + i * 75 + Math.random() * 45;
            setTimeout(() => playNoiseBurst(0.032, 1600 + Math.random() * 900, 0.035), delayMs);
        }
    }

    function playNoiseBurst(duration, centerFreq, gainVal = 0.06, q = 1.6) {
        if (!audioCtx || !sfxBus || muted) return;
        buildNoiseBuffers(audioCtx);
        const now = audioCtx.currentTime;
        const src = audioCtx.createBufferSource();
        src.buffer = noiseBuffer;

        const filter = audioCtx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = centerFreq;
        filter.Q.value = q;

        const g = audioCtx.createGain();
        g.gain.setValueAtTime(gainVal, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + duration);

        src.connect(filter);
        filter.connect(g);
        g.connect(sfxBus);
        src.start(now);
        src.stop(now + duration);
    }

    function playPianoNote(freq, duration = 0.6, velocity = 0.14, whenOffset = 0, bus = musicBus) {
        if (!audioCtx || !bus || muted) return;
        const t = audioCtx.currentTime + whenOffset;

        const mainOsc = audioCtx.createOscillator();
        const overOsc = audioCtx.createOscillator();
        const mainGain = audioCtx.createGain();
        const overGain = audioCtx.createGain();

        // Cuerpo cálido de piano + armónico brillante estilo Wii/Nintendo
        mainOsc.type = "triangle";
        mainOsc.frequency.setValueAtTime(freq, t);

        overOsc.type = "sine";
        overOsc.frequency.setValueAtTime(freq * 2, t);

        mainGain.gain.setValueAtTime(0.0001, t);
        mainGain.gain.linearRampToValueAtTime(velocity, t + 0.01);
        mainGain.gain.exponentialRampToValueAtTime(0.0008, t + duration);

        overGain.gain.setValueAtTime(0.0001, t);
        overGain.gain.linearRampToValueAtTime(velocity * 0.32, t + 0.006);
        overGain.gain.exponentialRampToValueAtTime(0.0005, t + duration * 0.55);

        mainOsc.connect(mainGain);
        overOsc.connect(overGain);
        mainGain.connect(bus);
        overGain.connect(bus);

        mainOsc.start(t);
        overOsc.start(t);
        mainOsc.stop(t + duration + 0.02);
        overOsc.stop(t + duration + 0.02);
    }

    function setMusicMode() {
        if (muted || document.hidden) return;

        const isRain = config.timeOfDay === "lluvia";

        if (!bgMusic) {
            bgMusic = new Audio("/music/tenis/sinlluviayotño.mp3");
            bgMusic.loop = true;
            bgMusic.volume = 0.4;
        }
        if (isRain && !rainMusic) {
            rainMusic = new Audio("/music/tenis/conlluvia.mp3");
            rainMusic.loop = true;
            rainMusic.volume = 0.4;
        }

        if (isRain) {
            bgMusic.pause();
            bgMusic.currentTime = 0;
            rainMusic.play().catch(() => {});
        } else {
            if (rainMusic) {
                rainMusic.pause();
                rainMusic.currentTime = 0;
            }
            bgMusic.play().catch(() => {});
        }
    }

    function stopAllMusic() {
        if (bgMusic) {
            bgMusic.pause();
            bgMusic.currentTime = 0;
        }
        if (rainMusic) {
            rainMusic.pause();
            rainMusic.currentTime = 0;
        }
    }

    function sfxToss() {
        const ac = ensureAudio();
        if (!ac || muted) return;
        playPianoNote(523.25, 0.18, 0.12, 0, sfxBus);
        playPianoNote(783.99, 0.22, 0.12, 0.055, sfxBus);
    }

    function sfxHit(isSmash = false) {
        const ac = ensureAudio();
        if (!ac || !sfxBus || muted) return;
        const now = ac.currentTime;

        // Golpe de raqueta Wii limpio: cuerpo + estallido de cuerda
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(isSmash ? 310 : 250, now);
        osc.frequency.exponentialRampToValueAtTime(isSmash ? 110 : 120, now + 0.085);
        g.gain.setValueAtTime(isSmash ? 0.22 : 0.16, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(g);
        g.connect(sfxBus);
        osc.start(now);
        osc.stop(now + 0.095);

        playNoiseBurst(isSmash ? 0.08 : 0.055, isSmash ? 1500 : 1150, isSmash ? 0.13 : 0.085, 1.8);

        if (isSmash) {
            playPianoNote(1046.5, 0.25, 0.11, 0, sfxBus);
            playPianoNote(1318.5, 0.28, 0.1, 0.035, sfxBus);
        }
    }

    function sfxBounce() {
        const ac = ensureAudio();
        if (!ac || !sfxBus || muted) return;
        const now = ac.currentTime;
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(145, now + 0.06);
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(g);
        g.connect(sfxBus);
        osc.start(now);
        osc.stop(now + 0.07);
    }

    function sfxNet() {
        const ac = ensureAudio();
        if (!ac || !sfxBus || muted) return;
        const now = ac.currentTime;
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(145, now);
        osc.frequency.exponentialRampToValueAtTime(72, now + 0.12);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(g);
        g.connect(sfxBus);
        osc.start(now);
        osc.stop(now + 0.14);
        playNoiseBurst(0.09, 620, 0.07, 1.2);
    }

    function playWhistleBlast(startOffset, duration) {
        if (!audioCtx || !sfxBus || muted) return;
        const t = audioCtx.currentTime + startOffset;

        // Silbato de árbitro con doble tono agudo + trino de bolita (LFO a 36 Hz)
        const oscA = audioCtx.createOscillator();
        const oscB = audioCtx.createOscillator();
        const lfo = audioCtx.createOscillator();
        const lfoGain = audioCtx.createGain();
        const env = audioCtx.createGain();

        oscA.type = "sine";
        oscB.type = "sine";
        oscA.frequency.setValueAtTime(2740, t);
        oscB.frequency.setValueAtTime(2890, t);

        lfo.type = "sine";
        lfo.frequency.setValueAtTime(36, t);
        lfoGain.gain.setValueAtTime(95, t);
        lfo.connect(lfoGain);
        lfoGain.connect(oscA.frequency);
        lfoGain.connect(oscB.frequency);

        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.09, t + 0.018);
        env.gain.setValueAtTime(0.085, t + Math.max(0.02, duration - 0.04));
        env.gain.exponentialRampToValueAtTime(0.0008, t + duration);

        oscA.connect(env);
        oscB.connect(env);
        env.connect(sfxBus);

        lfo.start(t);
        oscA.start(t);
        oscB.start(t);
        lfo.stop(t + duration + 0.02);
        oscA.stop(t + duration + 0.02);
        oscB.stop(t + duration + 0.02);

        // Aire del silbato
        setTimeout(() => playNoiseBurst(duration * 0.85, 3100, 0.022, 3.0), startOffset * 1000);
    }

    function sfxWhistle(isDouble = false) {
        const ac = ensureAudio();
        if (!ac || muted) return;
        if (isDouble) {
            playWhistleBlast(0, 0.13);
            playWhistleBlast(0.18, 0.28);
        } else {
            playWhistleBlast(0, 0.24);
        }
    }

    function sfxPoint(wonByP1, isGame = false) {
        sfxWhistle(isGame);
        swellCrowd(isGame ? 0.30 : 0.23, isGame ? 1500 : 1100);

        const notes = isGame
            ? (wonByP1 ? [523.25, 659.25, 783.99, 1046.50] : [392.00, 349.23, 329.63, 261.63])
            : (wonByP1 ? [587.33, 739.99, 880.00, 1174.66] : [440.00, 392.00, 329.63]);

        notes.forEach((f, idx) => {
            playPianoNote(f, 0.35, 0.15, 0.24 + idx * 0.08, sfxBus);
        });
    }

    function sfxVictory() {
        sfxWhistle(true);
        swellCrowd(0.34, 2400);
        const fanfare = [523.25, 659.25, 783.99, 1046.50, 1318.51];
        fanfare.forEach((f, idx) => {
            playPianoNote(f, 0.55, 0.17, 0.28 + idx * 0.095, sfxBus);
        });
    }

    function createInitialState() {
        matchCounter++;
        return {
            matchId: matchCounter,
            elapsedSeconds: 0,
            phase: "idle", // "idle" | "serve_wait" | "serve_toss" | "rally" | "point_pause" | "gameover"
            server: 1, // 1 o 2
            serveSide: 1, // +1 derecha (deuce), -1 izquierda (ad)
            p1: {
                x: 0.35, y: 0.92, vx: 0, vy: 0,
                swingTimer: 0, swingSide: 1, animTimer: 0,
                points: 0, games: 0, sets: 0
            },
            p2: {
                x: -0.35, y: -0.92, vx: 0, vy: 0,
                swingTimer: 0, swingSide: 1, animTimer: 0,
                points: 0, games: 0, sets: 0,
                aiCooldown: 0
            },
            ball: {
                x: 0.35, y: 0.88, z: 12,
                vx: 0, vy: 0, vz: 0,
                lastHitter: 0,
                bouncesOnSide: 0,
                trail: [],
                isSmash: false
            },
            particles: [],
            callout: null, // { text, color, timer }
            netWobble: 0,
            crowdJump: 0,
            pauseTimer: 0,
            winner: 0,
            cpuServeDelay: 0.75,
            cpuReactionTimer: 0,
            cpuAimError: 0,
            rallyHits: 0,
            secondServe: false // tras una falta: el siguiente es el segundo saque
        };
    }

    function formatPoint(pts, otherPts) {
        if (pts >= 3 && otherPts >= 3) {
            if (pts === otherPts) return "40";
            return pts > otherPts ? "VENT" : "40";
        }
        return ["0", "15", "30", "40"][Math.min(3, pts)];
    }

    function pushHud() {
        if (demoMode || !dotNetRef || !state) return;
        const p1Pts = formatPoint(state.p1.points, state.p2.points);
        const p2Pts = formatPoint(state.p2.points, state.p1.points);
        const isDeuce = state.p1.points >= 3 && state.p2.points >= 3 && state.p1.points === state.p2.points;

        dotNetRef.invokeMethodAsync("OnTennisStateChanged", {
            phase: state.phase,
            server: state.server,
            p1Points: isDeuce ? "DEUCE" : p1Pts,
            p2Points: isDeuce ? "DEUCE" : p2Pts,
            p1Games: state.p1.games,
            p2Games: state.p2.games,
            p1Sets: state.p1.sets,
            p2Sets: state.p2.sets,
            winner: state.winner,
            rallyHits: state.rallyHits,
            secondServe: !!state.secondServe,
            elapsedMs: Math.max(0, Math.round((state.elapsedSeconds || 0) * 1000)),
            matchId: state.matchId || 0
        }).catch(() => {});
    }

    function project(cx, cy, cz = 0) {
        const t = (cy + 1) * 0.5;
        const sy = 56 + t * 142;
        const halfW = 66 + t * 58;
        const sx = W * 0.5 + cx * halfW;
        return { x: sx, y: sy - cz, groundY: sy, scale: 0.64 + t * 0.42 };
    }

    function updateCursorFromClient(clientX, clientY) {
        if (!canvas || !usesCursorAim()) return;
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const mx = ((clientX - rect.left) / rect.width) * W;
        const my = ((clientY - rect.top) / rect.height) * H;
        const t = (my - 56) / 142;
        const cy = t * 2 - 1;
        const halfW = 66 + t * 58;
        const cx = (mx - W * 0.5) / halfW;

        cursorAim.x = Math.max(-0.76, Math.min(0.76, cx));
        cursorAim.y = Math.max(-0.98, Math.min(-0.14, cy));
        cursorAim.active = true;
    }

    function setCpuReaction() {
        if (!state) return;
        const diff = config.difficulty;
        state.cpuReactionTimer = diff === "easy" ? 0.36 : diff === "pro" ? 0.08 : 0.20;
        const errSpan = diff === "easy" ? 0.22 : diff === "pro" ? 0.03 : 0.11;
        state.cpuAimError = (Math.random() - 0.5) * errSpan;
    }

    function spawnDust(cx, cy, color = "#f8f4e8", count = 5) {
        const p = project(cx, cy, 0);
        for (let i = 0; i < count; i++) {
            state.particles.push({
                x: Math.round(p.x),
                y: Math.round(p.y),
                vx: (Math.random() - 0.5) * 45,
                vy: -12 - Math.random() * 28,
                life: 0.28 + Math.random() * 0.16,
                maxLife: 0.44,
                color
            });
        }
    }

    // ---------- Reglas del saque (como en el tenis real) ----------
    // El saque debe botar en el cuadro de saque CRUZADO del rival: entre la red y la línea de saque
    // (|y| <= 0.52) y entre la línea central y la lateral de individuales (|x| <= 0.76).
    // · Falla → "FALTA" y segundo saque. · Falla el segundo → "DOBLE FALTA" (punto al que resta).
    // · Toca la red y cae dentro → "LET": se repite ese saque sin contar falta.
    const SERVICE_LINE = 0.52;
    const SINGLES_LINE = 0.76;
    const LINE_TOL = 0.02;       // la línea es buena
    const NET_CORD = 2.6;        // margen sobre la cinta en el que la bola "roza" la red

    function inServiceBox(x, y, server, side) {
        const sx = server === 1 ? -side : side;  // cuadro cruzado
        const sy = server === 1 ? -1 : 1;
        const ax = x * sx, ay = y * sy;
        return ax >= -LINE_TOL && ax <= SINGLES_LINE + LINE_TOL && ay >= 0 && ay <= SERVICE_LINE + LINE_TOL;
    }

    function serveFault(reason) {
        const receiver = state.server === 1 ? 2 : 1;
        state.ball.dead = true;
        if (!state.secondServe) {
            state.secondServe = true;
            state.phase = "fault_pause";
            state.pauseTimer = 1.45;
            showCallout(`${reason}\nSEGUNDO SAQUE`, "#fde047", 1.45);
            sfxWhistle(false);
        } else {
            state.secondServe = false;
            awardPoint(receiver, "¡DOBLE FALTA!");
        }
        pushHud();
    }

    function serveLet() {
        state.ball.dead = true;
        state.phase = "fault_pause";
        state.pauseTimer = 1.25;
        showCallout(state.secondServe ? "¡LET!\nREPITE EL 2º SAQUE" : "¡LET!\nREPITE EL SAQUE", "#93c5fd", 1.25);
        sfxWhistle(false);
        pushHud();
    }

    // La bola, ya sin jugarse, rebota contra la red, el suelo y la valla hasta pararse
    function bounceOffNet(b, prevY) {
        b.y = prevY;
        b.vy = -b.vy * 0.18;
        b.vx *= 0.45;
        b.vz = Math.min(b.vz, 30);
        b.dead = true;
    }

    function deadBallStep(b, dt, silent) {
        let rest = Math.min(dt, 0.1);
        while (rest > 1e-6) {
            const h = Math.min(1 / 120, rest);
            rest -= h;
            const prevY = b.y;
            b.x += b.vx * h;
            b.y += b.vy * h;
            if (b.z > 0 || b.vz > 0) {
                b.z += b.vz * h;
                b.vz -= GRAVITY * h;
            }
            if (((prevY > 0 && b.y <= 0) || (prevY < 0 && b.y >= 0)) && Math.abs(b.x) <= 1.06 && b.z < NET_HEIGHT) {
                bounceOffNet(b, prevY);
            }
            if (b.z <= 0 && b.vz <= 0) {
                b.z = 0;
                const speed = Math.abs(b.vz);
                b.vz = speed * 0.58;
                if (b.vz < 28) b.vz = 0; // ya solo rueda
                if (!silent && speed > 60) {
                    sfxBounce();
                    spawnDust(b.x, b.y, "#faf5e6", 3);
                }
            }
            if (b.z <= 0 && b.vz === 0) {
                const k = Math.exp(-2.6 * h); // rozamiento al rodar
                b.vx *= k;
                b.vy *= k;
            }
            // Valla del fondo y laterales
            if (Math.abs(b.y) > 1.26) { b.y = Math.sign(b.y) * 1.26; b.vy = -b.vy * 0.3; }
            if (Math.abs(b.x) > 1.18) { b.x = Math.sign(b.x) * 1.18; b.vx = -b.vx * 0.3; }
        }
    }

    function showCallout(text, color = "#ffe66d", duration = 1.05) {
        state.callout = { text, color, timer: duration };
    }

    function setupServe() {
        const srv = state.server;
        const side = state.serveSide; // +1 derecha para P1, -1 izquierda
        state.p1.x = srv === 1 ? side * 0.34 : -side * 0.42;
        state.p1.y = 0.94;
        state.p2.x = srv === 2 ? -side * 0.34 : side * 0.42;
        state.p2.y = -0.94;

        const serverObj = srv === 1 ? state.p1 : state.p2;
        state.ball = {
            x: serverObj.x,
            y: serverObj.y + (srv === 1 ? -0.04 : 0.04),
            z: 13,
            vx: 0, vy: 0, vz: 0,
            lastHitter: 0,
            bouncesOnSide: 0,
            trail: [],
            isSmash: false,
            netCord: false,
            dead: false
        };
        state.phase = "serve_wait";
        state.cpuServeDelay = 0.65;
        p1DemoServeDelay = 0.55;
        state.rallyHits = 0;
        pushHud();
    }

    function startServeToss() {
        if (state.phase !== "serve_wait") return;
        state.phase = "serve_toss";
        state.ball.vz = 152;
        sfxToss();
    }

    function executeServe(playerNum, isSmash = false) {
        const serverObj = playerNum === 1 ? state.p1 : state.p2;
        const b = state.ball;
        const sweet = b.z >= 18 && b.z <= 36;
        const fast = isSmash || sweet;

        serverObj.swingTimer = 0.24;
        serverObj.swingSide = state.serveSide;

        // Apunta al cursor si está activo para P1, o al cuadro de saque cruzado
        let targetX = playerNum === 1 ? -state.serveSide * (0.35 + Math.random() * 0.22) : state.serveSide * (0.35 + Math.random() * 0.22);
        let targetY = playerNum === 1 ? -0.45 : 0.45;
        if (playerNum === 1 && usesCursorAim() && cursorAim.active) {
            targetX = cursorAim.x;
            targetY = Math.max(-0.92, Math.min(-0.22, cursorAim.y));
        }

        // La CPU y la demo arriesgan en el primer saque y van a lo seguro en el segundo
        const isCpu = demoMode || (playerNum === 2 && config.mode === "cpu");
        if (isCpu) {
            const diff = config.difficulty;
            const risk = state.secondServe
                ? (diff === "easy" ? 0.08 : diff === "pro" ? 0.02 : 0.05)
                : (diff === "easy" ? 0.26 : diff === "pro" ? 0.12 : 0.18);
            if (Math.random() < risk) {
                const dir = playerNum === 1 ? -1 : 1;
                if (Math.random() < 0.5) targetY = dir * (0.58 + Math.random() * 0.12); // larga
                else targetX = Math.sign(targetX || 1) * (0.8 + Math.random() * 0.1); // abierta
            }
        }

        const speedY = fast ? 2.45 : 1.88;
        const dirY = playerNum === 1 ? -1 : 1;
        const travelTime = Math.abs(targetY - b.y) / speedY;

        b.vx = (targetX - b.x) / travelTime;
        b.vy = dirY * speedY;
        b.vz = (0.5 * GRAVITY * travelTime * travelTime - b.z) / travelTime;
        b.lastHitter = playerNum;
        b.bouncesOnSide = 0;
        b.isSmash = fast;
        state.rallyHits = 1;
        state.phase = "rally";
        if (playerNum === 1) setCpuReaction();

        sfxHit(fast);
        spawnDust(b.x, b.y, fast ? "#ffe66d" : "#ffffff", 6);
        if (sweet && isSmash) {
            showCallout("¡SAQUE POTENTE!", "#ffe66d", 0.8);
        }
    }

    function awardPoint(winnerNum, reasonText) {
        if (state.phase === "point_pause" || state.phase === "gameover") return;
        state.secondServe = false;
        state.ball.dead = true;

        if (demoMode) {
            state.serveSide = -state.serveSide;
            if (Math.random() < 0.35) {
                state.server = state.server === 1 ? 2 : 1;
            }
            state.crowdJump = 0.7;
            state.phase = "point_pause";
            state.pauseTimer = 0.75;
            showCallout(reasonText || "¡PUNTO!", winnerNum === 1 ? "#6ee7b7" : "#fca5a5", 0.75);
            return;
        }

        const winner = winnerNum === 1 ? state.p1 : state.p2;
        const loser = winnerNum === 1 ? state.p2 : state.p1;
        winner.points++;
        state.crowdJump = 0.9;

        let gameWon = false;
        if (winner.points >= 4 && winner.points - loser.points >= 2) {
            gameWon = true;
            winner.games++;
            winner.points = 0;
            loser.points = 0;
            state.server = state.server === 1 ? 2 : 1;
            state.serveSide = 1;
        } else {
            state.serveSide = -state.serveSide;
        }

        const gamesNeeded = config.gamesToWin;
        let matchWon = false;
        if (gameWon && winner.games >= gamesNeeded && winner.games - loser.games >= 2) {
            winner.sets++;
            matchWon = true;
        } else if (gameWon && winner.games >= gamesNeeded + 1) {
            // Tie-break directo si llegan igualados al límite
            winner.sets++;
            matchWon = true;
        }

        if (matchWon) {
            state.phase = "gameover";
            state.winner = winnerNum;
            stopAllMusic();
            const p1Name = config.jugador1Name || "P1";
            showCallout(winnerNum === 1 ? `¡CAMPEÓN ${p1Name}!` : "¡FIN DEL SET!", "#ffe66d", 3.0);
            sfxVictory();
        } else {
            state.phase = "point_pause";
            state.pauseTimer = gameWon ? 1.55 : 1.15;
            const p1Name = config.jugador1Name || "P1";
            const p2Name = "P2";
            const winnerLabel = winnerNum === 1 ? p1Name : p2Name;
            const label = gameWon
                ? `¡JUEGO ${winnerLabel}!`
                : (reasonText || `¡PUNTO ${winnerLabel}!`);
            showCallout(label, winnerNum === 1 ? "#6ee7b7" : "#fca5a5", state.pauseTimer);
            sfxPoint(winnerNum === 1, gameWon);
        }

        pushHud();
    }

    function trySwing(playerNum, isSmash, aimX, aimY) {
        const player = playerNum === 1 ? state.p1 : state.p2;
        if (player.swingTimer > 0.08) return;

        if (state.phase === "serve_wait" && state.server === playerNum) {
            startServeToss();
            return;
        }
        if (state.phase === "serve_toss" && state.server === playerNum) {
            if (state.ball.z >= 10) {
                executeServe(playerNum, isSmash);
            }
            return;
        }
        if (state.phase !== "rally") return;

        player.swingTimer = 0.22;
        player.swingSide = state.ball.x >= player.x ? 1 : -1;

        const b = state.ball;
        // Solo golpea si la pelota viene hacia este lado o está cerca de su raqueta
        const onMySide = playerNum === 1 ? b.y > -0.15 : b.y < 0.15;
        const reachX = 0.25;
        const reachY = 0.26;
        if (!onMySide || Math.abs(b.x - player.x) > reachX || Math.abs(b.y - player.y) > reachY || b.z > 34) {
            return;
        }
        if (b.lastHitter === playerNum) return;
        if (state.rallyHits === 1 && b.bouncesOnSide === 0) return; // el saque no se puede volear: debe botar

        // Dirección objetivo: cursor para P1 en modo CPU, o teclado/toque
        let targetX = Math.max(-0.74, Math.min(0.74, aimX * 0.68 + (b.x - player.x) * 0.85));
        let targetY = playerNum === 1 ? -0.74 : 0.74;
        if (playerNum === 1 && usesCursorAim() && cursorAim.active) {
            targetX = cursorAim.x;
            targetY = cursorAim.y;
        } else {
            const depthBias = aimY; // -1 arriba (profundo para P1), +1 abajo (dejada)
            if ((playerNum === 1 && depthBias > 0.2) || (playerNum === 2 && depthBias < -0.2)) {
                targetY = playerNum === 1 ? -0.34 : 0.34; // Dejada suave
            } else if ((playerNum === 1 && depthBias < -0.2) || (playerNum === 2 && depthBias > 0.2)) {
                targetY = playerNum === 1 ? -0.88 : 0.88; // Tiro profundo a la línea
            }
        }

        const speedY = isSmash ? 2.68 : (Math.abs(targetY) < 0.45 ? 1.48 : 2.02);
        const dirY = playerNum === 1 ? -1 : 1;
        const travelTime = Math.max(0.28, Math.abs(targetY - b.y) / speedY);

        b.vx = (targetX - b.x) / travelTime;
        b.vy = dirY * speedY;
        b.vz = (0.5 * GRAVITY * travelTime * travelTime - b.z) / travelTime;
        b.lastHitter = playerNum;
        b.bouncesOnSide = 0;
        b.isSmash = isSmash;
        state.rallyHits++;
        if (playerNum === 1) setCpuReaction();

        sfxHit(isSmash);
        spawnDust(b.x, b.y, isSmash ? "#ffe66d" : "#a7f3d0", isSmash ? 7 : 4);
    }

    // Al saque solo se desliza de lado, pero con la misma animación de pasos que al correr
    function updateServerSlide(p, dx, dt) {
        const SPEED = 1.1;
        const nx = Math.max(-0.92, Math.min(0.92, p.x + dx * dt * SPEED));
        p.vx = Math.abs(nx - p.x) > 1e-6 ? dx * SPEED : 0; // contra el borde no "camina"
        p.vy = 0;
        p.x = nx;
        if (Math.abs(p.vx) > 0.08) p.animTimer += dt * 13;
        else p.animTimer = 0;
        if (p.swingTimer > 0) p.swingTimer = Math.max(0, p.swingTimer - dt);
    }

    function updatePlayer(p, dx, dy, dt, minY, maxY) {
        const speedX = 1.48;
        const speedY = 1.15;
        p.vx = dx * speedX;
        p.vy = dy * speedY;
        p.x = Math.max(-1.12, Math.min(1.12, p.x + p.vx * dt));
        p.y = Math.max(minY, Math.min(maxY, p.y + p.vy * dt));

        if (Math.abs(dx) > 0.08 || Math.abs(dy) > 0.08) {
            p.animTimer += dt * 13;
        } else {
            p.animTimer = 0;
        }
        if (p.swingTimer > 0) p.swingTimer = Math.max(0, p.swingTimer - dt);
    }

    function updateCpu(dt) {
        const cpu = state.p2;
        const b = state.ball;
        const diff = config.difficulty;
        const speedFactor = diff === "easy" ? 0.54 : diff === "pro" ? 0.94 : 0.72;
        const reactionMargin = diff === "easy" ? 0.14 : diff === "pro" ? 0.03 : 0.075;
        const reach = diff === "easy" ? 0.17 : diff === "pro" ? 0.23 : 0.20;

        if (state.phase === "serve_wait" && state.server === 2) {
            state.cpuServeDelay -= dt;
            if (state.cpuServeDelay <= 0) startServeToss();
            return;
        }
        if (state.phase === "serve_toss" && state.server === 2) {
            if (b.vz < 20 && b.z >= 20) {
                executeServe(2, diff === "pro" && Math.random() < 0.45);
            }
            return;
        }

        if (state.cpuReactionTimer > 0) {
            state.cpuReactionTimer = Math.max(0, state.cpuReactionTimer - dt);
        }

        let targetX = 0;
        let targetY = -0.88;
        if (state.phase === "rally" && b.vy < 0) {
            if (state.cpuReactionTimer > 0) {
                // Breve tiempo de reacción humano antes de correr al punto
                targetX = cpu.x;
                targetY = cpu.y;
            } else {
                const lookAhead = diff === "easy" ? 0.22 : diff === "pro" ? 0.55 : 0.36;
                const timeToCpu = Math.max(0, (cpu.y - b.y) / b.vy);
                targetX = Math.max(-0.92, Math.min(0.92, b.x + b.vx * Math.min(timeToCpu, lookAhead) + state.cpuAimError));
                targetY = Math.max(-1.02, Math.min(-0.34, b.y - 0.08));
            }
        } else if (state.phase === "rally") {
            targetX = b.x * 0.25;
            targetY = -0.88;
        }

        const dx = Math.abs(targetX - cpu.x) > reactionMargin ? Math.sign(targetX - cpu.x) * speedFactor : 0;
        const dy = Math.abs(targetY - cpu.y) > 0.09 ? Math.sign(targetY - cpu.y) * speedFactor * 0.8 : 0;
        updatePlayer(cpu, dx, dy, dt, -1.12, -0.18);

        if (state.phase === "rally" && b.lastHitter !== 2 && b.y < -0.15 && !(state.rallyHits === 1 && b.bouncesOnSide === 0)) {
            if (Math.abs(b.x - cpu.x) < reach && Math.abs(b.y - cpu.y) < reach + 0.02 && b.z < 28) {
                const aimSpread = diff === "easy" ? 0.45 : diff === "pro" ? 0.85 : 0.65;
                const aim = (state.p1.x > 0 ? -1 : 1) * aimSpread * (0.5 + Math.random() * 0.5);
                const useSmash = diff === "pro" && Math.random() < 0.3;
                trySwing(2, useSmash, aim, 0);
            }
        }
    }

    function updateDemoP1(dt) {
        const p1 = state.p1;
        const b = state.ball;

        if (state.phase === "serve_wait" && state.server === 1) {
            p1DemoServeDelay -= dt;
            if (p1DemoServeDelay <= 0) startServeToss();
            return;
        }
        if (state.phase === "serve_toss" && state.server === 1) {
            if (b.vz < 20 && b.z >= 20) {
                executeServe(1, Math.random() < 0.35);
            }
            return;
        }

        let targetX = 0;
        let targetY = 0.88;
        if (state.phase === "rally" && b.vy > 0) {
            const timeToP1 = Math.max(0, (p1.y - b.y) / b.vy);
            targetX = Math.max(-0.92, Math.min(0.92, b.x + b.vx * Math.min(timeToP1, 0.45)));
            targetY = Math.max(0.32, Math.min(1.02, b.y + 0.08));
        } else if (state.phase === "rally") {
            targetX = b.x * 0.25;
            targetY = 0.88;
        }

        const dx = Math.abs(targetX - p1.x) > 0.04 ? Math.sign(targetX - p1.x) * 0.86 : 0;
        const dy = Math.abs(targetY - p1.y) > 0.08 ? Math.sign(targetY - p1.y) * 0.72 : 0;
        updatePlayer(p1, dx, dy, dt, 0.18, 1.12);

        if (state.phase === "rally" && b.lastHitter !== 1 && b.y > 0.15 && !(state.rallyHits === 1 && b.bouncesOnSide === 0)) {
            if (Math.abs(b.x - p1.x) < 0.22 && Math.abs(b.y - p1.y) < 0.24 && b.z < 28) {
                const aim = (state.p2.x > 0 ? -1 : 1) * (0.45 + Math.random() * 0.35);
                const useSmash = Math.random() < 0.25;
                trySwing(1, useSmash, aim, 0);
            }
        }
    }

    // =====================================================================
    //  MULTIJUGADOR ONLINE — el SERVIDOR simula el partido (árbitro).
    //  Cada cliente:
    //    · mueve a su jugadora en local y manda su posición (~30/s),
    //    · PREDICE sus golpes/saques al instante (sin esperar al servidor),
    //    · dibuja la pelota extrapolando la última foto del servidor con la misma física,
    //    · se ve siempre abajo: el jugador 2 recibe todo espejado (x → -x, y → -y).
    // =====================================================================
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const ONLINE_SESSION_KEY = "tenis_online_sesion";
    const ONLINE_SEND_INTERVAL = 1 / 60;
    const PREDICTION_TIMEOUT_MS = 1500;

    // Mundo ⇄ vista: para el jugador 2 se invierten x e y (la misma función sirve en ambos sentidos)
    const flip = (v) => (online.slot === 2 ? -v : v);
    const viewNum = (n) => (n === 0 ? 0 : n === online.slot ? 1 : 2);

    function notifyOnline(type, data = null) {
        if (!dotNetRef) return;
        dotNetRef.invokeMethodAsync("OnOnlineEvent", type, data).catch(() => {});
    }

    function resetToIdle() {
        if (!state || demoMode) return;
        state = createInitialState();
        lastTimerSyncSec = -1;
        setupServe();
        state.phase = "idle";
        online.hudSig = "";
        pushHud();
    }

    function saveOnlineSession() {
        try {
            sessionStorage.setItem(ONLINE_SESSION_KEY, JSON.stringify({ code: online.code, token: online.token }));
        } catch { }
    }

    function loadOnlineSession() {
        try {
            const raw = sessionStorage.getItem(ONLINE_SESSION_KEY);
            const data = raw ? JSON.parse(raw) : null;
            return data && data.code && data.token ? data : null;
        } catch {
            return null;
        }
    }

    function clearOnlineSession() {
        try { sessionStorage.removeItem(ONLINE_SESSION_KEY); } catch { }
    }

    function resetOnlineFields() {
        online.slot = null;
        online.code = null;
        online.token = null;
        online.room = null;
        online.seq = -1;
        online.pred = null;
        online.predictedIds.clear();
        online.opT = null;
        online.paused = null;
        online.frozen = false;
        online.sendTimer = 0;
        online.hudSig = "";
        online.lastBounceAt = 0;
        online.pendingRoom = null;
        online.ballOff = { x: 0, y: 0, z: 0 };
        if (online.pingTimer) {
            clearInterval(online.pingTimer);
            online.pingTimer = null;
        }
    }

    // Cierra la sesión online local (no avisa al servidor)
    function endOnlineSession() {
        resetOnlineFields();
        clearOnlineSession();
        stopAllMusic();
        resetToIdle();
    }

    function measureLatency() {
        const conn = online.connection;
        if (!conn || conn.state !== "Connected") return;
        const t0 = performance.now();
        conn.invoke("Latencia", Math.round(online.rtt * 1000))
            .then(() => {
                const rtt = (performance.now() - t0) / 1000;
                online.rtt = online.rtt * 0.6 + rtt * 0.4;
            })
            .catch(() => {});
    }

    async function ensureConnection() {
        if (online.connection && online.connection.state === "Connected") return online.connection;
        if (!window.signalR) throw new Error("No se cargó el cliente de SignalR.");

        const conn = new window.signalR.HubConnectionBuilder()
            .withUrl("/hubs/tenis")
            .withAutomaticReconnect([0, 700, 1500, 3000, 5000, 8000])
            .configureLogging(window.signalR.LogLevel.Warning)
            .build();
        conn.serverTimeoutInMilliseconds = 12000;
        conn.keepAliveIntervalInMilliseconds = 4000;

        conn.on("Estado", (snap) => applySnapshot(snap));
        conn.on("Sala", (info) => applyRoomInfo(info));
        conn.on("RivalSalio", (msg) => notifyOnline("rival_salio", msg));
        conn.on("SalaCerrada", (msg) => {
            endOnlineSession();
            notifyOnline("sala_cerrada", msg);
        });

        conn.onreconnecting(() => {
            if (online.slot) notifyOnline("reconectando");
        });

        conn.onreconnected(async () => {
            if (!online.code || !online.token) return;
            try {
                const res = await conn.invoke("Reconectar", online.code, online.token);
                if (res && res.ok) {
                    notifyOnline("reconectado");
                    conn.send("Visibilidad", document.hidden).catch(() => {});
                } else {
                    endOnlineSession();
                    notifyOnline("sala_cerrada", (res && res.error) || "La sala ya no existe.");
                }
            } catch {
                endOnlineSession();
                notifyOnline("desconectado");
            }
        });

        conn.onclose(() => {
            if (online.connection !== conn) return; // cierre voluntario
            online.connection = null;
            if (online.slot) {
                endOnlineSession();
                notifyOnline("desconectado");
            }
        });

        await conn.start();
        online.connection = conn;
        return conn;
    }

    function startOnlineSession(res) {
        const pending = online.pendingRoom;
        resetOnlineFields();
        online.pendingRoom = pending;
        online.code = res.codigo;
        online.slot = res.slot;
        online.token = res.token;
        online.actionId = 0;
        config.mode = "online";
        cursorAim.active = false;
        saveOnlineSession();
        resetToIdle();
        measureLatency();
        online.pingTimer = setInterval(measureLatency, 2000);
        sendToHub("Visibilidad", document.hidden);

        const earlyRoom = online.pendingRoom;
        online.pendingRoom = null;
        if (earlyRoom && earlyRoom.codigo === online.code) applyRoomInfo(earlyRoom);
    }

    async function leaveOnline() {
        const conn = online.connection;
        const hadRoom = online.slot !== null;
        resetOnlineFields();
        clearOnlineSession();
        online.connection = null;
        if (hadRoom) {
            stopAllMusic();
            resetToIdle();
        }
        if (conn) {
            try { await conn.invoke("SalirSala"); } catch { }
            try { await conn.stop(); } catch { }
        }
    }

    function sendToHub(method, ...args) {
        const conn = online.connection;
        if (!conn || conn.state !== "Connected") return;
        conn.send(method, ...args).catch(() => {});
    }

    const publicResult = (res) => ({
        ok: !!(res && res.ok),
        error: (res && res.error) || null,
        codigo: (res && res.codigo) || null,
        slot: (res && res.slot) || 0
    });

    // ---------- Mensajes del servidor ----------

    function applyRoomInfo(info) {
        if (!info) return;
        if (!online.slot) {
            // Llegó antes de que terminara CrearSala/UnirseSala: se aplica al empezar la sesión
            online.pendingRoom = info;
            return;
        }
        online.room = info;
        online.slot = info.tuSlot || online.slot;

        const prevTime = config.timeOfDay;
        config.court = info.cancha || config.court;
        config.timeOfDay = info.ambiente || config.timeOfDay;
        config.gamesToWin = info.juegos || config.gamesToWin;
        if (prevTime !== config.timeOfDay) setMusicMode();
        syncBackdrop();

        // Si el partido se cortó (p. ej. el rival se fue), vuelve a la pantalla de espera
        if (!info.enJuego && state && state.phase !== "idle" && state.phase !== "gameover") {
            stopAllMusic();
            resetToIdle();
        }

        notifyOnline("sala", JSON.stringify(info));
    }

    function playNetEvent(ev) {
        const actor = ev[1];
        switch (ev[0]) {
            case "toss":
                if (actor !== online.slot) sfxToss();
                break;
            case "hit": {
                const id = ev[3];
                if (actor === online.slot && online.predictedIds.has(id)) {
                    online.predictedIds.delete(id);
                    break; // ya sonó al predecirlo
                }
                sfxHit(!!ev[2]);
                const b = state.ball;
                spawnDust(b.x, b.y, ev[2] ? "#ffe66d" : "#a7f3d0", ev[2] ? 7 : 4);
                break;
            }
            case "net":
                state.netWobble = 0.6;
                sfxNet();
                spawnDust(flip(ev[1] || 0), 0, "#ffffff", 6);
                break;
            case "netcord":
                state.netWobble = 0.35;
                sfxNet();
                break;
            case "tossdrop":
                sfxBounce();
                break;
            case "fault":
            case "let":
                sfxWhistle(false);
                break;
            case "point":
                state.crowdJump = 0.9;
                sfxPoint(viewNum(ev[1]) === 1, !!ev[2]);
                break;
            case "victory":
                state.crowdJump = 0.9;
                sfxVictory();
                break;
        }
    }

    function applySnapshot(snap) {
        if (!isOnline() || !state || !snap) return;
        const now = performance.now();
        const me = state.p1;
        const op = state.p2;
        const b = state.ball;
        const slot = online.slot;

        // Config y nombres
        const prevTime = config.timeOfDay;
        if (snap.cfg) {
            config.court = snap.cfg[0] || config.court;
            config.timeOfDay = snap.cfg[1] || config.timeOfDay;
            config.gamesToWin = snap.cfg[2] || config.gamesToWin;
        }
        if (prevTime !== config.timeOfDay) setMusicMode();
        syncBackdrop();
        if (snap.n) online.names = snap.n;

        online.paused = snap.pz || null;
        online.frozen = !!snap.fr;

        // ¿Ya procesó el servidor mi última acción? Entonces dejo de predecir.
        const ack = snap.ack ? snap.ack[slot - 1] : 0;
        online.actionId = Math.max(online.actionId, ack);
        if (online.pred && (ack >= online.pred.id || now - online.pred.at > PREDICTION_TIMEOUT_MS)) {
            online.pred = null;
        }
        const predicting = !!online.pred;

        const prevPhase = state.phase;
        const newRound = snap.s !== online.seq || snap.m !== state.matchId;
        online.seq = snap.s;
        state.matchId = snap.m;
        if (!predicting) state.phase = snap.ph;
        state.server = viewNum(snap.sv);
        state.winner = viewNum(snap.w);
        if (!predicting) state.rallyHits = snap.rh;
        state.secondServe = !!snap.ss;
        state.elapsedSeconds = snap.el;
        state.callout = snap.co ? { text: snap.co[0], color: snap.co[1], timer: snap.co[2] } : null;

        // Jugadoras
        const mine = snap.p[slot - 1];
        const his = snap.p[2 - slot];
        me.points = mine[6]; me.games = mine[7]; me.sets = mine[8];
        op.points = his[6]; op.games = his[7]; op.sets = his[8];

        const frozenPhase = snap.ph === "idle" || snap.ph === "gameover";
        if (newRound || frozenPhase) {
            me.x = flip(mine[0]);
            me.y = flip(mine[1]);
            me.vx = 0;
            me.vy = 0;
        }

        online.opT = { x: flip(his[0]), y: flip(his[1]), vx: flip(his[2]), vy: flip(his[3]), at: now };
        if (newRound || frozenPhase) {
            op.x = online.opT.x;
            op.y = online.opT.y;
        }
        op.swingTimer = his[4];
        op.swingSide = slot === 2 ? -his[5] : his[5];

        // Pelota (si no estoy prediciendo un golpe propio)
        if (!predicting) {
            const off = online.ballOff;
            const seen = { x: b.x + off.x, y: b.y + off.y, z: b.z + off.z, lh: b.lastHitter, ph: prevPhase };
            const sb = snap.b;
            b.x = flip(sb[0]); b.y = flip(sb[1]); b.z = sb[2];
            b.vx = flip(sb[3]); b.vy = flip(sb[4]); b.vz = sb[5];
            b.isSmash = !!sb[6];
            b.lastHitter = viewNum(sb[7]);
            b.bouncesOnSide = sb[8];

            // La foto viene con ~medio RTT de retraso: se adelanta para ver "el presente"
            const ahead = Math.min(0.15, online.rtt / 2);
            if (!online.paused && !online.frozen) {
                if (snap.ph === "rally") advanceBall(b, ahead, true);
                else if (snap.ph === "serve_toss") advanceToss(b, ahead);
                else if (snap.ph === "point_pause" || snap.ph === "fault_pause" || snap.ph === "toss_drop") deadBallStep(b, ahead, true);
            }

            // Desde dónde la estaba viendo hasta dónde está de verdad: se reparte en unos frames
            let ox = seen.x - b.x, oy = seen.y - b.y, oz = seen.z - b.z;
            const jump = Math.hypot(ox, oy);
            const rivalHit = seen.lh !== 2 && b.lastHitter === 2;
            const live = (ph) => ph === "rally" || ph === "serve_toss" || ph === "point_pause" || ph === "fault_pause" || ph === "toss_drop";
            const continuous = live(seen.ph) && live(snap.ph);
            if (newRound || !continuous || jump > 1.1) {
                ox = 0; oy = 0; oz = 0;
            }
            online.ballOff = { x: ox, y: oy, z: oz };
            online.ballTau = rivalHit ? 0.1 : jump > 0.12 ? 0.08 : 0.05;
            if (rivalHit || jump > 0.12) b.trail = [];
        }
        if (state.phase !== "rally") b.trail = [];

        for (const ev of snap.ev || []) playNetEvent(ev);

        if (prevPhase !== state.phase) {
            if (state.phase === "gameover") stopAllMusic();
            else if (prevPhase === "idle" || prevPhase === "gameover") ensureAudio();
        }

        const sig = [state.phase, state.server, me.points, op.points, me.games, op.games, me.sets, op.sets,
            state.winner, state.rallyHits, state.matchId, state.secondServe ? 1 : 0].join("|");
        if (sig !== online.hudSig) {
            online.hudSig = sig;
            pushHud();
        }
    }

    // ---------- Física local (misma que el servidor) ----------

    function advanceBall(b, total, silent) {
        let rest = total;
        while (rest > 1e-6) {
            const h = Math.min(1 / 120, rest);
            rest -= h;
            const prevY = b.y;
            b.x += b.vx * h;
            b.y += b.vy * h;
            b.z += b.vz * h;
            b.vz -= GRAVITY * h;

            // Contra la red: se queda ahí (el punto lo da el servidor)
            if (((prevY > 0 && b.y <= 0) || (prevY < 0 && b.y >= 0)) && Math.abs(b.x) <= 1.06 && b.z < NET_HEIGHT) {
                b.y = prevY;
                b.vx = 0;
                b.vy = 0;
            }

            if (b.z <= 0) {
                b.z = 0;
                b.vz = Math.max(45, Math.abs(b.vz) * 0.76);
                b.bouncesOnSide++;
                if (!silent) {
                    const now = performance.now();
                    if (now - online.lastBounceAt > 140) {
                        online.lastBounceAt = now;
                        sfxBounce();
                        spawnDust(b.x, b.y, "#faf5e6", 5);
                    }
                }
            }
        }
    }

    function advanceToss(b, dt) {
        b.z = Math.max(0, b.z + b.vz * dt);
        b.vz -= GRAVITY * dt;
    }

    function inReachLocal(me, b) {
        return b.y > -0.15 && Math.abs(b.x - me.x) <= 0.25 && Math.abs(b.y - me.y) <= 0.26 && b.z <= 34;
    }

    function readLocalMove() {
        let dx = touchState.dx;
        let dy = touchState.dy;
        const single = config.mode !== "pvp";
        if (keys.has("KeyA") || (single && keys.has("ArrowLeft"))) dx -= 1;
        if (keys.has("KeyD") || (single && keys.has("ArrowRight"))) dx += 1;
        if (keys.has("KeyW") || (single && keys.has("ArrowUp"))) dy -= 1;
        if (keys.has("KeyS") || (single && keys.has("ArrowDown"))) dy += 1;
        return { dx: clamp(dx, -1, 1), dy: clamp(dy, -1, 1) };
    }

    // ---------- Golpe propio (predicho) ----------

    function onlineSwing(isSmash) {
        ensureAudio();
        if (!isOnline() || online.paused || online.frozen) return;
        const me = state.p1;
        const b = state.ball;
        const ph = state.phase;
        if (ph === "idle" || ph === "gameover" || ph === "point_pause" || ph === "fault_pause" || ph === "toss_drop") return;
        if (me.swingTimer > 0.08) return;

        const now = performance.now();
        // La pelota sale exactamente desde donde se ve (se "hornea" el suavizado pendiente)
        const off = online.ballOff;
        b.x += off.x; b.y += off.y; b.z = Math.max(0, b.z + off.z);
        online.ballOff = { x: 0, y: 0, z: 0 };
        const ref = { x: flip(b.x), y: flip(b.y), z: b.z }; // dónde veo la pelota (mundo)
        let tx = 0, ty = -0.74;

        if (ph === "serve_wait") {
            if (state.server !== 1) return;
            const id = ++online.actionId;
            state.phase = "serve_toss";
            b.vz = 152;
            sfxToss();
            online.pred = { id, at: now };
            sendToHub("Accion", id, 0, 0, !!isSmash, ref.x, ref.y, ref.z);
            return;
        }

        if (ph === "serve_toss") {
            if (state.server !== 1 || b.z < 10) return;
            if (cursorAim.active) {
                tx = cursorAim.x;
                ty = clamp(cursorAim.y, -0.92, -0.22);
            } else {
                tx = -(Math.sign(me.x) || 1) * (0.35 + Math.random() * 0.22);
                ty = -0.45;
            }
            const id = ++online.actionId;
            const sweet = b.z >= 18 && b.z <= 36;
            const fast = !!isSmash || sweet;
            const speedY = fast ? 2.45 : 1.88;
            const travel = Math.max(0.05, Math.abs(ty - b.y) / speedY);
            b.vx = (tx - b.x) / travel;
            b.vy = -speedY;
            b.vz = (0.5 * GRAVITY * travel * travel - b.z) / travel;
            b.lastHitter = 1;
            b.bouncesOnSide = 0;
            b.isSmash = fast;
            b.trail = [];
            me.swingTimer = 0.24;
            me.swingSide = 1;
            state.phase = "rally";
            state.rallyHits = 1;
            sfxHit(fast);
            spawnDust(b.x, b.y, fast ? "#ffe66d" : "#ffffff", 6);
            online.pred = { id, at: now };
            online.predictedIds.add(id);
            sendToHub("Accion", id, r3(flip(tx)), r3(flip(ty)), !!isSmash, r3(ref.x), r3(ref.y), r3(ref.z));
            return;
        }

        if (ph !== "rally") return;

        me.swingTimer = 0.22;
        me.swingSide = b.x >= me.x ? 1 : -1;

        if (cursorAim.active) {
            tx = cursorAim.x;
            ty = cursorAim.y;
        } else {
            const { dx, dy } = readLocalMove();
            tx = clamp(dx * 0.68 + (b.x - me.x) * 0.85, -0.74, 0.74);
            ty = dy > 0.2 ? -0.34 : dy < -0.2 ? -0.88 : -0.74;
        }

        const id = ++online.actionId;
        const canHit = b.lastHitter !== 1 && b.bouncesOnSide < 2 && !(state.rallyHits === 1 && b.bouncesOnSide === 0) && inReachLocal(me, b);
        if (canHit) {
            const speedY = isSmash ? 2.68 : (Math.abs(ty) < 0.45 ? 1.48 : 2.02);
            const travel = Math.max(0.28, Math.abs(ty - b.y) / speedY);
            b.vx = (tx - b.x) / travel;
            b.vy = -speedY;
            b.vz = (0.5 * GRAVITY * travel * travel - b.z) / travel;
            b.lastHitter = 1;
            b.bouncesOnSide = 0;
            b.isSmash = !!isSmash;
            state.rallyHits++;
            sfxHit(!!isSmash);
            spawnDust(b.x, b.y, isSmash ? "#ffe66d" : "#a7f3d0", isSmash ? 7 : 4);
            online.pred = { id, at: now };
            online.predictedIds.add(id);
        }
        // Aunque en mi pantalla no llegue, el servidor decide (con compensación de lag)
        sendToHub("Accion", id, r3(flip(tx)), r3(flip(ty)), !!isSmash, r3(ref.x), r3(ref.y), r3(ref.z));
    }

    function localSwing(isSmash, dx, dy) {
        if (config.mode === "online") {
            onlineSwing(isSmash);
            return;
        }
        trySwing(1, isSmash, dx, dy);
    }

    // ---------- Frame online ----------

    function updateOnline(dt) {
        const me = state.p1;
        const op = state.p2;
        const b = state.ball;
        const now = performance.now();
        const ph = state.phase;
        const frozenPhase = ph === "idle" || ph === "gameover";
        const blocked = !!online.paused || online.frozen;
        const { dx, dy } = readLocalMove();

        // Mi jugadora (predicción local)
        if (frozenPhase || blocked) {
            me.vx = 0; me.vy = 0; me.animTimer = 0;
            if (me.swingTimer > 0) me.swingTimer = Math.max(0, me.swingTimer - dt);
        } else if (ph === "serve_wait" && state.server === 1) {
            updateServerSlide(me, dx, dt);
            b.x = me.x;
        } else {
            updatePlayer(me, dx, dy, dt, 0.18, 1.12);
        }

        // Rival: se suaviza hacia su posición extrapolada
        const t = online.opT;
        if (t && !frozenPhase) {
            const age = blocked ? 0 : Math.min(0.15, (now - t.at) / 1000 + online.rtt / 2);
            const tx = clamp(t.x + t.vx * age, -1.12, 1.12);
            const ty = clamp(t.y + t.vy * age, -1.12, -0.18);
            const k = Math.min(1, dt * 16);
            op.x += (tx - op.x) * k;
            op.y += (ty - op.y) * k;
            op.vx = blocked ? 0 : t.vx;
            op.vy = blocked ? 0 : t.vy;
        } else {
            op.vx = 0; op.vy = 0;
        }
        const opMoving = Math.abs(op.vx) > 0.08 || Math.abs(op.vy) > 0.08;
        op.animTimer = opMoving ? op.animTimer + dt * 13 : 0;
        if (op.swingTimer > 0) op.swingTimer = Math.max(0, op.swingTimer - dt);

        if (touchState.swing) {
            touchState.swing = false;
            onlineSwing(false);
        }
        if (touchState.smash) {
            touchState.smash = false;
            onlineSwing(true);
        }

        // Pelota
        // El offset se desvanece, pero la corrección nunca añade más de ~3.5 u/s a la velocidad
        // real de la pelota: así se ve como un golpe rápido y no como un tirón.
        const off = online.ballOff;
        const mag = Math.hypot(off.x, off.y);
        if (mag > 1e-4) {
            const wanted = mag * (1 - Math.exp(-dt / online.ballTau));
            const keep = Math.max(0, mag - Math.min(wanted, 3.5 * dt)) / mag;
            off.x *= keep; off.y *= keep;
        }
        off.z *= Math.exp(-dt / online.ballTau);
        if (!blocked) {
            if (state.phase === "rally") {
                advanceBall(b, dt, false);
                b.trail.push({ x: b.x + off.x, y: b.y + off.y, z: Math.max(0, b.z + off.z) });
                if (b.trail.length > 7) b.trail.shift();
            } else if (state.phase === "serve_toss") {
                advanceToss(b, dt);
            } else if (state.phase === "point_pause" || state.phase === "fault_pause" || state.phase === "toss_drop") {
                deadBallStep(b, dt, true);
            }
        }

        // Mandar mi posición
        online.sendTimer -= dt;
        if (online.sendTimer <= 0) {
            online.sendTimer = ONLINE_SEND_INTERVAL;
            if (!frozenPhase && !blocked) {
                sendToHub("Posicion", online.seq, r3(flip(me.x)), r3(flip(me.y)), r3(flip(me.vx)), r3(flip(me.vy)));
            }
        }
    }

    function drawOnlinePause() {
        if (!isOnline() || !online.paused) return;
        ctx.save();
        ctx.fillStyle = "rgba(7, 11, 20, 0.62)";
        ctx.fillRect(0, 78, W, 56);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "bold 14px monospace";
        ctx.fillStyle = "#0f172a";
        ctx.fillText("PAUSA", W / 2 + 1, 95);
        ctx.fillStyle = "#ffe66d";
        ctx.fillText("PAUSA", W / 2, 94);
        ctx.font = "bold 8px monospace";
        ctx.fillStyle = "#e2e8f0";
        const text = online.paused.length > 52 ? online.paused.slice(0, 51) + "…" : online.paused;
        ctx.fillText(text, W / 2, 116);
        ctx.restore();
    }

    function update(dt) {
        if (!state) return;

        if (!demoMode && state.phase !== "idle" && state.phase !== "gameover") {
            state.elapsedSeconds += dt;
            const wholeSec = Math.floor(state.elapsedSeconds);
            if (wholeSec !== lastTimerSyncSec) {
                lastTimerSyncSec = wholeSec;
                pushHud();
            }
        }

        if (config.timeOfDay === "sunset") {
            const nowSec = performance.now() * 0.002;
            for (const lf of autumnLeaves) {
                lf.x += (lf.vx + Math.sin(nowSec + lf.phase) * 9) * dt;
                lf.y += lf.vy * dt;
                if (lf.x < -8) lf.x = W + 6;
                if (lf.y > H + 6) {
                    lf.y = -6;
                    lf.x = (lf.x + 65 + Math.random() * 90) % (W + 20);
                }
            }
        }

        if (config.timeOfDay === "lluvia") {
            for (const drop of rainDrops) {
                drop.y += drop.vy * dt;
                if (drop.y > H + drop.length) {
                    drop.y = -drop.length;
                    drop.x = (drop.x + 45 + Math.random() * 70) % (W + 25);
                }
            }
        }

        if (state.callout) {
            state.callout.timer -= dt;
            if (state.callout.timer <= 0) state.callout = null;
        }
        if (state.netWobble > 0) state.netWobble = Math.max(0, state.netWobble - dt * 3);
        if (state.crowdJump > 0) state.crowdJump = Math.max(0, state.crowdJump - dt * 1.8);

        for (let i = state.particles.length - 1; i >= 0; i--) {
            const pt = state.particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vy += 90 * dt;
            pt.life -= dt;
            if (pt.life <= 0) state.particles.splice(i, 1);
        }

        if (isOnline()) {
            updateOnline(dt);
            return;
        }

        if (demoMode) {
            if (state.phase !== "idle" && state.phase !== "gameover") {
                updateDemoP1(dt);
                updateCpu(dt);
            }
        } else {
            // Controles Jugador 1 (WASD o Flechas en modo CPU; WASD en modo 2P)
            const { dx: p1Dx, dy: p1Dy } = readLocalMove();

            if (state.phase === "serve_wait" && state.server === 1) {
                updateServerSlide(state.p1, p1Dx, dt);
                state.ball.x = state.p1.x;
            } else if (state.phase !== "idle" && state.phase !== "gameover") {
                updatePlayer(state.p1, p1Dx, p1Dy, dt, 0.18, 1.12);
            }

            if (config.mode === "pvp") {
                let p2Dx = 0, p2Dy = 0;
                if (keys.has("ArrowLeft")) p2Dx -= 1;
                if (keys.has("ArrowRight")) p2Dx += 1;
                if (keys.has("ArrowUp")) p2Dy -= 1;
                if (keys.has("ArrowDown")) p2Dy += 1;
                if (state.phase === "serve_wait" && state.server === 2) {
                    updateServerSlide(state.p2, p2Dx, dt);
                    state.ball.x = state.p2.x;
                } else if (state.phase !== "idle" && state.phase !== "gameover") {
                    updatePlayer(state.p2, p2Dx, p2Dy, dt, -1.12, -0.18);
                }
            } else if (config.mode === "cpu" && state.phase !== "idle" && state.phase !== "gameover") {
                updateCpu(dt);
            }

            if (touchState.swing) {
                touchState.swing = false;
                trySwing(1, false, p1Dx, p1Dy);
            }
            if (touchState.smash) {
                touchState.smash = false;
                trySwing(1, true, p1Dx, p1Dy);
            }
        }

        if (state.phase === "point_pause" || state.phase === "fault_pause" || state.phase === "toss_drop") {
            deadBallStep(state.ball, dt, false);
            state.ball.trail = [];
            state.pauseTimer -= dt;
            if (state.pauseTimer <= 0) {
                setupServe(); // tras una falta se repite desde el mismo lado
            }
            return;
        }

        // Física de saque al aire
        if (state.phase === "serve_toss") {
            const b = state.ball;
            b.z += b.vz * dt;
            b.vz -= GRAVITY * dt;
            if (b.z <= 0) {
                // No golpeó el lanzamiento: la bola cae, rebota y se anuncia; luego se recoloca.
                // (Por reglamento no es falta: se repite el saque, sea el primero o el segundo.)
                b.z = 0;
                b.vz = Math.abs(b.vz) * 0.58;
                b.vx = (Math.random() - 0.5) * 0.12;
                b.vy = (state.server === 1 ? -1 : 1) * 0.06;
                b.dead = true;
                sfxBounce();
                spawnDust(b.x, b.y, "#faf5e6", 4);
                state.phase = "toss_drop";
                state.pauseTimer = 1.3;
                showCallout("¡SIN GOLPEAR!\nSE REPITE EL SAQUE", "#93c5fd", 1.3);
                pushHud();
            }
            return;
        }

        if (state.phase !== "rally") return;

        // Física de peloteo 2.5D
        const b = state.ball;
        const prevY = b.y;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.vz -= GRAVITY * dt;

        b.trail.push({ x: b.x, y: b.y, z: b.z });
        if (b.trail.length > 7) b.trail.shift();

        const crossedNet = (prevY > 0 && b.y <= 0) || (prevY < 0 && b.y >= 0);

        // ---- Saque en el aire (aún sin botar): se juzga con las reglas del saque
        const serving = state.rallyHits === 1 && b.bouncesOnSide === 0 && b.lastHitter === state.server;
        if (serving) {
            if (crossedNet && Math.abs(b.x) <= 1.06) {
                if (b.z < NET_HEIGHT) {
                    state.netWobble = 0.6;
                    sfxNet();
                    spawnDust(b.x, 0, "#ffffff", 6);
                    bounceOffNet(b, prevY);
                    serveFault("¡RED!");
                    return;
                }
                if (b.z < NET_HEIGHT + NET_CORD) {
                    // Roza la cinta: sigue, pero si cae dentro será LET
                    b.netCord = true;
                    state.netWobble = 0.35;
                    sfxNet();
                }
            }
            if (b.z <= 0) {
                b.z = 0;
                b.vz = Math.max(45, Math.abs(b.vz) * 0.76);
                sfxBounce();
                spawnDust(b.x, b.y, "#faf5e6", 5);
                if (!inServiceBox(b.x, b.y, state.server, state.serveSide)) {
                    serveFault("¡FALTA!");
                    return;
                }
                if (b.netCord) {
                    serveLet();
                    return;
                }
                b.bouncesOnSide = 1; // saque bueno: sigue el punto
                return;
            }
            if (Math.abs(b.y) > 1.32) {
                serveFault("¡FALTA!");
                return;
            }
            return;
        }

        // Comprobación al cruzar la red (y = 0)
        if (crossedNet) {
            if (Math.abs(b.x) <= 1.06 && b.z < NET_HEIGHT) {
                state.netWobble = 0.6;
                sfxNet();
                spawnDust(b.x, 0, "#ffffff", 6);
                bounceOffNet(b, prevY);
                const winner = b.lastHitter === 1 ? 2 : 1;
                awardPoint(winner, "¡EN LA RED!");
                return;
            }
        }

        // Rebote en pista
        if (b.z <= 0) {
            b.z = 0;
            b.vz = Math.abs(b.vz) * 0.76;
            if (b.vz < 45) b.vz = 45;
            sfxBounce();
            spawnDust(b.x, b.y, "#faf5e6", 5);

            // Verificar si salió fuera de las líneas en el primer bote
            if (b.bouncesOnSide === 0) {
                const inX = Math.abs(b.x) <= 0.84;
                const inY = Math.abs(b.y) <= 1.04;
                if (!inX || !inY) {
                    const winner = b.lastHitter === 1 ? 2 : 1;
                    awardPoint(winner, "¡FUERA!");
                    return;
                }
            }

            b.bouncesOnSide++;
            if (b.bouncesOnSide >= 2) {
                // Segundo bote: punto para quien golpeó
                const winner = b.lastHitter === 1 ? 1 : 2;
                awardPoint(winner, state.rallyHits === 1 ? "¡ACE!" : "¡DOBLE BOTE!");
                return;
            }
        }

        // Si pasa mucho más allá del fondo
        if (b.y > 1.32) {
            awardPoint(b.bouncesOnSide === 0 ? 1 : 2, b.bouncesOnSide === 0 ? "¡FUERA!" : "¡PUNTO!");
        } else if (b.y < -1.32) {
            awardPoint(b.bouncesOnSide === 0 ? 2 : 1, b.bouncesOnSide === 0 ? "¡FUERA!" : "¡PUNTO!");
        }
    }

    function drawRacket(px, py, scale, swingTimer, swingSide, isNearPlayer) {
        const swinging = swingTimer > 0;
        const handX = px + swingSide * 7.5 * scale;
        const handY = py - 10.5 * scale;

        // Ángulo suave conectado directamente a la mano
        const progress = swinging ? Math.max(0, Math.min(1, 1 - swingTimer / 0.22)) : 0;
        const readyAngle = swingSide * 0.45;
        const swingAngle = swingSide * (-0.95 + progress * 2.15);
        const angle = swinging ? swingAngle : readyAngle;

        const rW = 13 * scale;
        const rH = 16 * scale;
        const racketSprite = isNearPlayer ? RACKET_P1 : RACKET_P2;

        ctx.save();
        ctx.translate(handX, handY);
        ctx.rotate(angle);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(racketSprite, -rW * 0.5, -rH * 0.88, rW, rH);
        ctx.restore();
    }

    function drawCloud(x, y, scale, topColor, shadeColor) {
        const cx = Math.round(x);
        const cy = Math.round(y);
        const s = scale;
        ctx.fillStyle = shadeColor;
        ctx.fillRect(cx - 8 * s, cy + 1, 16 * s, 3 * s);
        ctx.fillStyle = topColor;
        ctx.fillRect(cx - 7 * s, cy, 14 * s, 3 * s);
        ctx.fillRect(cx - 4 * s, cy - 2 * s, 8 * s, 2 * s);
        ctx.fillRect(cx - 1 * s, cy - 3 * s, 4 * s, 1 * s);
    }

    const CROWD_H = 44; // la última fila llega hasta y≈41
    let crowdLayer = null;
    const CROWD_SHIRTS = ["#ef4444", "#38bdf8", "#facc15", "#a78bfa", "#34d399", "#fb923c", "#f472b6", "#f8fafc"];
    const CROWD_SKINS = ["#fcd5ce", "#f5c2b6", "#e6b09a"];
    const CROWD_HAIRS = ["#171322", "#451a03", "#92400e", "#cbd5e1", "#ec4899"];

    function drawCrowd(c, now, cheering) {
        for (let row = 0; row < 3; row++) {
            const stepX = 5;
            const xOffset = (row % 2) * 2;
            const baseY = 22 + row * 6;
            for (let sx = 3 + xOffset; sx < W - 4; sx += stepX) {
                const seed = sx * 13 + row * 37;
                const jump = cheering
                    ? Math.round(Math.abs(Math.sin(now * 0.022 + seed * 0.1)) * -2.2)
                    : ((Math.floor(now / 650) + seed) % 19 === 0 ? -1 : 0);
                const sy = baseY + jump;
                c.fillStyle = CROWD_HAIRS[seed % CROWD_HAIRS.length];
                c.fillRect(sx, sy - 1, 3, 2);
                c.fillStyle = CROWD_SKINS[seed % CROWD_SKINS.length];
                c.fillRect(sx, sy + 1, 3, 2);
                c.fillStyle = CROWD_SHIRTS[seed % CROWD_SHIRTS.length];
                c.fillRect(sx - 1, sy + 3, 5, 3);
            }
        }
    }

    function drawCourt() {
        const theme = COURTS[config.court] || COURTS.grass;
        const isSunset = config.timeOfDay === "sunset";
        const isRain = config.timeOfDay === "lluvia";
        const now = performance.now();
        const ts = window.tennisSunset;
        const sunC = isSunset && ts ? ts.color(now) : null; // atardecer de 8 colores

        // 1. Cielo abierto detrás del estadio (Día azul soleado o Tarde de Otoño)
        const sky = ctx.createLinearGradient(0, 0, 0, 26);
        if (isSunset && sunC) {
            sky.addColorStop(0, ts.rgba(ts.mix(sunC, [20, 8, 40], 0.75)));
            sky.addColorStop(0.48, ts.rgba(ts.mix(sunC, [60, 15, 50], 0.4)));
            sky.addColorStop(0.82, ts.rgba(sunC));
            sky.addColorStop(1, ts.rgba(ts.light(sunC, 0.45)));
        } else if (isSunset) {
            sky.addColorStop(0, "#3b1745");
            sky.addColorStop(0.48, "#9c2d48");
            sky.addColorStop(0.82, "#e36c39");
            sky.addColorStop(1, "#fbbf24");
        } else if (config.timeOfDay === "lluvia") {
            sky.addColorStop(0, "#2a3a4a");
            sky.addColorStop(0.5, "#3d4a5a");
            sky.addColorStop(1, "#2f3b4b");
        } else {
            sky.addColorStop(0, "#1d6fe8");
            sky.addColorStop(0.55, "#4bb8f8");
            sky.addColorStop(1, "#bae6fd");
        }
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, 26);

        // Sol (alto a la izquierda en Día, bajo a la derecha en Atardecer)
        if (!isRain) {
            const sunX = isSunset ? 258 : 54;
        const sunY = isSunset ? 13 : 10;
        ctx.fillStyle = sunC ? ts.rgba(ts.light(sunC, 0.45), 0.4) : isSunset ? "rgba(253, 224, 71, 0.36)" : "rgba(254, 240, 138, 0.34)";
        ctx.beginPath();
        ctx.arc(sunX, sunY, isSunset ? 13 : 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(sunX, sunY, isSunset ? 7.5 : 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(sunX - 1.5, sunY - 1.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
        }

        // Nubes pixel-art desplazándose suavemente por el cielo
        const cloudTop = sunC ? ts.rgba(ts.light(sunC, 0.6)) : isSunset ? "#fed7aa" : "#ffffff";
        const cloudShade = sunC ? ts.rgba(sunC) : isSunset ? "#fb923c" : "#dbeafe";
        const cloudConfigs = [
            { base: 20, y: 8, speed: 0.0045, scale: 1.1 },
            { base: 112, y: 12, speed: 0.0032, scale: 0.9 },
            { base: 198, y: 7, speed: 0.0052, scale: 1.2 },
            { base: 292, y: 13, speed: 0.0038, scale: 0.95 }
        ];
        for (const cl of cloudConfigs) {
            const cx = ((cl.base + now * cl.speed) % (W + 44)) - 22;
            drawCloud(cx, cl.y, cl.scale, cloudTop, cloudShade);
        }

        // Nubes blancas solo en modo lluvia
        if (isRain) {
            const rainCloudConfigs = [
                { base: 40, y: 10, speed: 0.0035, scale: 1.3 },
                { base: 130, y: 14, speed: 0.0028, scale: 1.1 },
                { base: 220, y: 9, speed: 0.0042, scale: 1.4 },
                { base: 310, y: 12, speed: 0.0030, scale: 1.0 }
            ];
            for (const cl of rainCloudConfigs) {
                const cx = ((cl.base + now * cl.speed) % (W + 50)) - 25;
                drawCloud(cx, cl.y, cl.scale, "#ffffff", "#e5e7eb");
            }
        }

        // 2. Gradas escalonadas con mucha más gente animada (3 filas densas)
        ctx.fillStyle = isSunset ? "#1e1124" : "#0f172a";
        ctx.fillRect(0, 21, W, 23);
        ctx.fillStyle = isSunset ? "#2e1a36" : "#1e293b";
        ctx.fillRect(0, 27, W, 1);
        ctx.fillRect(0, 34, W, 1);

        // Público: cuando nadie celebra, la grada se pinta en una capa aparte que solo se rehace
        // cada 650 ms (cuando cambia quién salta). Antes eran ~600 rectángulos por fotograma.
        if (state.crowdJump > 0) {
            drawCrowd(ctx, now, true);
        } else {
            const phase = Math.floor(now / 650);
            if (!crowdLayer || crowdLayer.phase !== phase || crowdLayer.scale !== renderScale) {
                if (!crowdLayer || crowdLayer.scale !== renderScale) {
                    const cv = document.createElement("canvas");
                    cv.width = W * renderScale;
                    cv.height = CROWD_H * renderScale;
                    crowdLayer = { cv, c: cv.getContext("2d"), phase: -1, scale: renderScale };
                }
                const c = crowdLayer.c;
                c.setTransform(1, 0, 0, 1, 0, 0);
                c.clearRect(0, 0, crowdLayer.cv.width, crowdLayer.cv.height);
                c.setTransform(renderScale, 0, 0, renderScale, 0, 0);
                drawCrowd(c, now, false);
                crowdLayer.phase = phase;
            }
            ctx.drawImage(crowdLayer.cv, 0, 0, W, CROWD_H);
        }

        // 3. Barda del fondo de la cancha
        ctx.fillStyle = theme.wall;
        ctx.fillRect(0, 42, W, 6);
        ctx.fillStyle = "#f4f7f2";
        ctx.fillRect(0, 47, W, 1);

        // Zona exterior alrededor de la pista
        ctx.fillStyle = theme.outer;
        ctx.fillRect(0, 48, W, H - 48);

        // Franjas de pista con perspectiva exacta
        const bands = 8;
        for (let b = 0; b < bands; b++) {
            const cy0 = -1 + (b / bands) * 2;
            const cy1 = -1 + ((b + 1) / bands) * 2;
            const tl = project(-1, cy0);
            const tr = project(1, cy0);
            const br = project(1, cy1);
            const bl = project(-1, cy1);

            ctx.fillStyle = (b % 2 === 0) ? theme.stripeA : theme.stripeB;
            ctx.beginPath();
            ctx.moveTo(tl.x, tl.y);
            ctx.lineTo(tr.x, tr.y);
            ctx.lineTo(br.x, br.y);
            ctx.lineTo(bl.x, bl.y);
            ctx.closePath();
            ctx.fill();
        }

        // Líneas blancas de tenis
        ctx.strokeStyle = theme.line;
        ctx.lineWidth = 1.5;

        const drawCourtLine = (x1, y1, x2, y2) => {
            const a = project(x1, y1);
            const b = project(x2, y2);
            ctx.beginPath();
            ctx.moveTo(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5);
            ctx.lineTo(Math.round(b.x) + 0.5, Math.round(b.y) + 0.5);
            ctx.stroke();
        };

        // Líneas exteriores (dobles) y líneas de fondo
        drawCourtLine(-1, -1, 1, -1);
        drawCourtLine(-1, 1, 1, 1);
        drawCourtLine(-1, -1, -1, 1);
        drawCourtLine(1, -1, 1, 1);

        // Pasillos de individuales
        drawCourtLine(-0.76, -1, -0.76, 1);
        drawCourtLine(0.76, -1, 0.76, 1);

        // Líneas de saque y línea central
        drawCourtLine(-0.76, -0.52, 0.76, -0.52);
        drawCourtLine(-0.76, 0.52, 0.76, 0.52);
        drawCourtLine(0, -0.52, 0, 0.52);

        // Marcas centrales de saque
        drawCourtLine(0, -1, 0, -0.94);
        drawCourtLine(0, 1, 0, 0.94);
    }

    function drawNet() {
        const leftG = project(-1.08, 0, 0);
        const rightG = project(1.08, 0, 0);
        const wob = state.netWobble > 0 ? Math.sin(performance.now() * 0.05) * 1.5 : 0;
        const topY = Math.round(leftG.y - NET_HEIGHT + wob);
        const botY = Math.round(leftG.y);

        // Sombra de la red sobre el suelo
        ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
        ctx.fillRect(Math.round(leftG.x), botY, Math.round(rightG.x - leftG.x), 3);

        // Malla pixelada
        ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
        for (let nx = Math.round(leftG.x); nx <= Math.round(rightG.x); nx += 4) {
            ctx.fillRect(nx, topY, 1, botY - topY);
        }
        for (let ny = topY; ny <= botY; ny += 3) {
            ctx.fillRect(Math.round(leftG.x), ny, Math.round(rightG.x - leftG.x), 1);
        }

        // Banda superior blanca de la red
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(leftG.x), topY - 1, Math.round(rightG.x - leftG.x), 2);

        // Postes de la red
        ctx.fillStyle = "#171322";
        ctx.fillRect(Math.round(leftG.x) - 2, topY - 2, 4, botY - topY + 4);
        ctx.fillRect(Math.round(rightG.x) - 2, topY - 2, 4, botY - topY + 4);
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(Math.round(leftG.x) - 1, topY - 1, 2, botY - topY + 2);
        ctx.fillRect(Math.round(rightG.x) - 1, topY - 1, 2, botY - topY + 2);
    }

    function drawSingleLeg(hipX, hipY, footX, footY, kneeOffsetX, scale, stripeColor, facingDir) {
        const kneeX = (hipX + footX) * 0.5 + kneeOffsetX;
        const kneeY = (hipY + footY) * 0.5 - 0.6 * scale;

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // Contorno de pierna
        ctx.strokeStyle = "#171322";
        ctx.lineWidth = 4.1 * scale;
        ctx.beginPath();
        ctx.moveTo(hipX, hipY);
        ctx.quadraticCurveTo(kneeX, kneeY, footX, footY - 1.2 * scale);
        ctx.stroke();

        // Piel suave de pierna
        ctx.strokeStyle = "#ffe4da";
        ctx.lineWidth = 2.4 * scale;
        ctx.beginPath();
        ctx.moveTo(hipX, hipY);
        ctx.quadraticCurveTo(kneeX, kneeY, footX, footY - 1.2 * scale);
        ctx.stroke();

        // Calcetín blanco deportivo en el tobillo
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2.6 * scale;
        ctx.beginPath();
        ctx.moveTo(footX, footY - 2.3 * scale);
        ctx.lineTo(footX, footY - 1.0 * scale);
        ctx.stroke();

        // Tenis deportivo redondeado
        const shoeX = footX + facingDir * 0.8 * scale;
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#171322";
        ctx.lineWidth = Math.max(0.9, 1.0 * scale);
        ctx.beginPath();
        ctx.ellipse(shoeX, footY - 0.3 * scale, 2.4 * scale, 1.35 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Franja de color del equipo en el tenis
        ctx.fillStyle = stripeColor;
        ctx.fillRect(shoeX - 1.2 * scale, footY - 0.6 * scale, 2.4 * scale, 0.7 * scale);
        ctx.restore();
    }

    function drawPlayerEntity(player, isNear) {
        const pos = project(player.x, player.y, 0);
        const scale = isNear ? 1.0 : 0.82;
        const drawW = 28 * scale;
        const drawH = 30 * scale;

        const isMoving = Math.abs(player.vx) > 0.08 || Math.abs(player.vy) > 0.08;
        const phase = player.animTimer;
        const bodyBob = isMoving ? -Math.abs(Math.sin(phase)) * 1.1 * scale : 0;

        // Sombra oval en el suelo (más alargada en el atardecer)
        const isSunset = config.timeOfDay === "sunset";
        ctx.fillStyle = isSunset ? "rgba(38, 14, 28, 0.36)" : "rgba(0, 0, 0, 0.32)";
        ctx.beginPath();
        ctx.ellipse(pos.x + (isSunset ? -4.5 * scale : 0), pos.y + 0.5, (isSunset ? 11 : 7.5) * scale, (isSunset ? 2.6 : 2.2) * scale, 0, 0, Math.PI * 2);
        ctx.fill();

        const facingDir = player.vx < -0.1 ? -1 : 1;
        const stripeColor = isNear ? "#2563eb" : "#dc2626";
        const hipY = pos.y - 7.4 * scale + bodyBob;

        // Pierna izquierda y pierna derecha con zancada continua al correr
        const strideL = isMoving ? Math.cos(phase) * 2.2 * scale : 0;
        const liftL = isMoving ? Math.max(0, Math.sin(phase)) * 2.7 * scale : 0;
        const kneeL = isMoving ? Math.max(0, Math.sin(phase)) * 1.2 * scale * facingDir : 0;

        const strideR = isMoving ? Math.cos(phase + Math.PI) * 2.2 * scale : 0;
        const liftR = isMoving ? Math.max(0, Math.sin(phase + Math.PI)) * 2.7 * scale : 0;
        const kneeR = isMoving ? Math.max(0, Math.sin(phase + Math.PI)) * 1.2 * scale * facingDir : 0;

        drawSingleLeg(pos.x - 2.3 * scale, hipY, pos.x - 2.5 * scale + strideL, pos.y - liftL, kneeL, scale, stripeColor, facingDir);
        drawSingleLeg(pos.x + 2.3 * scale, hipY, pos.x + 2.5 * scale + strideR, pos.y - liftR, kneeR, scale, stripeColor, facingDir);

        // Torso, camisa deportiva, pantaloneta blanca y cabeza anime chibi
        const upperSprite = isNear ? GIRL_P1_UPPER : GIRL_P2_UPPER;
        const flip = player.vx < -0.1;

        ctx.save();
        ctx.translate(pos.x, hipY + 1.1 * scale);
        if (flip) ctx.scale(-1, 1);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(upperSprite, -drawW / 2, -drawH, drawW, drawH);
        ctx.restore();

        drawRacket(pos.x, pos.y + bodyBob, scale, player.swingTimer, player.swingSide, isNear);
    }

    function displayBall() {
        const b = state.ball;
        if (!isOnline()) return b;
        const o = online.ballOff;
        return { ...b, x: b.x + o.x, y: b.y + o.y, z: Math.max(0, b.z + o.z) };
    }

    function drawBall() {
        const b = displayBall();
        const pos = project(b.x, b.y, b.z);

        // Estela en tiros rápidos / smash
        if (b.isSmash && state.phase === "rally") {
            for (let i = 0; i < b.trail.length; i++) {
                const tr = b.trail[i];
                const tp = project(tr.x, tr.y, tr.z);
                ctx.fillStyle = `rgba(253, 224, 71, ${(i + 1) / (b.trail.length * 1.8)})`;
                ctx.fillRect(Math.round(tp.x - 1), Math.round(tp.y - 1), 3, 3);
            }
        }

        // Sombra en el suelo
        const shadowSize = Math.max(2, Math.round(4 - b.z * 0.04));
        ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
        ctx.fillRect(Math.round(pos.x - shadowSize * 0.5), Math.round(pos.groundY - 1), shadowSize, 2);

        // Pelota pixel art amarillo-limón con contorno oscuro
        const bx = Math.round(pos.x);
        const by = Math.round(pos.y);
        const size = pos.scale > 0.85 ? 4 : 3;
        ctx.fillStyle = "#171322";
        ctx.fillRect(bx - Math.floor(size / 2) - 1, by - Math.floor(size / 2) - 1, size + 2, size + 2);
        ctx.fillStyle = b.isSmash ? "#fde047" : "#d9f99d";
        ctx.fillRect(bx - Math.floor(size / 2), by - Math.floor(size / 2), size, size);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx - Math.floor(size / 2), by - Math.floor(size / 2), 1, 1);
    }

    function drawParticlesAndCallout() {
        for (const pt of state.particles) {
            ctx.fillStyle = pt.color;
            ctx.fillRect(Math.round(pt.x), Math.round(pt.y), 2, 2);
        }

        if (state.callout) {
            const [text, sub] = String(state.callout.text).split("\n");
            ctx.save();
            ctx.font = "bold 12px monospace";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            // Sombra pixelada dura (estilo arcade 16-bit)
            ctx.fillStyle = "#0f172a";
            ctx.fillText(text, W / 2 + 2, 102);
            ctx.fillText(text, W / 2 - 1, 100);
            ctx.fillText(text, W / 2 + 1, 100);
            ctx.fillStyle = state.callout.color;
            ctx.fillText(text, W / 2, 100);
            if (sub) {
                // Segunda línea: placa oscura con el texto de la regla
                ctx.font = "bold 7px monospace";
                const w = Math.ceil(ctx.measureText(sub).width) + 10;
                ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
                ctx.fillRect(Math.round(W / 2 - w / 2), 110, w, 11);
                ctx.fillStyle = "#e2e8f0";
                ctx.fillText(sub, W / 2, 116);
            }
            ctx.restore();
        }
        drawSecondServeTag();
    }

    // Etiqueta "2º SAQUE" sobre quien saca mientras prepara el segundo saque
    function drawSecondServeTag() {
        if (!state.secondServe || (state.phase !== "serve_wait" && state.phase !== "serve_toss")) return;
        const srv = state.server === 1 ? state.p1 : state.p2;
        const pt = project(srv.x, srv.y, 0);
        const label = "2º SAQUE";
        ctx.save();
        ctx.font = "bold 7px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const w = Math.ceil(ctx.measureText(label).width) + 8;
        const x = Math.round(pt.x - w / 2);
        const y = Math.round(pt.y - 46 * pt.scale) - 10;
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(x - 1, y - 1, w + 2, 11);
        ctx.fillStyle = "#fde047";
        ctx.fillRect(x, y, w, 9);
        ctx.fillStyle = "#0f172a";
        ctx.fillText(label, x + w / 2, y + 5);
        ctx.restore();
    }

    function drawAimReticle() {
        if (!usesCursorAim() || !cursorAim.active) return;
        if (state.phase === "idle" || state.phase === "gameover") return;

        const targetY = (state.phase === "serve_wait" || state.phase === "serve_toss")
            ? Math.max(-0.92, Math.min(-0.22, cursorAim.y))
            : cursorAim.y;
        const pt = project(cursorAim.x, targetY, 0);
        const rx = Math.round(pt.x);
        const ry = Math.round(pt.y);
        const pulse = Math.floor(performance.now() / 220) % 2;
        const spread = 4 + pulse;
        const isSmashReady = keys.has("ShiftLeft") || keys.has("KeyX");
        const color = isSmashReady ? "#fde047" : "#6ee7b7";

        // Sombra oscura para contraste en cualquier pista
        ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
        ctx.fillRect(rx - spread - 1, ry - spread - 1, 4, 2);
        ctx.fillRect(rx + spread - 2, ry - spread - 1, 4, 2);
        ctx.fillRect(rx - spread - 1, ry + spread, 4, 2);
        ctx.fillRect(rx + spread - 2, ry + spread, 4, 2);

        // Mira pixel-art
        ctx.fillStyle = color;
        ctx.fillRect(rx - 1, ry - 1, 2, 2);
        ctx.fillRect(rx - spread, ry - spread, 3, 1);
        ctx.fillRect(rx - spread, ry - spread, 1, 3);
        ctx.fillRect(rx + spread - 2, ry - spread, 3, 1);
        ctx.fillRect(rx + spread, ry - spread, 1, 3);
        ctx.fillRect(rx - spread, ry + spread, 3, 1);
        ctx.fillRect(rx - spread, ry + spread - 2, 1, 3);
        ctx.fillRect(rx + spread - 2, ry + spread, 3, 1);
        ctx.fillRect(rx + spread, ry + spread - 2, 1, 3);
    }

    function drawUmpireBooth(cx, faceRight) {
        const base = project(cx, 0, 0);
        const bx = Math.round(base.x);
        const by = Math.round(base.y);
        const isSunset = config.timeOfDay === "sunset";
        const isRain = config.timeOfDay === "lluvia";
        const now = performance.now();

        // Sombra alargada en el suelo lateral
        ctx.fillStyle = isSunset ? "rgba(38, 14, 28, 0.36)" : "rgba(0, 0, 0, 0.28)";
        ctx.beginPath();
        ctx.ellipse(bx + (isSunset ? -7 : 0), by + 1, isSunset ? 15 : 10, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Patas altas totalmente blancas y escalerilla blanca del juez
        ctx.fillStyle = "#171322";
        ctx.fillRect(bx - 8, by - 22, 3, 22);
        ctx.fillRect(bx + 5, by - 22, 3, 22);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx - 7, by - 22, 1.5, 21);
        ctx.fillRect(bx + 6, by - 22, 1.5, 21);

        // Peldaños blancos de la escalera
        ctx.fillStyle = "#e2e8f0";
        for (let ry = by - 4; ry >= by - 19; ry -= 4) {
            ctx.fillRect(bx - 6, ry, 12, 1);
        }

        // Plataforma elevada totalmente blanca
        ctx.fillStyle = "#171322";
        ctx.fillRect(bx - 10, by - 24, 20, 3);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx - 9, by - 23, 18, 2);

        // Postes blancos de la caseta elevada
        ctx.fillStyle = "#171322";
        ctx.fillRect(bx - 9, by - 38, 2, 14);
        ctx.fillRect(bx + 7, by - 38, 2, 14);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx - 8.5, by - 38, 1, 14);
        ctx.fillRect(bx + 7.5, by - 38, 1, 14);

        // Supervisor / Árbitro sentado mirando la cancha
        const lookShift = state.ball.y < 0 ? -1 : 1;
        // Silla blanca
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(bx - 5, by - 29, 10, 5);
        // Saco del supervisor
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(bx - 4, by - 30, 8, 6);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx - 1, by - 30, 2, 3);
        // Cabeza y gorra blanca del supervisor
        ctx.fillStyle = "#171322";
        ctx.fillRect(bx - 3, by - 36, 6, 6);
        ctx.fillStyle = "#fcd5ce";
        ctx.fillRect(bx - 2, by - 34, 4, 3);
        // Ojos mirando hacia el peloteo
        ctx.fillStyle = "#171322";
        ctx.fillRect(bx + (faceRight ? 1 : -2), by - 33 + (lookShift < 0 ? 0 : 1), 1, 1);
        // Gorra blanca
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx - 3, by - 36, 6, 2);
        ctx.fillRect(bx + (faceRight ? 1 : -4), by - 35, 3, 1);

        // Barandilla delantera blanca
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx - 9, by - 26, 18, 1.5);

        // Techo / toldo totalmente blanco de casita alta
        ctx.fillStyle = "#171322";
        ctx.fillRect(bx - 12, by - 41, 24, 5);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx - 11, by - 40, 22, 3);
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(bx - 11, by - 38, 22, 1);

        // Luces/lámparas encendidas en la caseta del árbitro cuando llueve (shader de brillo visible)
        if (isRain) {
            const pulse = 0.5 + Math.sin(now * 0.008) * 0.5;
            const glowSize = 6 + pulse * 6;

            const lamas = [
                { x: bx - 7, y: by - 36, cx: bx - 5, cy: by - 34 },
                { x: bx + 4, y: by - 36, cx: bx + 6, cy: by - 34 },
                { x: bx - 2, y: by - 31, cx: bx, cy: by - 30 },
                { x: bx - 8, y: by - 25, cx: bx - 7, cy: by - 24 },
                { x: bx + 6, y: by - 25, cx: bx + 7, cy: by - 24 }
            ];

            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            for (const l of lamas) {
                // Halo exterior grande y tenue
                ctx.fillStyle = `rgba(253, 224, 71, ${0.12 * pulse})`;
                ctx.fillRect(l.cx - glowSize, l.cy - glowSize, glowSize * 2, glowSize * 2);
                // Halo medio
                ctx.fillStyle = `rgba(253, 224, 71, ${0.35 * pulse})`;
                ctx.fillRect(l.cx - glowSize * 0.5, l.cy - glowSize * 0.5, glowSize, glowSize);
                // Núcleo brillante
                ctx.fillStyle = "#fde047";
                ctx.fillRect(l.cx - 1, l.cy - 1, 3, 3);
            }
            ctx.restore();
        }
    }

    function drawUmpireTowers() {
        drawUmpireBooth(-1.46, true);
        drawUmpireBooth(1.46, false);
    }

    function drawSunsetShader() {
        if (config.timeOfDay !== "sunset") return;
        const now = performance.now();
        const ts = window.tennisSunset;
        const sunC = ts ? ts.color(now) : [233, 138, 50];
        const tint = (a) => (ts ? ts.rgba(sunC, a) : `rgba(245, 130, 50, ${a})`);
        const leafTones = ts ? [ts.rgba(ts.light(sunC, 0.3)), ts.rgba(sunC), ts.rgba(ts.dark(sunC, 0.3))] : null;

        // 1. Hojas de otoño cayendo y flotando suavemente (con los tonos del color actual)
        let leafIdx = 0;
        for (const lf of autumnLeaves) {
            const lx = Math.round(lf.x);
            const ly = Math.round(lf.y);
            ctx.fillStyle = "rgba(38, 14, 28, 0.28)";
            ctx.fillRect(lx - 1, ly + 4, 2, 1);
            ctx.fillStyle = "#171322";
            ctx.fillRect(lx - 1, ly - 1, 3, 3);
            ctx.fillStyle = leafTones ? leafTones[leafIdx++ % 3] : lf.color;
            ctx.fillRect(lx - 1, ly, 2, 2);
            ctx.fillRect(lx, ly - 1, 1, 2);
        }

        // 2. Baño de color cálido otoñal
        ctx.save();
        ctx.fillStyle = tint(0.16);
        ctx.fillRect(0, 0, W, H);

        // 3. Shader aditivo de resplandor solar y rayos diagonales (Komorebi de tarde)
        ctx.globalCompositeOperation = "lighter";
        const sunGlow = ctx.createRadialGradient(258, 13, 4, 258, 13, 220);
        sunGlow.addColorStop(0, ts ? ts.rgba(ts.light(sunC, 0.5), 0.36) : "rgba(255, 232, 140, 0.36)");
        sunGlow.addColorStop(0.45, tint(0.16));
        sunGlow.addColorStop(1, tint(0));
        ctx.fillStyle = sunGlow;
        ctx.fillRect(0, 0, W, H);

        const rayPulse = 0.065 + Math.sin(now * 0.0018) * 0.02;
        ctx.fillStyle = ts ? ts.rgba(ts.light(sunC, 0.45), rayPulse) : `rgba(255, 214, 120, ${rayPulse})`;
        ctx.beginPath();
        ctx.moveTo(220, 0);
        ctx.lineTo(275, 0);
        ctx.lineTo(135, H);
        ctx.lineTo(55, H);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(280, 0);
        ctx.lineTo(320, 0);
        ctx.lineTo(255, H);
        ctx.lineTo(190, H);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // 4. Viñeta suave de atardecer en los bordes
        const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, 75, W * 0.5, H * 0.5, 215);
        vig.addColorStop(0, "rgba(0, 0, 0, 0)");
        vig.addColorStop(1, "rgba(42, 14, 42, 0.28)");
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, W, H);
    }

    function drawRainShader() {
        if (config.timeOfDay !== "lluvia") return;

        // 1. Gotas de lluvia cayendo verticalmente
        ctx.strokeStyle = "rgba(174, 194, 224, 0.5)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const drop of rainDrops) {
            const x = Math.round(drop.x);
            const y = Math.round(drop.y);
            ctx.moveTo(x, y);
            ctx.lineTo(x - 1, y + drop.length);
        }
        ctx.stroke();

        // 2. Baño de color azul grisáceo (humedad)
        ctx.save();
        ctx.fillStyle = "rgba(30, 46, 68, 0.22)";
        ctx.fillRect(0, 0, W, H);

        // 3. Resplandor tenue de tormenta en el centro
        ctx.globalCompositeOperation = "lighter";
        const rainGlow = ctx.createRadialGradient(W * 0.45, H * 0.42, 25, W * 0.45, H * 0.42, 210);
        rainGlow.addColorStop(0, "rgba(140, 180, 220, 0.14)");
        rainGlow.addColorStop(1, "rgba(140, 180, 220, 0)");
        ctx.fillStyle = rainGlow;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();

        // 4. Viñeta oscura de tormenta en los bordes
        const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, 55, W * 0.5, H * 0.5, 220);
        vig.addColorStop(0, "rgba(0, 0, 0, 0)");
        vig.addColorStop(1, "rgba(10, 20, 35, 0.4)");
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, W, H);
    }

    function render() {
        if (!ctx || !state) return;
        ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
        ctx.imageSmoothingEnabled = false;

        drawCourt();
        drawAimReticle();

        // Orden de profundidad (Y-sorting): jugador lejano -> casitas altas y red -> pelota/jugador cercano
        drawPlayerEntity(state.p2, false);
        drawUmpireTowers();
        if (displayBall().y < 0) {
            drawBall();
            drawNet();
        } else {
            drawNet();
            drawBall();
        }
        drawPlayerEntity(state.p1, true);
        drawSunsetShader();
        drawRainShader();
        drawParticlesAndCallout();
        drawOnlinePause();
    }

    function loop(now) {
        // La demo del inicio no trabaja cuando no se ve
        if (demoMode && !heroVisible) {
            lastTime = now;
            rafId = requestAnimationFrame(loop);
            return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        update(dt);
        render();

        rafId = requestAnimationFrame(loop);
    }

    function onKeyDown(e) {
        const tag = e.target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
            e.preventDefault();
        }
        // Enter sobre un botón enfocado lo "pulsaría": en el juego no lo queremos
        if ((e.code === "Enter" || e.code === "NumpadEnter") && tag === "BUTTON") {
            e.preventDefault();
            e.target.blur();
        }

        if (e.code === "KeyF" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && tag !== "BUTTON") {
            toggleFullscreen();
            return;
        }
        if (e.code === "Escape" && pseudoFs) {
            toggleFullscreen();
            return;
        }

        if (!keys.has(e.code)) {
            keys.add(e.code);

            if (state && state.phase === "idle" && (e.code === "Space" || e.code === "KeyZ" || e.code === "Enter")) {
                ensureAudio();
                // En online el partido empieza cuando los dos están listos
                if (config.mode !== "online") setupServe();
                return;
            }

            // Disparo Jugador 1: Espacio o Z (normal), ShiftLeft o X (Smash)
            if (e.code === "Space" || e.code === "KeyZ") {
                const { dx, dy } = readLocalMove();
                localSwing(false, dx, dy);
            } else if (e.code === "ShiftLeft" || e.code === "KeyX") {
                const { dx, dy } = readLocalMove();
                localSwing(true, dx, dy);
            }

            // Disparo Jugador 2 en modo local: Enter (normal) o ShiftRight (Smash)
            if (config.mode === "pvp") {
                if (e.code === "Enter" || e.code === "NumpadEnter") {
                    const dx = (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
                    const dy = (keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0);
                    trySwing(2, false, dx, dy);
                } else if (e.code === "ShiftRight") {
                    const dx = (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
                    const dy = (keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0);
                    trySwing(2, true, dx, dy);
                }
            }
        }
    }

    function onKeyUp(e) {
        keys.delete(e.code);
        // Evita que Espacio "pulse" un botón que tenga el foco
        if (e.code === "Space" && e.target?.tagName === "BUTTON") e.preventDefault();
    }

    function onCanvasPointerMove(e) {
        updateCursorFromClient(e.clientX, e.clientY);
    }

    // =====================================================================
    //  CONTROLES TÁCTILES — todo en JS (antes pasaban por el servidor de Blazor y llegaban tarde)
    //  · [data-touch-stick]: joystick analógico (arrastrar el dedo, admite diagonales)
    //  · [data-touch-swing="hit|smash"]: golpea en cuanto se toca (pointerdown), no al soltar
    // =====================================================================
    let stickEl = null;
    let stickPointer = null;

    function updateStick(e) {
        if (!stickEl) return;
        const r = stickEl.getBoundingClientRect();
        let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
        let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
        const m = Math.hypot(dx, dy);
        if (m > 1) { dx /= m; dy /= m; }
        if (m < 0.22) { dx = 0; dy = 0; }
        touchState.dx = dx;
        touchState.dy = dy;
        const knob = stickEl.querySelector(".stick-knob");
        if (knob) knob.style.transform = `translate(${(dx * 60).toFixed(1)}%, ${(dy * 60).toFixed(1)}%)`;
    }

    function releaseStick() {
        if (stickEl) {
            const knob = stickEl.querySelector(".stick-knob");
            if (knob) knob.style.transform = "";
            stickEl.classList.remove("active");
        }
        stickEl = null;
        stickPointer = null;
        touchState.dx = 0;
        touchState.dy = 0;
    }

    function touchSwing(isSmash) {
        ensureAudio();
        if (!state) return;
        if (state.phase === "idle") {
            // Como "Empezar partido" (en online lo arranca el servidor)
            if (config.mode !== "online") {
                state = createInitialState();
                lastTimerSyncSec = -1;
                setupServe();
            }
            return;
        }
        if (isSmash) touchState.smash = true;
        else touchState.swing = true;
    }

    function onTouchPointerDown(e) {
        const stick = e.target?.closest?.("[data-touch-stick]");
        if (stick) {
            e.preventDefault();
            stickEl = stick;
            stickPointer = e.pointerId;
            stick.classList.add("active");
            try { stick.setPointerCapture(e.pointerId); } catch { }
            updateStick(e);
            return;
        }
        const btn = e.target?.closest?.("[data-touch-swing]");
        if (btn) {
            e.preventDefault();
            btn.classList.add("pressed");
            setTimeout(() => btn.classList.remove("pressed"), 140);
            touchSwing(btn.getAttribute("data-touch-swing") === "smash");
        }
    }

    function onTouchPointerMove(e) {
        if (e.pointerId === stickPointer) updateStick(e);
    }

    function onTouchPointerUp(e) {
        if (e.pointerId === stickPointer) releaseStick();
    }

    function onCanvasMouseDown(e) {
        if (!usesCursorAim()) return;
        if (e.pointerType === "touch") e.preventDefault();
        ensureAudio();
        updateCursorFromClient(e.clientX, e.clientY);

        if (state && state.phase === "idle") {
            if (config.mode !== "online") setupServe();
            return;
        }
        if (e.button === 0 || e.button === 2) {
            const isSmash = e.button === 2 || keys.has("ShiftLeft") || keys.has("KeyX");
            localSwing(isSmash, 0, 0);
        }
    }

    // =====================================================================
    //  PANTALLA COMPLETA (tecla F o botón con data-tennis-fs)
    //  Usa la Fullscreen API; si el navegador no la soporta (p. ej. iPhone) cae a un
    //  modo "pseudo" que fija el escenario sobre toda la ventana.
    // =====================================================================
    let stageEl = null;
    let backdropEl = null;
    let pseudoFs = false;

    const isFullscreen = () => !!stageEl && (document.fullscreenElement === stageEl || pseudoFs);

    function syncBackdrop() {
        if (window.tennisBackdrop && isFullscreen()) {
            window.tennisBackdrop.setTheme(config.court, config.timeOfDay);
        }
    }

    function onFullscreenChange() {
        if (!stageEl) return;
        const on = isFullscreen();
        if (on) stageEl.setAttribute("data-fs", pseudoFs ? "pseudo" : "native");
        else stageEl.removeAttribute("data-fs");
        document.documentElement.classList.toggle("tennis-fs-lock", on);

        if (on && window.tennisBackdrop && backdropEl) {
            window.tennisBackdrop.start(backdropEl, config.court, config.timeOfDay);
        } else if (!on && window.tennisBackdrop) {
            window.tennisBackdrop.stop();
        }
        if (dotNetRef) dotNetRef.invokeMethodAsync("OnFullscreenChanged", on).catch(() => {});
    }

    async function toggleFullscreen() {
        if (!stageEl) return;
        if (isFullscreen()) {
            if (document.fullscreenElement) {
                try { await document.exitFullscreen(); } catch { }
            }
            pseudoFs = false;
            onFullscreenChange();
            return;
        }
        if (stageEl.requestFullscreen) {
            try {
                await stageEl.requestFullscreen({ navigationUI: "hide" });
                return; // onFullscreenChange llega por el evento
            } catch { }
        }
        pseudoFs = true;
        onFullscreenChange();
    }

    function onFsButtonClick(e) {
        if (e.target?.closest?.("[data-tennis-fs]")) {
            e.preventDefault();
            toggleFullscreen();
        }
    }

    function onVisibilityChange() {
        if (isOnline()) sendToHub("Visibilidad", document.hidden);
        if (!audioCtx || !masterGain) return;
        const hidden = document.hidden;
        masterGain.gain.setTargetAtTime((muted || hidden) ? 0 : 0.88, audioCtx.currentTime, 0.06);
        if (hidden) {
            stopAllMusic();
            stopCrowdAmbience();
        } else if (!muted) {
            startCrowdAmbience();
            setMusicMode();
        }
    }

    window.tennisGame = {
        init(canvasEl, netRef, initialConfig) {
            this.dispose();
            if (window.tennisHero) window.tennisHero.dispose();
            demoMode = false;
            cursorAim.active = false;
            canvas = canvasEl;
            dotNetRef = netRef;
            if (initialConfig) {
                config = { ...config, ...initialConfig };
            }

            renderScale = PIXEL_SCALE;
            canvas.width = W * renderScale;
            canvas.height = H * PIXEL_SCALE;
            ctx = canvas.getContext("2d");
            ctx.setTransform(PIXEL_SCALE, 0, 0, PIXEL_SCALE, 0, 0);
            ctx.imageSmoothingEnabled = false;

            state = createInitialState();
            lastTimerSyncSec = -1;
            setupServe();
            state.phase = "idle";
            pushHud();

            window.addEventListener("keydown", onKeyDown);
            window.addEventListener("keyup", onKeyUp);
            document.addEventListener("click", blurClickedButton, true);
            document.addEventListener("click", onFsButtonClick);
            document.addEventListener("fullscreenchange", onFullscreenChange);
            canvas.addEventListener("pointermove", onCanvasPointerMove);
            canvas.addEventListener("pointerdown", onCanvasMouseDown);
            document.addEventListener("pointerdown", onTouchPointerDown, { passive: false });
            document.addEventListener("pointermove", onTouchPointerMove);
            document.addEventListener("pointerup", onTouchPointerUp);
            document.addEventListener("pointercancel", onTouchPointerUp);
            if (!visibilityBound) {
                document.addEventListener("visibilitychange", onVisibilityChange);
                visibilityBound = true;
            }

            // Bloquear click derecho y selección de texto en toda la página
            document.addEventListener("contextmenu", blockInteractions, true);
            document.addEventListener("selectstart", blockInteractions, true);
            document.addEventListener("dragstart", blockInteractions, true);
            document.addEventListener("copy", blockInteractions, true);
            document.addEventListener("cut", blockInteractions, true);
            document.addEventListener("paste", blockInteractions, true);

            lastTime = performance.now();
            rafId = requestAnimationFrame(loop);
        },

        startMatch(newConfig) {
            if (newConfig) config = { ...config, ...newConfig };
            if (config.mode === "online") return; // en online lo arranca el servidor
            ensureAudio();
            state = createInitialState();
            lastTimerSyncSec = -1;
            setupServe();
        },

        updateConfig(newConfig) {
            if (!newConfig) return;
            const prevTime = config.timeOfDay;
            config = { ...config, ...newConfig };
            if (prevTime !== config.timeOfDay) {
                setMusicMode();
            }
            syncBackdrop();
        },

        setStage(stage, backdrop) {
            stageEl = stage || null;
            backdropEl = backdrop || null;
        },

        toggleFullscreen() {
            return toggleFullscreen();
        },

        setMuted(val) {
            muted = !!val;
            if (audioCtx && masterGain) {
                masterGain.gain.setTargetAtTime((muted || document.hidden) ? 0 : 0.88, audioCtx.currentTime, 0.06);
            }
            if (muted) {
                stopAllMusic();
                stopCrowdAmbience();
            } else if (audioCtx) {
                setMusicMode();
            }
        },

        setTouchMove(dx, dy) {
            touchState.dx = dx;
            touchState.dy = dy;
        },

        triggerTouchSwing(isSmash) {
            ensureAudio();
            if (isSmash) touchState.smash = true;
            else touchState.swing = true;
        },

        resetIdle() {
            resetToIdle();
        },

        // Solo lectura, para depurar desde la consola: tennisGame.debugInfo()
        debugInfo() {
            if (!state) return null;
            const b = state.ball;
            return {
                mode: config.mode,
                slot: online.slot,
                phase: state.phase,
                server: state.server,
                rttMs: Math.round(online.rtt * 1000),
                me: { x: r3(state.p1.x), y: r3(state.p1.y), vx: r3(state.p1.vx), anim: r3(state.p1.animTimer), points: state.p1.points, games: state.p1.games },
                rival: { x: r3(state.p2.x), y: r3(state.p2.y), points: state.p2.points, games: state.p2.games },
                ball: { x: r3(b.x), y: r3(b.y), z: r3(b.z), vy: r3(b.vy), lastHitter: b.lastHitter, bounces: b.bouncesOnSide },
                drawnBall: (() => { const d = displayBall(); return { x: r3(d.x), y: r3(d.y), z: r3(d.z) }; })(),
                rallyHits: state.rallyHits,
                paused: online.paused
            };
        },

        // ---- Online ----
        async onlineCreate(name, playerId) {
            await leaveOnline();
            try {
                await ensureConnection();
            } catch {
                return publicResult({ ok: false, error: "No se pudo conectar con el servidor." });
            }
            const res = await online.connection.invoke("CrearSala", name || "", playerId || "");
            if (res && res.ok) startOnlineSession(res);
            return publicResult(res);
        },

        async onlineJoin(code, name, playerId) {
            await leaveOnline();
            try {
                await ensureConnection();
            } catch {
                return publicResult({ ok: false, error: "No se pudo conectar con el servidor." });
            }
            const res = await online.connection.invoke("UnirseSala", code || "", name || "", playerId || "");
            if (res && res.ok) {
                startOnlineSession(res);
                ensureAudio();
            } else {
                const conn = online.connection;
                online.connection = null;
                try { await conn?.stop(); } catch { }
            }
            return publicResult(res);
        },

        // Tras recargar la página: vuelve a la sala guardada en sessionStorage (si sigue viva)
        async onlineResume() {
            const saved = loadOnlineSession();
            if (!saved) return null;
            try {
                await ensureConnection();
                const res = await online.connection.invoke("Reconectar", saved.code, saved.token);
                if (res && res.ok) {
                    startOnlineSession(res);
                    return publicResult(res);
                }
            } catch { }
            clearOnlineSession();
            const conn = online.connection;
            online.connection = null;
            try { await conn?.stop(); } catch { }
            return null;
        },

        async onlineLeave() {
            await leaveOnline();
        },

        onlineReady(ready) {
            sendToHub("Listo", !!ready);
        },

        onlineConfigure(court, timeOfDay, gamesToWin) {
            sendToHub("Configurar", court, timeOfDay, gamesToWin | 0);
        },

        dispose() {
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            if (online.connection || online.slot) {
                leaveOnline();
            }
            stopAllMusic();
            stopCrowdAmbience();
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
            document.removeEventListener("click", blurClickedButton, true);
            document.removeEventListener("click", onFsButtonClick);
            document.removeEventListener("pointerdown", onTouchPointerDown);
            document.removeEventListener("pointermove", onTouchPointerMove);
            document.removeEventListener("pointerup", onTouchPointerUp);
            document.removeEventListener("pointercancel", onTouchPointerUp);
            releaseStick();
            document.removeEventListener("fullscreenchange", onFullscreenChange);
            if (isFullscreen()) {
                if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                pseudoFs = false;
                document.documentElement.classList.remove("tennis-fs-lock");
            }
            if (window.tennisBackdrop) window.tennisBackdrop.stop();
            stageEl = null;
            backdropEl = null;
            if (visibilityBound) {
                document.removeEventListener("visibilitychange", onVisibilityChange);
                document.removeEventListener("contextmenu", blockInteractions, true);
                document.removeEventListener("selectstart", blockInteractions, true);
                document.removeEventListener("dragstart", blockInteractions, true);
                document.removeEventListener("copy", blockInteractions, true);
                document.removeEventListener("cut", blockInteractions, true);
                document.removeEventListener("paste", blockInteractions, true);
                visibilityBound = false;
            }
            if (canvas) {
                canvas.removeEventListener("pointermove", onCanvasPointerMove);
                canvas.removeEventListener("pointerdown", onCanvasMouseDown);
            }
            keys.clear();
            canvas = null;
            ctx = null;
            dotNetRef = null;
        }
    };

    window.tennisHero = {
        init(canvasEl) {
            if (!canvasEl) return;
            window.tennisGame.dispose();
            this.dispose();

            demoMode = true;
            cursorAim.active = false;
            canvas = canvasEl;
            dotNetRef = null;
            config = {
                mode: "cpu",
                difficulty: "pro",
                court: "grass",
                timeOfDay: "day",
                gamesToWin: 3,
                jugador1Name: "P1"
            };

            renderScale = 1;
            canvas.width = W * renderScale;
            canvas.height = H * renderScale;
            ctx = canvas.getContext("2d");
            ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
            ctx.imageSmoothingEnabled = false;

            state = createInitialState();
            lastTimerSyncSec = -1;
            setupServe();
            heroVisible = true;
            heroIo = new IntersectionObserver(([en]) => { heroVisible = en.isIntersecting; });
            heroIo.observe(canvas);
            lastTime = performance.now();
            rafId = requestAnimationFrame(loop);
        },

        dispose() {
            if (!demoMode) return;
            demoMode = false;
            heroIo?.disconnect();
            heroIo = null;
            heroVisible = true;
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            canvas = null;
            ctx = null;
            dotNetRef = null;
        }
    };
})();
