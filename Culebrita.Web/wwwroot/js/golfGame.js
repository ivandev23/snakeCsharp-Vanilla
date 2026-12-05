(() => {
    const W = 320;
    const H = 220;
    const RENDER_SCALE = 3; // 960x660 HD nítido con antialiasing real
    const HORIZON_Y = 58;
    const GROUND_H = H - HORIZON_Y;
    const GRAVITY = 42;

    const CLUBS = {
        driver: { id: "driver", name: "Driver", maxDist: 560, minDist: 75,  loft: 0.48, bounce: 0.34, rollDrag: 3.8 },
        iron:   { id: "iron",   name: "Hierro", maxDist: 340, minDist: 40,  loft: 0.64, bounce: 0.28, rollDrag: 4.8 },
        wedge:  { id: "wedge",  name: "Wedge",  maxDist: 160, minDist: 6.0, loft: 0.88, bounce: 0.16, rollDrag: 7.2 },
        putter: { id: "putter", name: "Putter", maxDist: 55,  minDist: 0.8, loft: 0.0,  bounce: 0.0,  rollDrag: 2.5 }
    };

    const THEMES = {
        day: {
            skyTop: "#0f4c81", skyMid: "#38bdf8", skyBot: "#d9f2ff",
            sunCore: "#fffbeb", sunGlow: "rgba(253, 224, 71, 0.35)",
            cloud: "rgba(255, 255, 255, 0.68)",
            mtnFar: "#547292", mtnNear: "#2c4c63",
            haze: "rgba(217, 242, 255, 0.42)",
            roughA: "#165c36", roughB: "#1a693d",
            fairA: "#22a957", fairB: "#26ba61",
            greenA: "#4ade80", greenB: "#34d399", greenRim: "rgba(187, 247, 208, 0.6)",
            sand: "#f5deb3", sandEdge: "#b48a4e",
            waterA: "#0369a1", waterB: "#0ea5e9", waterShore: "#bae6fd",
            moteColor: "rgba(255, 255, 255, 0.55)"
        },
        sunset: {
            skyTop: "#1f0d38", skyMid: "#be185d", skyBot: "#fdba74",
            sunCore: "#fef08a", sunGlow: "rgba(251, 146, 60, 0.42)",
            cloud: "rgba(254, 215, 170, 0.42)",
            mtnFar: "#581c67", mtnNear: "#311042",
            haze: "rgba(253, 186, 116, 0.35)",
            roughA: "#14492d", roughB: "#175434",
            fairA: "#1e934d", fairB: "#22a457",
            greenA: "#34d399", greenB: "#10b981", greenRim: "rgba(254, 240, 138, 0.48)",
            sand: "#fde08d", sandEdge: "#9a6725",
            waterA: "#1e3a8a", waterB: "#60a5fa", waterShore: "#fbcfe8",
            moteColor: "rgba(254, 240, 138, 0.65)"
        },
        night: {
            skyTop: "#050811", skyMid: "#0f172a", skyBot: "#1e3a5f",
            sunCore: "#f8fafc", sunGlow: "rgba(186, 230, 253, 0.25)",
            cloud: "rgba(148, 163, 184, 0.16)",
            mtnFar: "#1e293b", mtnNear: "#0f172a",
            haze: "rgba(30, 58, 95, 0.4)",
            roughA: "#064030", roughB: "#074c39",
            fairA: "#05825e", fairB: "#06966d",
            greenA: "#10b981", greenB: "#34d399", greenRim: "rgba(167, 243, 208, 0.45)",
            sand: "#d6b873", sandEdge: "#7c5e27",
            waterA: "#0c4a6e", waterB: "#0284c7", waterShore: "#38bdf8",
            moteColor: "rgba(167, 243, 208, 0.72)"
        }
    };

    const FLOWER_COLORS = ["#fef08a", "#f472b6", "#ffffff", "#fb923c", "#60a5fa"];
    const SHIRT_COLORS = ["#ef4444", "#3b82f6", "#f59e0b", "#ec4899", "#8b5cf6", "#06b6d4", "#f8fafc", "#10b981"];

    const HOLES = [
        {
            num: 1, par: 4, length: 1500, cupX: 0, cupZ: 1500, greenR: 22,
            curve: 14, fairW: 48,
            bunkers: [{ x: -24, z: 680, rx: 11, rz: 32 }, { x: 26, z: 1465, rx: 10, rz: 24 }],
            waters: [{ x: 24, z: 980, rx: 14, rz: 48 }],
            rivers: [{ side: -1, zStart: 90, zEnd: 1410, width: 13, offset: 57, phase: 0.4 }],
            trees: []
        },
        {
            num: 2, par: 4, length: 1800, cupX: 16, cupZ: 1800, greenR: 22,
            curve: 22, fairW: 48,
            bunkers: [{ x: -22, z: 820, rx: 11, rz: 34 }, { x: 28, z: 1765, rx: 10, rz: 25 }],
            waters: [{ x: -24, z: 1280, rx: 15, rz: 54 }],
            rivers: [{ side: 1, zStart: 110, zEnd: 1700, width: 13, offset: 57, phase: 1.2 }],
            trees: []
        },
        {
            num: 3, par: 5, length: 2200, cupX: -14, cupZ: 2200, greenR: 24,
            curve: -24, fairW: 50,
            bunkers: [{ x: 24, z: 950, rx: 12, rz: 36 }, { x: -26, z: 2155, rx: 10, rz: 26 }, { x: 18, z: 2215, rx: 9, rz: 22 }],
            waters: [{ x: 0, z: 540, rx: 20, rz: 38 }, { x: 24, z: 1620, rx: 14, rz: 52 }],
            rivers: [
                { side: -1, zStart: 80, zEnd: 1120, width: 13, offset: 59, phase: 0.2 },
                { side: 1, zStart: 1080, zEnd: 2100, width: 13, offset: 59, phase: 2.1 }
            ],
            trees: []
        },
        {
            num: 4, par: 3, length: 1200, cupX: 10, cupZ: 1200, greenR: 21,
            curve: 12, fairW: 46,
            bunkers: [{ x: -18, z: 1165, rx: 10, rz: 24 }, { x: 26, z: 1205, rx: 9, rz: 22 }],
            waters: [{ x: 4, z: 740, rx: 22, rz: 46 }],
            rivers: [{ side: 1, zStart: 80, zEnd: 1120, width: 12, offset: 55, phase: 0.8 }],
            trees: []
        },
        {
            num: 5, par: 5, length: 2600, cupX: -12, cupZ: 2600, greenR: 25,
            curve: 26, fairW: 52,
            bunkers: [{ x: -24, z: 880, rx: 12, rz: 36 }, { x: 26, z: 1680, rx: 12, rz: 38 }, { x: -28, z: 2555, rx: 11, rz: 26 }],
            waters: [{ x: 24, z: 1180, rx: 15, rz: 58 }, { x: -24, z: 2120, rx: 15, rz: 50 }],
            rivers: [{ side: -1, zStart: 100, zEnd: 2480, width: 14, offset: 61, phase: 1.5 }],
            trees: []
        },
        {
            num: 6, par: 4, length: 1900, cupX: 0, cupZ: 1900, greenR: 22,
            curve: -18, fairW: 48,
            bunkers: [{ x: -24, z: 1855, rx: 10, rz: 24 }, { x: 24, z: 1855, rx: 10, rz: 24 }],
            waters: [{ x: -22, z: 860, rx: 15, rz: 52 }, { x: 22, z: 1420, rx: 15, rz: 48 }],
            rivers: [{ side: 1, zStart: 90, zEnd: 1810, width: 13, offset: 57, phase: 0.6 }],
            trees: []
        }
    ];

    const HOLES_EXTREME = [
        {
            num: 1, par: 8, length: 4000, cupX: 0, cupZ: 4000, greenR: 25,
            curve: 34, fairW: 48, hasMountains: true, hasRain: true,
            bunkers: [
                { x: -24, z: 920, rx: 12, rz: 38 },
                { x: 26, z: 1850, rx: 13, rz: 42 },
                { x: -22, z: 2950, rx: 12, rz: 40 },
                { x: 24, z: 3945, rx: 11, rz: 28 }
            ],
            waters: [
                { x: 22, z: 1340, rx: 16, rz: 54 },
                { x: -20, z: 2420, rx: 16, rz: 58 },
                { x: 18, z: 3420, rx: 15, rz: 50 }
            ],
            rivers: [
                { side: -1, zStart: 120, zEnd: 2100, width: 14, offset: 58, phase: 0.3 },
                { side: 1, zStart: 2050, zEnd: 3900, width: 14, offset: 58, phase: 1.7 }
            ],
            obstacles: [
                { x: 14, z: 460, r: 3.4, h: 6.5, kind: "boulder" },
                { x: -16, z: 780, r: 2.3, h: 11, kind: "pine" },
                { x: 20, z: 1160, r: 3.8, h: 7.2, kind: "boulder" },
                { x: -12, z: 1620, r: 2.4, h: 11, kind: "pine" },
                { x: 12, z: 2140, r: 3.6, h: 6.8, kind: "boulder" },
                { x: -18, z: 2680, r: 3.9, h: 7.4, kind: "boulder" },
                { x: 16, z: 3180, r: 2.4, h: 11, kind: "pine" },
                { x: -14, z: 3650, r: 3.5, h: 6.8, kind: "boulder" }
            ],
            trees: []
        },
        {
            num: 2, par: 9, length: 4400, cupX: 20, cupZ: 4400, greenR: 26,
            curve: -38, fairW: 48, hasMountains: true, hasRain: true,
            bunkers: [
                { x: 22, z: 980, rx: 12, rz: 38 },
                { x: -24, z: 2100, rx: 13, rz: 44 },
                { x: 24, z: 3250, rx: 13, rz: 42 },
                { x: -12, z: 4345, rx: 11, rz: 28 }
            ],
            waters: [
                { x: -22, z: 1480, rx: 17, rz: 58 },
                { x: 22, z: 2740, rx: 17, rz: 60 },
                { x: -16, z: 3780, rx: 16, rz: 54 }
            ],
            rivers: [
                { side: 1, zStart: 120, zEnd: 2350, width: 14, offset: 58, phase: 0.9 },
                { side: -1, zStart: 2300, zEnd: 4300, width: 14, offset: 58, phase: 2.2 }
            ],
            obstacles: [
                { x: -14, z: 510, r: 3.6, h: 6.8, kind: "boulder" },
                { x: 18, z: 900, r: 2.4, h: 11, kind: "pine" },
                { x: -16, z: 1320, r: 3.8, h: 7.2, kind: "boulder" },
                { x: 14, z: 1840, r: 3.5, h: 6.8, kind: "boulder" },
                { x: -20, z: 2460, r: 2.4, h: 11, kind: "pine" },
                { x: 16, z: 2980, r: 3.8, h: 7.4, kind: "boulder" },
                { x: -14, z: 3520, r: 2.3, h: 11, kind: "pine" },
                { x: 12, z: 4040, r: 3.5, h: 6.8, kind: "boulder" }
            ],
            trees: []
        },
        {
            num: 3, par: 10, length: 4800, cupX: -18, cupZ: 4800, greenR: 26,
            curve: 42, fairW: 50, hasMountains: true, hasRain: true,
            bunkers: [
                { x: -24, z: 1100, rx: 13, rz: 40 },
                { x: 26, z: 2280, rx: 14, rz: 44 },
                { x: -24, z: 3520, rx: 13, rz: 42 },
                { x: 14, z: 4740, rx: 11, rz: 30 }
            ],
            waters: [
                { x: 24, z: 1640, rx: 17, rz: 60 },
                { x: -24, z: 2920, rx: 18, rz: 62 },
                { x: 20, z: 4160, rx: 16, rz: 56 }
            ],
            rivers: [
                { side: -1, zStart: 100, zEnd: 2500, width: 15, offset: 60, phase: 0.5 },
                { side: 1, zStart: 2450, zEnd: 4680, width: 15, offset: 60, phase: 1.9 }
            ],
            obstacles: [
                { x: 16, z: 540, r: 3.7, h: 7.0, kind: "boulder" },
                { x: -18, z: 960, r: 2.4, h: 11, kind: "pine" },
                { x: 18, z: 1460, r: 3.9, h: 7.4, kind: "boulder" },
                { x: -16, z: 2020, r: 2.4, h: 11, kind: "pine" },
                { x: 20, z: 2640, r: 3.8, h: 7.2, kind: "boulder" },
                { x: -14, z: 3240, r: 3.6, h: 6.8, kind: "boulder" },
                { x: 16, z: 3840, r: 2.4, h: 11, kind: "pine" },
                { x: -16, z: 4420, r: 3.7, h: 7.0, kind: "boulder" }
            ],
            trees: []
        }
    ];

    function activeHoles() {
        return config.circuit === "4K" ? HOLES_EXTREME : HOLES;
    }

    function isRainyMode() {
        return config.circuit === "4K";
    }

    const CLOUDS = [
        { x: 42, y: 20, w: 38, h: 11, speed: 1.8 },
        { x: 150, y: 14, w: 48, h: 13, speed: 1.2 },
        { x: 255, y: 24, w: 34, h: 10, speed: 2.1 }
    ];

    let canvas = null;
    let ctx = null;
    let dotNetRef = null;
    let rafId = null;
    let lastTime = 0;
    let demoMode = false;
    let muted = false;
    let audioCtx = null;
    let noiseBuffer = null;
    let sfxMaster = null;
    let bgMusic = null;

    let config = {
        circuit: "3H",   // "3H" | "6H"
        theme: "day",    // "day" | "sunset" | "night"
        club: "driver"
    };

    let playerProfile = {
        name: "",
        photoUrl: "",
        img: null,
        imgLoaded: false
    };

    function setPlayerProfile(name, photoUrl) {
        playerProfile.name = name || "";
        const nextUrl = photoUrl || "";
        if (nextUrl === playerProfile.photoUrl) return;
        playerProfile.photoUrl = nextUrl;
        playerProfile.imgLoaded = false;
        if (!nextUrl) {
            playerProfile.img = null;
            return;
        }
        const img = new Image();
        img.onload = () => {
            if (playerProfile.photoUrl === nextUrl) {
                playerProfile.img = img;
                playerProfile.imgLoaded = true;
            }
        };
        img.onerror = () => {
            if (playerProfile.photoUrl === nextUrl) {
                playerProfile.img = null;
                playerProfile.imgLoaded = false;
            }
        };
        img.src = nextUrl;
    }

    function formatHudClock(secTotal) {
        const s = Math.max(0, Math.floor(secTotal || 0));
        const mm = String(Math.floor(s / 60)).padStart(2, "0");
        const ss = String(s % 60).padStart(2, "0");
        return `${mm}:${ss}`;
    }

    let state = null;

    function syncMusic() {
        if (demoMode) return;
        if (!bgMusic) {
            bgMusic = new Audio("/music/golf/golftheme.mp3");
            bgMusic.loop = true;
            bgMusic.volume = 0.50;
        }
        bgMusic.volume = 0.50;
        if (muted || document.hidden) {
            bgMusic.pause();
        } else {
            bgMusic.play().catch(() => {});
        }
    }

    function onVisibilityChange() {
        syncMusic();
    }

    // ---------------------- Motor de sonido realista Web Audio ----------------------
    function ensureAudio() {
        if (demoMode || muted) return null;
        syncMusic();
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        if (!audioCtx) {
            audioCtx = new Ctor();
            sfxMaster = audioCtx.createGain();
            sfxMaster.gain.value = 1.9;
            const comp = audioCtx.createDynamicsCompressor();
            comp.threshold.value = -10;
            comp.knee.value = 12;
            comp.ratio.value = 4;
            comp.attack.value = 0.003;
            comp.release.value = 0.12;
            sfxMaster.connect(comp);
            comp.connect(audioCtx.destination);
            const len = Math.floor(audioCtx.sampleRate * 2.5);
            noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
            const data = noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) {
                data[i] = Math.random() * 2 - 1;
            }
        }
        if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        return audioCtx;
    }

    function playFilteredNoise(startOffset, dur, filterType, freqStart, freqEnd, q, gainPeak) {
        const ac = ensureAudio();
        if (!ac || !noiseBuffer) return;
        const t = ac.currentTime + startOffset;
        const src = ac.createBufferSource();
        src.buffer = noiseBuffer;
        src.loop = true;

        const filter = ac.createBiquadFilter();
        filter.type = filterType;
        filter.Q.value = q;
        filter.frequency.setValueAtTime(freqStart, t);
        if (freqEnd && freqEnd !== freqStart) {
            filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), t + dur);
        }

        const gain = ac.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(gainPeak, t + Math.min(0.02, dur * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.0005, t + dur);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(sfxMaster || ac.destination);
        src.start(t, Math.random() * 1.2);
        src.stop(t + dur + 0.02);
    }

    function sfxSwing(power, clubId, surface) {
        const ac = ensureAudio();
        if (!ac) return;
        const now = ac.currentTime;

        if (clubId === "putter") {
            // Putter real: toque seco suave sobre bola de polímero
            const osc = ac.createOscillator();
            const g = ac.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(340, now);
            osc.frequency.exponentialRampToValueAtTime(145, now + 0.038);
            g.gain.setValueAtTime(0.78, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
            osc.connect(g);
            g.connect(sfxMaster || ac.destination);
            osc.start(now);
            osc.stop(now + 0.048);
            playFilteredNoise(0, 0.03, "bandpass", 1800, 1200, 1.5, 0.36);
            return;
        }

        // Whoosh de palo cortando el aire antes del impacto
        const whooshDur = 0.085 + power * 0.035;
        playFilteredNoise(0, whooshDur, "bandpass", 420, 1650 + power * 900, 1.8, 0.55 + power * 0.28);

        // Impacto exacto tras el whoosh
        const hitDelay = whooshDur * 0.68;
        const thump = ac.createOscillator();
        const thumpGain = ac.createGain();
        const isDriver = clubId === "driver";
        thump.type = "sine";
        thump.frequency.setValueAtTime(isDriver ? 195 : 240, now + hitDelay);
        thump.frequency.exponentialRampToValueAtTime(isDriver ? 58 : 82, now + hitDelay + 0.075);
        thumpGain.gain.setValueAtTime(0.95 * (0.72 + power * 0.28), now + hitDelay);
        thumpGain.gain.exponentialRampToValueAtTime(0.001, now + hitDelay + 0.085);
        thump.connect(thumpGain);
        thumpGain.connect(sfxMaster || ac.destination);
        thump.start(now + hitDelay);
        thump.stop(now + hitDelay + 0.09);

        // Chasquido metálico de cara de palo / contacto bola
        playFilteredNoise(
            hitDelay,
            0.045,
            "bandpass",
            isDriver ? 2700 : 3300,
            isDriver ? 1700 : 2100,
            2.4,
            0.85 * (0.70 + power * 0.30)
        );

        // Divot de césped o arena al raspar el suelo
        if (surface === "sand") {
            playFilteredNoise(hitDelay + 0.015, 0.16, "bandpass", 1800, 750, 0.9, 0.65);
        } else {
            playFilteredNoise(hitDelay + 0.015, 0.09, "bandpass", 1100, 520, 1.1, 0.50);
        }
    }

    function sfxBounce(surface) {
        const ac = ensureAudio();
        if (!ac) return;
        if (surface === "sand") {
            playFilteredNoise(0, 0.1, "bandpass", 1300, 550, 0.9, 0.72);
        } else {
            const now = ac.currentTime;
            const osc = ac.createOscillator();
            const g = ac.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(280, now);
            osc.frequency.exponentialRampToValueAtTime(115, now + 0.045);
            g.gain.setValueAtTime(0.78, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
            osc.connect(g);
            g.connect(sfxMaster || ac.destination);
            osc.start(now);
            osc.stop(now + 0.055);
        }
    }

    function sfxSplash() {
        playFilteredNoise(0, 0.28, "bandpass", 1500, 380, 1.1, 0.55);
        playFilteredNoise(0.06, 0.22, "lowpass", 900, 260, 0.8, 0.38);
    }

    let applauseAudio = null;

    function sfxApplause(volume = 0.75) {
        if (demoMode || muted || document.hidden) return;
        if (!applauseAudio) {
            applauseAudio = new Audio("/music/golf/crowd-clap.mp3");
        }
        try {
            const clip = applauseAudio.cloneNode(true);
            clip.volume = Math.max(0.1, Math.min(1.0, volume));
            clip.play().catch(() => {});
        } catch {
            applauseAudio.currentTime = 0;
            applauseAudio.volume = Math.max(0.1, Math.min(1.0, volume));
            applauseAudio.play().catch(() => {});
        }
    }

    function sfxCupDropAndApplause(diff) {
        const ac = ensureAudio();
        if (ac) {
            const now = ac.currentTime;

            // 1. Bola cayendo en la copa ("clack-plop")
            [0, 0.055].forEach((off, idx) => {
                const osc = ac.createOscillator();
                const g = ac.createGain();
                osc.type = "triangle";
                osc.frequency.setValueAtTime(idx === 0 ? 780 : 540, now + off);
                osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 410 : 280, now + off + 0.042);
                g.gain.setValueAtTime(0.16, now + off);
                g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.048);
                osc.connect(g);
                g.connect(sfxMaster || ac.destination);
                osc.start(now + off);
                osc.stop(now + off + 0.055);
            });
        }

        // 2. Aplausos reales del público (crowd-clap.mp3)
        sfxApplause(diff <= -1 ? 0.90 : 0.75);
    }

    // ---------------------- Proyección 2.5D y escena viva ----------------------
    const CAM_K = 0.016;
    const CAM_NEAR = 2.0;

    function project(wx, wy, wz) {
        const zRel = Math.max(CAM_NEAR, wz - state.camZ);
        const inv = 1 / (1 + (zRel - CAM_NEAR) * CAM_K);
        const syGround = HORIZON_Y + GROUND_H * inv;
        const sx = W * 0.5 + (wx - state.camX) * 6.4 * inv;
        const sy = syGround - wy * 3.3 * inv;
        return { x: sx, y: sy, groundY: syGround, scale: inv, zRel };
    }

    function fairwayCenter(hole, z) {
        const t = Math.max(0, Math.min(1, z / hole.length));
        return Math.sin(t * Math.PI) * hole.curve + hole.cupX * (t * t);
    }

    function projectGround(hole, wx, wz, extraY = 0) {
        return project(wx, extraY, wz);
    }

    function unprojectGround(sx, sy) {
        const clampedY = Math.max(HORIZON_Y + 3, Math.min(H, sy));
        const inv = Math.max(0.03, (clampedY - HORIZON_Y) / GROUND_H);
        const zRel = CAM_NEAR + (1 / inv - 1) / CAM_K;
        const wz = state.camZ + zRel;
        const wx = state.camX + (sx - W * 0.5) / (6.4 * inv);
        return { x: wx, z: wz };
    }

    function getRiverCenterX(hole, r, wz) {
        const fc = fairwayCenter(hole, Math.max(0, Math.min(hole.length, wz)));
        return fc + r.side * (r.offset + Math.sin(wz * 0.018 + (r.phase || 0)) * 5.5);
    }

    function getSurfaceAt(hole, x, z) {
        if (hole.rivers) {
            for (const r of hole.rivers) {
                if (z >= r.zStart && z <= r.zEnd) {
                    const rx = getRiverCenterX(hole, r, z);
                    if (Math.abs(x - rx) <= r.width * 0.5) return "water";
                }
            }
        }
        for (const w of hole.waters) {
            const dx = (x - w.x) / w.rx;
            const dz = (z - w.z) / w.rz;
            if (dx * dx + dz * dz <= 1) return "water";
        }
        for (const b of hole.bunkers) {
            const dx = (x - b.x) / b.rx;
            const dz = (z - b.z) / b.rz;
            if (dx * dx + dz * dz <= 1) return "sand";
        }
        const dCup = Math.hypot(x - hole.cupX, z - hole.cupZ);
        if (dCup <= hole.greenR) return "green";

        if (z >= -6 && z <= hole.length + 12) {
            const fc = fairwayCenter(hole, z);
            if (Math.abs(x - fc) <= hole.fairW) return "fairway";
        }
        return "rough";
    }

    function chooseRecommendedClub(dist, surface) {
        if (surface === "green" || dist <= 48) return "putter";
        if (dist <= 155) return "wedge";
        if (dist <= 330) return "iron";
        return "driver";
    }

    function generateHoleDecor(hole) {
        const shrubs = [];
        const reeds = [];
        const flowers = [];
        const stands = [];

        // Coordenadas de gradas tipo estadio grandes y alejadas a izquierda y derecha
        const makeStand = (side, zCenter, lenZ, accent) => {
            const fc = fairwayCenter(hole, zCenter);
            const greenClear = Math.abs(zCenter - hole.cupZ) < hole.greenR + 28
                ? hole.cupX + side * (hole.greenR + 28)
                : fc + side * (hole.fairW + 26.0);
            const innerX = side < 0 ? Math.min(-66, greenClear) : Math.max(66, greenClear);
            const rows = 5;
            const cols = 6;
            const spectators = [];
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const fracZ = cols === 1 ? 0.5 : c / (cols - 1);
                    const sz = (zCenter - lenZ * 0.44) + fracZ * (lenZ * 0.88) + (r % 2) * 0.7;
                    const sx = innerX + side * (1.8 + r * 3.15);
                    const sy = 1.6 + r * 1.95;
                    spectators.push({
                        x: sx,
                        y: sy,
                        z: sz,
                        shirt: SHIRT_COLORS[(r * cols + c + Math.abs(Math.round(zCenter))) % SHIRT_COLORS.length],
                        seed: r * 2.1 + c * 1.4 + zCenter * 0.1
                    });
                }
            }
            return {
                side,
                innerX,
                outerX: innerX + side * 16.5,
                zStart: zCenter - lenZ * 0.5,
                zEnd: zCenter + lenZ * 0.5,
                zCenter,
                accent,
                hasRoof: true,
                spectators
            };
        };

        // Grandes tribunas alejadas a ambos flancos repartidas por el recorrido largo
        stands.push(makeStand(-1, 130, 62, "#2563eb"));
        stands.push(makeStand(1, 145, 62, "#10b981"));
        stands.push(makeStand(-1, Math.round(hole.length * 0.38), 64, "#0284c7"));
        stands.push(makeStand(1, Math.round(hole.length * 0.42), 64, "#059669"));
        stands.push(makeStand(-1, Math.round(hole.length * 0.70), 64, "#f59e0b"));
        stands.push(makeStand(1, Math.round(hole.length * 0.72), 64, "#38bdf8"));
        stands.push(makeStand(-1, hole.cupZ + 8, 66, "#ef4444"));
        stands.push(makeStand(1, hole.cupZ + 12, 66, "#2563eb"));

        const insideStand = (wx, wz) => stands.some(st =>
            wz >= st.zStart - 4 && wz <= st.zEnd + 4 &&
            ((st.side < 0 && wx <= st.innerX + 2) || (st.side > 0 && wx >= st.innerX - 2))
        );
        const insideRiver = (wx, wz) => (hole.rivers || []).some(r =>
            wz >= r.zStart - 4 && wz <= r.zEnd + 4 &&
            Math.abs(wx - getRiverCenterX(hole, r, wz)) <= r.width * 0.5 + 3.5
        );

        // Arboledas continuas flanqueando todo el recorrido larguísimo + bosque tras el green
        const trees = [...hole.trees];
        for (let z = 45; z <= hole.length + 70; z += 68) {
            const fc = fairwayCenter(hole, Math.min(hole.length, z));
            const offL = fc - (hole.fairW + 24 + ((z * 7) % 12));
            const offR = fc + (hole.fairW + 24 + ((z * 11) % 12));
            if (!insideStand(offL, z) && !insideRiver(offL, z)) trees.push([offL, z]);
            if (!insideStand(offR, z + 24) && !insideRiver(offR, z + 24)) trees.push([offR, z + 24]);
        }
        for (let bx = -72; bx <= 72; bx += 20) {
            trees.push([bx + (Math.abs(bx) % 5), hole.length + 85 + (Math.abs(bx) % 24)]);
        }

        // Arbustos y flores alrededor de los árboles (evitando las zonas de gradas y ríos)
        trees.forEach(([tx, tz], i) => {
            const sign = tx < 0 ? 1 : -1;
            const sx = tx + sign * (2.6 + (i % 3) * 0.9);
            const sz = tz - 3.5 + ((i * 7) % 6);
            if (!insideStand(sx, sz) && !insideRiver(sx, sz)) {
                shrubs.push({
                    x: sx,
                    z: sz,
                    r: 2.2 + (i % 2) * 0.7,
                    hasFlowers: i % 2 === 0,
                    flowerColor: FLOWER_COLORS[i % FLOWER_COLORS.length]
                });
            }
            const fx = tx + sign * (4.2 + (i % 4) * 1.1);
            const fz = tz + 2.5 - (i % 5);
            if (!insideStand(fx, fz) && !insideRiver(fx, fz)) {
                flowers.push({
                    x: fx,
                    z: fz,
                    color: FLOWER_COLORS[(i + 2) % FLOWER_COLORS.length],
                    seed: i * 1.7
                });
            }
        });

        // Juncos en orillas de los ríos laterales
        if (hole.rivers) {
            hole.rivers.forEach((r, ri) => {
                for (let z = r.zStart + 25; z < r.zEnd; z += 95) {
                    const rx = getRiverCenterX(hole, r, z);
                    const bankSign = -r.side;
                    reeds.push({ x: rx + bankSign * (r.width * 0.5 + 1.2), z, seed: z * 0.1 + ri });
                }
            });
        }

        // Macizos de flores extra solo en los laterales exteriores del rough
        for (let i = 0; i < 24; i++) {
            const z = 14 + (i / 24) * (hole.length + 10);
            const fc = fairwayCenter(hole, z);
            const side = i % 2 === 0 ? -1 : 1;
            const wx = fc + side * (hole.fairW + 2.5 + ((i * 3) % 7));
            if (getSurfaceAt(hole, wx, z) === "rough" && !insideStand(wx, z)) {
                flowers.push({ x: wx, z, color: FLOWER_COLORS[i % FLOWER_COLORS.length], seed: i * 0.9 });
            }
        }

        // Juncos en orillas de lagos
        hole.waters.forEach((w, wi) => {
            for (let k = 0; k < 6; k++) {
                const a = (k / 6) * Math.PI * 2 + wi * 0.5;
                reeds.push({
                    x: w.x + Math.cos(a) * (w.rx + 0.9),
                    z: w.z + Math.sin(a) * (w.rz + 0.9),
                    seed: k + wi * 3
                });
            }
        });

        // Motas / pétalos / luciérnagas flotantes
        const motes = Array.from({ length: 22 }, (_, i) => ({
            x: (i * 37) % W,
            y: HORIZON_Y * 0.5 + (i * 23) % (H - HORIZON_Y * 0.5),
            vx: 6 + (i % 4) * 3,
            vy: -3 + (i % 3) * 2,
            phase: i * 0.8
        }));

        // Montañas 3D flanqueando el valle (en dificultad extrema 4000m)
        const mountains = [];
        if (hole.hasMountains || config.circuit === "4K") {
            for (let z = 140; z <= hole.length + 220; z += 175) {
                const fc = fairwayCenter(hole, Math.min(hole.length, z));
                mountains.push({
                    x: fc - (hole.fairW + 68 + ((z * 3) % 22)),
                    z,
                    w: 44 + ((z * 5) % 18),
                    h: 28 + ((z * 7) % 14),
                    seed: z * 0.1
                });
                mountains.push({
                    x: fc + (hole.fairW + 68 + ((z * 5) % 22)),
                    z: z + 85,
                    w: 46 + ((z * 7) % 18),
                    h: 30 + ((z * 3) % 14),
                    seed: z * 0.13 + 1
                });
            }
        }

        const rainDrops = (hole.hasRain || isRainyMode())
            ? Array.from({ length: 95 }, (_, i) => ({
                x: (i * 31) % W,
                y: (i * 19) % H,
                len: 7 + (i % 5) * 2.2,
                speed: 225 + (i % 4) * 35
            }))
            : [];

        return { trees, shrubs, reeds, flowers, stands, motes, mountains, rainDrops };
    }

    function totalHolesInCircuit() {
        return config.circuit === "6H" ? 6 : 3;
    }

    function createRoundState() {
        const holes = activeHoles();
        return {
            holeIndex: 0,
            holesTotal: totalHolesInCircuit(),
            strokesThisHole: 0,
            totalStrokes: 0,
            totalPar: holes.slice(0, totalHolesInCircuit()).reduce((a, h) => a + h.par, 0),
            holeScores: [],
            elapsedSec: 0,
            lastHudSec: -1,
            phase: "aim", // "aim" | "charging" | "flight" | "hole_out" | "round_over"
            ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, safeX: 0, safeZ: 0, trail: [] },
            camX: 0,
            camZ: -19,
            targetCamX: 0,
            targetCamZ: -19,
            aimX: 0,
            aimZ: 80,
            power: 0,
            powerDir: 1,
            chargeElapsed: 0,
            shotPowerLocked: 1,
            windX: 0,
            windZ: 0,
            golferSwing: 0,
            swingPeakAngle: -1.4,
            swingArc: [],
            crowdCheer: 0,
            score: 0,
            decor: null,
            particles: [],
            banner: null,
            lastCallout: null,
            pauseTimer: 0,
            demoTimer: 0,
            demoTargetPower: 0.95
        };
    }

    function updateCameraForBall(hole, snap = false) {
        const distCup = Math.hypot(hole.cupX - state.ball.x, hole.cupZ - state.ball.z);
        // Zoom táctico al acercarse al green para que apuntar cerca de la bandera sea comodísimo
        const backOffset = distCup < 14 ? 12.5 : distCup < 32 ? 15.5 : 19.0;
        const maxCamZ = distCup < 14 ? hole.cupZ - 11.5 : hole.cupZ - 19;
        state.targetCamX = (state.ball.x + hole.cupX * 0.35) * 0.35;
        state.targetCamZ = Math.min(maxCamZ, state.ball.z - backOffset);
        if (snap) {
            state.camX = state.targetCamX;
            state.camZ = state.targetCamZ;
        }
    }

    function setupHole(index) {
        const holes = activeHoles();
        const hole = holes[index % holes.length];
        state.holeIndex = index;
        state.strokesThisHole = 0;
        state.ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, safeX: 0, safeZ: 0, trail: [] };
        const windMult = isRainyMode() ? 1.45 : 1.0;
        state.windX = Math.round((Math.random() * 10 - 5) * windMult * 10) / 10;
        state.windZ = Math.round((Math.random() * 6 - 3) * windMult * 10) / 10;
        state.power = 0;
        state.powerDir = 1;
        state.chargeElapsed = 0;
        state.phase = "aim";
        state.golferSwing = 0;
        state.swingArc = [];
        state.crowdCheer = 0;
        state.decor = generateHoleDecor(hole);

        updateCameraForBall(hole, true);
        autoPlaceDefaultAim();
        showBanner(`HOYO ${hole.num} • PAR ${hole.par}`, "#fef08a", 1.5);
        pushHud();
    }

    function autoPlaceDefaultAim() {
        const holes = activeHoles();
        const hole = holes[state.holeIndex % holes.length];
        const dx = hole.cupX - state.ball.x;
        const dz = hole.cupZ - state.ball.z;
        const distToCup = Math.hypot(dx, dz);
        const surf = getSurfaceAt(hole, state.ball.x, state.ball.z);
        config.club = chooseRecommendedClub(distToCup, surf);

        const club = CLUBS[config.club];
        // Si ya estás dentro del alcance del palo recomendado, apunta directo al hoyo
        const targetDist = distToCup <= club.maxDist
            ? Math.max(club.minDist, distToCup)
            : club.maxDist * 0.92;
        const ang = Math.atan2(dx, dz);
        state.aimX = state.ball.x + Math.sin(ang) * targetDist;
        state.aimZ = state.ball.z + Math.cos(ang) * targetDist;

        if (demoMode) {
            state.aimX -= state.windX * 1.1;
            state.demoTimer = 0.65;
            state.demoTargetPower = 0.96 + Math.random() * 0.04;
        }
    }

    function clampAimToClub() {
        const club = CLUBS[config.club] || CLUBS.driver;
        let dx = state.aimX - state.ball.x;
        let dz = state.aimZ - state.ball.z;
        const dist = Math.hypot(dx, dz);
        const clamped = Math.max(club.minDist, Math.min(club.maxDist, dist));
        if (dist > 0.001) {
            dx = (dx / dist) * clamped;
            dz = (dz / dist) * clamped;
        } else {
            dx = 0;
            dz = clamped;
        }
        state.aimX = Math.max(-34, Math.min(34, state.ball.x + dx));
        state.aimZ = Math.max(-6, state.ball.z + dz);
    }

    function computeShotVelocity(powerRatio) {
        const club = CLUBS[config.club] || CLUBS.driver;
        const p = Math.max(0.25, Math.min(1.08, powerRatio));
        const dx = (state.aimX - state.ball.x) * p;
        const dz = (state.aimZ - state.ball.z) * p;
        const dist = Math.max(0.45, Math.hypot(dx, dz));

        if (club.id === "putter") {
            const speed = Math.max(2.1, Math.sqrt(2 * 2.5 * dist));
            const ang = Math.atan2(dx, dz);
            return {
                vx: Math.sin(ang) * speed,
                vy: 0,
                vz: Math.cos(ang) * speed,
                flightTime: dist / Math.max(2.1, speed * 0.52)
            };
        }

        const flightTime = Math.max(0.45, Math.sqrt(dist) * 0.105 + club.loft * 0.55);
        return {
            vx: dx / flightTime,
            vy: 0.5 * GRAVITY * flightTime,
            vz: dz / flightTime,
            flightTime
        };
    }

    function startCharge() {
        if (!state || demoMode || state.phase !== "aim") return;
        ensureAudio();
        state.phase = "charging";
        // Arrancar en 0.25 para evitar que un tiro quede muerto en 0.08
        state.power = 0.25;
        state.powerDir = 1;
        state.chargeElapsed = 0;
        pushHud();
    }

    function releaseCharge() {
        if (!state || state.phase !== "charging") return;
        // Si fue un toque/clic muy rápido (<160ms) cuando ya apuntaste la mira, dispara con fuerza útil (82% cerca del hoyo o 72% en campo abierto)
        const distAim = Math.hypot(state.aimX - state.ball.x, state.aimZ - state.ball.z);
        const isQuickTap = state.chargeElapsed < 0.16;
        const finalPower = isQuickTap
            ? (distAim <= 18 ? 0.95 : 0.78)
            : state.power;
        fireShot(finalPower);
    }

    function fireShot(powerVal) {
        const holes = activeHoles();
        const hole = holes[state.holeIndex % holes.length];
        const surf = getSurfaceAt(hole, state.ball.x, state.ball.z);
        const penalty = config.club === "putter" ? 1.0 : (surf === "rough" ? 0.88 : surf === "sand" ? 0.72 : 1.0);
        const sweet = powerVal >= 0.92 && powerVal <= 1.03;
        const effectivePower = Math.max(0.28, powerVal * penalty * (sweet ? 1.01 : 1.0));

        const vel = computeShotVelocity(effectivePower);
        state.ball.safeX = state.ball.x;
        state.ball.safeZ = state.ball.z;
        state.ball.shotStartX = state.ball.x;
        state.ball.shotStartZ = state.ball.z;
        state.ball.shotLanded = false;
        state.ball.shotClub = config.club;
        state.ball.y = 0;
        state.ball.vx = vel.vx;
        state.ball.vy = vel.vy;
        state.ball.vz = vel.vz;
        state.ball.trail = [];

        state.strokesThisHole++;
        state.totalStrokes++;
        state.shotPowerLocked = powerVal;
        const maxBack = config.club === "putter" ? 0.52 : 2.15;
        state.swingPeakAngle = -Math.min(1, powerVal) * maxBack;
        state.golferSwing = 0.48;
        state.swingArc = [];
        state.phase = "flight";

        sfxSwing(powerVal, config.club, surf);
        spawnParticles(state.ball.x, 0, state.ball.z, surf === "sand" ? "#fde68a" : "#86efac", 9);
        if (sweet && config.club !== "putter") {
            showBanner("¡TIRO PERFECTO!", "#34d399", 0.9);
        }
        pushHud();
    }

    function spawnParticles(wx, wy, wz, color, count = 6) {
        const p = project(wx, wy, wz);
        for (let i = 0; i < count; i++) {
            state.particles.push({
                x: p.x,
                y: p.y,
                vx: (Math.random() - 0.5) * 52,
                vy: -14 - Math.random() * 34,
                r: 0.9 + Math.random() * 1.2,
                life: 0.36 + Math.random() * 0.25,
                color
            });
        }
    }

    function showBanner(text, color = "#fef08a", dur = 1.3) {
        state.banner = { text, color, timer: dur };
    }

    function scoreInfo(strokes, par) {
        const diff = strokes - par;
        if (strokes === 1) return { code: "ace", title: "¡HOYO EN UNO!", subtitle: "Tiro legendario", color: "#fde047" };
        if (diff <= -2) return { code: "eagle", title: "¡EAGLE!", subtitle: `${diff} bajo par`, color: "#34d399" };
        if (diff === -1) return { code: "birdie", title: "¡BIRDIE!", subtitle: "-1 bajo par", color: "#4ade80" };
        if (diff === 0) return { code: "par", title: "¡PAR!", subtitle: "En el par del hoyo", color: "#38bdf8" };
        if (diff === 1) return { code: "bogey", title: "BOGEY", subtitle: "+1 sobre par", color: "#fbbf24" };
        return { code: "double", title: `+${diff} GOLPES`, subtitle: "Sobre par", color: "#f87171" };
    }

    function completeHole() {
        const holes = activeHoles();
        const hole = holes[state.holeIndex % holes.length];
        const info = scoreInfo(state.strokesThisHole, hole.par);
        const diff = state.strokesThisHole - hole.par;

        state.holeScores.push({ hole: hole.num, par: hole.par, strokes: state.strokesThisHole });
        state.lastCallout = {
            code: info.code,
            title: info.title,
            subtitle: info.subtitle,
            holeNum: hole.num,
            par: hole.par,
            strokes: state.strokesThisHole,
            diff
        };

        state.phase = "hole_out";
        state.pauseTimer = demoMode ? 1.25 : 2.8;
        state.crowdCheer = state.pauseTimer;
        showBanner(info.title, info.color, Math.min(1.6, state.pauseTimer));
        spawnParticles(hole.cupX, 1, hole.cupZ, "#fde047", 18);
        spawnParticles(hole.cupX, 2, hole.cupZ, info.color, 12);
        sfxCupDropAndApplause(diff);
        pushHud();
    }

    function advanceAfterHoleOut() {
        if (!state || state.phase !== "hole_out") return;
        if (demoMode) {
            const holes = activeHoles();
            setupHole((state.holeIndex + 1) % holes.length);
        } else if (state.holeIndex + 1 < state.holesTotal) {
            setupHole(state.holeIndex + 1);
        } else {
            state.phase = "round_over";
            pushHud();
            if (dotNetRef) {
                dotNetRef.invokeMethodAsync("OnGolfRoundFinished", {
                    circuit: config.circuit,
                    totalStrokes: state.totalStrokes,
                    totalPar: state.totalPar,
                    elapsedMs: Math.max(500, Math.round(state.elapsedSec * 1000))
                }).catch(() => {});
            }
        }
    }

    function pushHud() {
        if (demoMode || !dotNetRef || !state) return;
        const holes = activeHoles();
        const hole = holes[state.holeIndex % holes.length];
        const distCup = Math.max(0, Math.round(Math.hypot(hole.cupX - state.ball.x, hole.cupZ - state.ball.z)));
        const aimDist = Math.max(1, Math.round(Math.hypot(state.aimX - state.ball.x, state.aimZ - state.ball.z)));
        const surf = getSurfaceAt(hole, state.ball.x, state.ball.z);

        dotNetRef.invokeMethodAsync("OnGolfStateChanged", {
            phase: state.phase,
            holeNum: hole.num,
            holesTotal: state.holesTotal,
            par: hole.par,
            strokesHole: state.strokesThisHole,
            totalStrokes: state.totalStrokes,
            totalPar: state.totalPar,
            distToPin: distCup,
            aimDist: aimDist,
            club: config.club,
            surface: surf,
            windX: state.windX,
            windZ: state.windZ,
            powerPct: Math.round(state.power * 100),
            elapsedMs: Math.max(500, Math.round(state.elapsedSec * 1000)),
            score: state.score,
            lastResult: state.lastCallout,
            holeScores: state.holeScores
        }).catch(() => {});
    }

    function update(dt) {
        if (!state) return;

        if (!demoMode && state.phase !== "round_over") {
            state.elapsedSec += dt;
            const sec = Math.floor(state.elapsedSec);
            if (sec !== state.lastHudSec) {
                state.lastHudSec = sec;
                pushHud();
            }
        }

        if (state.banner) {
            state.banner.timer -= dt;
            if (state.banner.timer <= 0) state.banner = null;
        }
        if (state.golferSwing > 0) state.golferSwing = Math.max(0, state.golferSwing - dt);
        if (state.crowdCheer > 0) state.crowdCheer = Math.max(0, state.crowdCheer - dt);

        if (state.decor?.motes) {
            for (const m of state.decor.motes) {
                m.x = (m.x + (m.vx + state.windX * 1.4) * dt + W) % W;
                m.y += (m.vy + Math.sin(performance.now() * 0.002 + m.phase) * 3) * dt;
                if (m.y < HORIZON_Y * 0.35) m.y = H - 8;
                if (m.y > H) m.y = HORIZON_Y * 0.45;
            }
        }

        for (let i = state.particles.length - 1; i >= 0; i--) {
            const pt = state.particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vy += 95 * dt;
            pt.life -= dt;
            if (pt.life <= 0) state.particles.splice(i, 1);
        }

        if (state.decor?.rainDrops && state.decor.rainDrops.length > 0) {
            for (const rd of state.decor.rainDrops) {
                rd.x -= (38 - state.windX * 4) * dt;
                rd.y += rd.speed * dt;
                if (rd.y > H) { rd.y = -10; rd.x = (rd.x + W + 40) % W; }
                if (rd.x < -12) rd.x += W + 24;
                if (rd.x > W + 12) rd.x -= W + 24;
            }
        }

        const camRate = state.phase === "flight" ? 7.5 : 5.5;
        state.camX += (state.targetCamX - state.camX) * Math.min(1, dt * camRate);
        state.camZ += (state.targetCamZ - state.camZ) * Math.min(1, dt * camRate);

        if (demoMode) {
            if (state.phase === "aim") {
                state.demoTimer -= dt;
                const wobble = Math.sin(performance.now() * 0.004) * 1.2;
                state.aimX += wobble * dt * 2.5;
                clampAimToClub();
                if (state.demoTimer <= 0) {
                    state.phase = "charging";
                    state.power = 0.25;
                    state.powerDir = 1;
                }
            } else if (state.phase === "charging") {
                state.power += state.powerDir * dt * 1.15;
                if (state.power >= state.demoTargetPower) {
                    fireShot(state.demoTargetPower);
                }
            }
        } else if (state.phase === "charging") {
            state.chargeElapsed += dt;
            state.power += state.powerDir * dt * 1.22;
            if (state.power >= 1.04) {
                state.power = 1.04;
                state.powerDir = -1;
            } else if (state.power <= 0.25) {
                state.power = 0.25;
                state.powerDir = 1;
            }
        }

        if (state.phase === "hole_out") {
            state.pauseTimer -= dt;
            if (state.pauseTimer <= 0) {
                advanceAfterHoleOut();
            }
            return;
        }

        if (state.phase !== "flight") return;

        const holes = activeHoles();
        const hole = holes[state.holeIndex % holes.length];
        const b = state.ball;
        const subSteps = 4;
        const sdt = dt / subSteps;

        for (let s = 0; s < subSteps; s++) {
            const prevX = b.x;
            const prevZ = b.z;

            if (b.y > 0.05) {
                b.vx += state.windX * 0.52 * sdt;
                b.vz += state.windZ * 0.42 * sdt;
                b.vy -= GRAVITY * sdt;
            }

            b.x += b.vx * sdt;
            b.y += b.vy * sdt;
            b.z += b.vz * sdt;

            // Captura continua en el hoyo (evita que la pelota pase de largo a máxima velocidad)
            if (b.y <= 1.35) {
                const segDx = b.x - prevX;
                const segDz = b.z - prevZ;
                const segLen2 = segDx * segDx + segDz * segDz;
                const tCup = segLen2 > 1e-8
                    ? Math.max(0, Math.min(1, ((hole.cupX - prevX) * segDx + (hole.cupZ - prevZ) * segDz) / segLen2))
                    : 0;
                const dCupSeg = Math.hypot(hole.cupX - (prevX + segDx * tCup), hole.cupZ - (prevZ + segDz * tCup));
                if (dCupSeg <= 1.9) {
                    b.x = hole.cupX;
                    b.z = hole.cupZ;
                    b.y = 0;
                    b.vx = 0; b.vy = 0; b.vz = 0;
                    completeHole();
                    return;
                }
            }

            if (b.y < 9) {
                for (const [tx, tz] of hole.trees) {
                    const dx = b.x - tx;
                    const dz = b.z - tz;
                    const d = Math.hypot(dx, dz);
                    if (d < 1.9 && d > 0.001) {
                        const nx = dx / d;
                        const nz = dz / d;
                        b.x = tx + nx * 2.0;
                        b.z = tz + nz * 2.0;
                        b.vx = nx * Math.hypot(b.vx, b.vz) * 0.45;
                        b.vz = nz * Math.hypot(b.vx, b.vz) * 0.45;
                        sfxBounce("rough");
                        spawnParticles(b.x, b.y, b.z, "#4ade80", 6);
                    }
                }
            }

            if (hole.obstacles) {
                for (const obs of hole.obstacles) {
                    if (b.y < obs.h) {
                        const dx = b.x - obs.x;
                        const dz = b.z - obs.z;
                        const d = Math.hypot(dx, dz);
                        if (d < obs.r && d > 0.001) {
                            const nx = dx / d;
                            const nz = dz / d;
                            b.x = obs.x + nx * (obs.r + 0.15);
                            b.z = obs.z + nz * (obs.r + 0.15);
                            const spd = Math.hypot(b.vx, b.vz);
                            b.vx = nx * spd * 0.48;
                            b.vz = nz * spd * 0.48;
                            b.vy = Math.max(b.vy, 3.5);
                            sfxBounce(obs.kind === "boulder" ? "sand" : "rough");
                            spawnParticles(b.x, b.y, b.z, obs.kind === "boulder" ? "#cbd5e1" : "#4ade80", 7);
                        }
                    }
                }
            }

            if (b.y <= 0) {
                b.y = 0;
                const surf = getSurfaceAt(hole, b.x, b.z);
                if (surf === "water") {
                    sfxSplash();
                    spawnParticles(b.x, 0, b.z, "#38bdf8", 12);
                    state.strokesThisHole++;
                    state.totalStrokes++;
                    b.x = b.safeX;
                    b.z = b.safeZ;
                    b.y = 0;
                    b.vx = 0; b.vy = 0; b.vz = 0;
                    updateCameraForBall(hole, false);
                    state.phase = "aim";
                    autoPlaceDefaultAim();
                    showBanner("¡AGUA! +1 GOLPE", "#38bdf8", 1.5);
                    pushHud();
                    return;
                }

                const club = CLUBS[config.club] || CLUBS.driver;
                if (!b.shotLanded && club.id !== "putter") {
                    b.shotLanded = true;
                    const shotDist = Math.max(1, Math.round(Math.hypot(b.x - b.shotStartX, b.z - b.shotStartZ)));
                    const surfBonus = surf === "green" ? 120 : surf === "fairway" ? 50 : surf === "rough" ? 15 : 5;
                    const pts = Math.max(10, Math.round(shotDist * 0.5) + surfBonus);
                    state.score += pts;
                    state.crowdCheer = 1.8;
                    sfxApplause(0.55);
                    const label = surf === "green" ? "¡EN EL GREEN!" : surf === "fairway" ? "¡BUEN TIRO!" : surf === "sand" ? "EN BÚNKER" : "¡TIRO!";
                    showBanner(`${label} ${shotDist}m • +${pts} PTS`, surf === "green" ? "#34d399" : "#fef08a", 1.8);
                    pushHud();
                }

                if (b.vy < -3.0 && club.id !== "putter") {
                    const rest = surf === "sand" ? 0.08 : surf === "rough" ? 0.18 : surf === "green" ? 0.22 : 0.28;
                    const tangKeep = surf === "sand" ? 0.30 : surf === "rough" ? 0.50 : surf === "green" ? 0.65 : 0.70;
                    b.vx *= tangKeep;
                    b.vz *= tangKeep;
                    b.vy = -b.vy * rest;
                    sfxBounce(surf);
                    spawnParticles(b.x, 0, b.z, surf === "sand" ? "#fde68a" : "#bbf7d0", 5);
                } else {
                    b.vy = 0;
                    const spd = Math.hypot(b.vx, b.vz);
                    if (spd > 0) {
                        let nextSpd;
                        if (club.id === "putter") {
                            const linDrag = surf === "sand" ? 12.0 : surf === "rough" ? 6.5 : 2.5;
                            nextSpd = Math.max(0, spd - linDrag * sdt);
                        } else {
                            const damp = surf === "sand" ? 6.5 : surf === "rough" ? 3.2 : surf === "green" ? 1.15 : 1.45;
                            const linDrag = surf === "sand" ? 9.0 : surf === "rough" ? 4.2 : surf === "green" ? 1.5 : 2.0;
                            nextSpd = Math.max(0, spd * Math.exp(-damp * sdt) - linDrag * sdt);
                        }
                        b.vx = (b.vx / spd) * nextSpd;
                        b.vz = (b.vz / spd) * nextSpd;
                    }
                }
            }
        }

        b.trail.push({ x: b.x, y: b.y, z: b.z });
        if (b.trail.length > 16) b.trail.shift();

        // La cámara persigue suavemente la pelota durante todo el vuelo
        state.targetCamX = b.x * 0.45;
        state.targetCamZ = Math.min(hole.cupZ - 14, b.z - 16);

        if (b.y <= 0.04 && Math.hypot(b.vx, b.vz) < 0.38) {
            b.y = 0;
            b.vx = 0; b.vy = 0; b.vz = 0;
            if (Math.abs(b.x - fairwayCenter(hole, Math.max(0, b.z))) > hole.fairW + 44 || b.z > hole.length + 70 || b.z < -25) {
                state.strokesThisHole++;
                state.totalStrokes++;
                b.x = b.safeX;
                b.z = b.safeZ;
                b.y = 0;
                showBanner("FUERA DE CAMPO +1", "#f87171", 1.4);
            } else if (!b.shotLanded && b.shotClub === "putter") {
                b.shotLanded = true;
                const shotDist = Math.max(1, Math.round(Math.hypot(b.x - b.shotStartX, b.z - b.shotStartZ)));
                const pts = 25 + shotDist * 2;
                state.score += pts;
                state.crowdCheer = 1.4;
                sfxApplause(0.42);
                showBanner(`¡APROXIMACIÓN! ${shotDist}m • +${pts} PTS`, "#fef08a", 1.5);
            }
            updateCameraForBall(hole, false);
            state.phase = "aim";
            autoPlaceDefaultAim();
            pushHud();
        }
    }

    // ---------------------- Dibujado de escena viva ----------------------
    function drawMountain3D(hole, m) {
        if (m.z <= state.camZ + CAM_NEAR + 1) return;
        const p = projectGround(hole, m.x, m.z);
        if (p.x < -80 || p.x > W + 80 || p.y < HORIZON_Y - 35) return;
        const s = Math.max(0.18, p.scale * 1.45);
        const halfW = m.w * 2.4 * s;
        const peakH = m.h * 2.8 * s;

        // Cara iluminada izquierda
        ctx.fillStyle = isRainyMode() ? "#334155" : "#475569";
        ctx.beginPath();
        ctx.moveTo(p.x - halfW, p.y);
        ctx.lineTo(p.x, p.y - peakH);
        ctx.lineTo(p.x + halfW * 0.12, p.y);
        ctx.closePath();
        ctx.fill();

        // Cara en sombra derecha
        ctx.fillStyle = isRainyMode() ? "#1e293b" : "#334155";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - peakH);
        ctx.lineTo(p.x + halfW, p.y);
        ctx.lineTo(p.x + halfW * 0.12, p.y);
        ctx.closePath();
        ctx.fill();

        // Cumbre nevada
        ctx.fillStyle = isRainyMode() ? "rgba(203, 213, 225, 0.72)" : "rgba(241, 245, 249, 0.85)";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - peakH);
        ctx.lineTo(p.x - halfW * 0.28, p.y - peakH * 0.68);
        ctx.lineTo(p.x + halfW * 0.04, p.y - peakH * 0.72);
        ctx.lineTo(p.x + halfW * 0.28, p.y - peakH * 0.66);
        ctx.closePath();
        ctx.fill();
    }

    function drawObstacle(hole, obs) {
        if (obs.z <= state.camZ + CAM_NEAR + 0.5) return;
        if (obs.kind === "pine") {
            drawTree(hole, obs.x, obs.z, Math.round(obs.z));
            return;
        }
        const p = projectGround(hole, obs.x, obs.z);
        if (p.x < -30 || p.x > W + 30 || p.y < HORIZON_Y - 12) return;
        const s = Math.max(0.24, p.scale * 1.4);
        const rx = obs.r * 2.5 * s;
        const ry = obs.h * 1.8 * s;

        ctx.fillStyle = "rgba(4, 10, 18, 0.32)";
        ctx.beginPath();
        ctx.ellipse(p.x + 1.2 * s, p.y + 0.5 * s, rx * 1.05, ry * 0.25, 0, 0, Math.PI * 2);
        ctx.fill();

        const g = ctx.createLinearGradient(p.x - rx, p.y - ry, p.x + rx, p.y);
        g.addColorStop(0, "#94a3b8");
        g.addColorStop(0.55, "#64748b");
        g.addColorStop(1, "#334155");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(p.x - rx * 0.95, p.y);
        ctx.lineTo(p.x - rx * 0.55, p.y - ry * 0.88);
        ctx.lineTo(p.x + rx * 0.15, p.y - ry);
        ctx.lineTo(p.x + rx * 0.9, p.y - ry * 0.45);
        ctx.lineTo(p.x + rx * 0.85, p.y);
        ctx.closePath();
        ctx.fill();
    }

    function drawRoundRect(x, y, w, h, r) {
        const rad = Math.min(r, w * 0.5, h * 0.5);
        ctx.beginPath();
        ctx.moveTo(x + rad, y);
        ctx.arcTo(x + w, y, x + w, y + h, rad);
        ctx.arcTo(x + w, y + h, x, y + h, rad);
        ctx.arcTo(x, y + h, x, y, rad);
        ctx.arcTo(x, y, x + w, y, rad);
        ctx.closePath();
    }

    function drawGroundEllipseFeature(hole, cx, cz, rx, rz, kind, theme) {
        const pts = [];
        const steps = 22;
        for (let i = 0; i < steps; i++) {
            const a = (i / steps) * Math.PI * 2;
            const wobble = kind === "water" || kind === "sand"
                ? 1 + Math.sin(a * 3 + cx) * 0.08 + Math.cos(a * 2 + cz) * 0.06
                : 1;
            const wx = cx + Math.cos(a) * rx * wobble;
            const wz = cz + Math.sin(a) * rz * wobble;
            if (wz <= state.camZ + CAM_NEAR) continue;
            pts.push(projectGround(hole, wx, wz));
        }
        if (pts.length < 4) return;

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
            const prev = pts[i - 1];
            const curr = pts[i];
            ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
        }
        ctx.closePath();

        if (kind === "water") {
            const cp = projectGround(hole, cx, cz);
            const g = ctx.createRadialGradient(cp.x - 4, cp.y - 2, 1, cp.x, cp.y, Math.max(8, rx * 5 * cp.scale));
            g.addColorStop(0, theme.waterB);
            g.addColorStop(1, theme.waterA);
            ctx.fillStyle = g;
            ctx.fill();
            ctx.strokeStyle = theme.waterShore;
            ctx.lineWidth = 1.1;
            ctx.stroke();

            const shimmer = Math.sin(performance.now() * 0.003 + cx) * 2.5;
            ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(cp.x - 7 * cp.scale + shimmer, cp.y - 1 * cp.scale);
            ctx.lineTo(cp.x + 5 * cp.scale + shimmer, cp.y - 1 * cp.scale);
            ctx.stroke();
        } else if (kind === "sand") {
            ctx.fillStyle = theme.sand;
            ctx.fill();
            ctx.strokeStyle = theme.sandEdge;
            ctx.lineWidth = 1.2;
            ctx.stroke();
        } else {
            const cp = projectGround(hole, cx, cz);
            const g = ctx.createRadialGradient(cp.x, cp.y, 2, cp.x, cp.y, Math.max(10, rx * 6 * cp.scale));
            g.addColorStop(0, theme.greenA);
            g.addColorStop(1, theme.greenB);
            ctx.fillStyle = g;
            ctx.fill();
            ctx.strokeStyle = theme.greenRim;
            ctx.lineWidth = 1.1;
            ctx.stroke();
        }
    }

    function drawTeeMarkers(hole) {
        if (state.camZ > -1) return;
        [-3.2, 3.2].forEach((tx) => {
            const p = projectGround(hole, tx, 0);
            const s = Math.max(0.3, p.scale);
            ctx.fillStyle = "rgba(0,0,0,0.28)";
            ctx.beginPath();
            ctx.ellipse(p.x, p.y + 0.5, 2.2 * s, 1 * s, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#f8fafc";
            ctx.beginPath();
            ctx.arc(p.x, p.y - 1.5 * s, 1.5 * s, 0, Math.PI * 2);
            ctx.fill();
        });
    }

    function drawFlowerPatch(hole, f) {
        if (f.z <= state.camZ + CAM_NEAR) return;
        const p = projectGround(hole, f.x, f.z);
        if (p.x < -10 || p.x > W + 10 || p.y < HORIZON_Y - 12) return;
        const s = Math.max(0.25, p.scale * 1.1);
        const sway = Math.sin(performance.now() * 0.003 + f.seed) * 0.5 * s;

        ctx.strokeStyle = "#16a34a";
        ctx.lineWidth = Math.max(0.6, 0.9 * s);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + sway, p.y - 3.2 * s);
        ctx.moveTo(p.x + 2 * s, p.y);
        ctx.lineTo(p.x + 2.3 * s + sway, p.y - 2.6 * s);
        ctx.stroke();

        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(p.x + sway, p.y - 3.4 * s, 1.1 * s, 0, Math.PI * 2);
        ctx.arc(p.x + 2.3 * s + sway, p.y - 2.8 * s, 0.95 * s, 0, Math.PI * 2);
        ctx.fill();
    }

    function drawReed(hole, rd) {
        if (rd.z <= state.camZ + CAM_NEAR) return;
        const p = projectGround(hole, rd.x, rd.z);
        if (p.x < -12 || p.x > W + 12 || p.y < HORIZON_Y - 10) return;
        const s = Math.max(0.25, p.scale * 1.25);
        const sway = Math.sin(performance.now() * 0.0028 + rd.seed) * 1.1 * s;
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = Math.max(0.7, s);
        [-1.8, 0, 1.6].forEach((off, idx) => {
            const h = (5.5 + (idx % 2) * 2.2) * s;
            ctx.beginPath();
            ctx.moveTo(p.x + off * s, p.y);
            ctx.quadraticCurveTo(p.x + off * s, p.y - h * 0.5, p.x + off * s + sway, p.y - h);
            ctx.stroke();
        });
    }

    function drawShrub(hole, sb) {
        if (sb.z <= state.camZ + CAM_NEAR + 0.5) return;
        const p = projectGround(hole, sb.x, sb.z);
        if (p.x < -20 || p.x > W + 20 || p.y < HORIZON_Y - 12) return;
        const s = Math.max(0.22, p.scale * 1.25);
        const r = sb.r * s;

        ctx.fillStyle = "rgba(4, 14, 10, 0.25)";
        ctx.beginPath();
        ctx.ellipse(p.x + 1 * s, p.y, r * 1.45, r * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();

        const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.9, r * 0.2, p.x, p.y - r * 0.7, r * 1.3);
        g.addColorStop(0, "#4ade80");
        g.addColorStop(1, "#15803d");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x - r * 0.55, p.y - r * 0.55, r * 0.75, 0, Math.PI * 2);
        ctx.arc(p.x + r * 0.55, p.y - r * 0.5, r * 0.7, 0, Math.PI * 2);
        ctx.arc(p.x, p.y - r * 0.85, r * 0.9, 0, Math.PI * 2);
        ctx.fill();

        if (sb.hasFlowers) {
            ctx.fillStyle = sb.flowerColor;
            [[-0.45, -0.8], [0.35, -0.95], [0.05, -0.55]].forEach(([dx, dy]) => {
                ctx.beginPath();
                ctx.arc(p.x + dx * r, p.y + dy * r, Math.max(0.6, 0.55 * s), 0, Math.PI * 2);
                ctx.fill();
            });
        }
    }

    function drawBleachersAndCrowd(hole, st) {
        if (st.zEnd <= state.camZ + CAM_NEAR + 0.5) return;
        const z0 = Math.max(state.camZ + CAM_NEAR, st.zStart);
        const z1 = st.zEnd;
        if (z1 <= z0) return;

        const projSt = (wx, wy, wz) => project(wx, wy, wz);

        // Sombra de la estructura de estadio sobre el terreno
        const sA = projSt(st.innerX, 0, z0);
        const sB = projSt(st.outerX, 0, z0);
        const sC = projSt(st.outerX, 0, z1);
        const sD = projSt(st.innerX, 0, z1);
        ctx.fillStyle = "rgba(4, 10, 18, 0.34)";
        ctx.beginPath();
        ctx.moveTo(sA.x, sA.y);
        ctx.lineTo(sB.x, sB.y);
        ctx.lineTo(sC.x, sC.y);
        ctx.lineTo(sD.x, sD.y);
        ctx.closePath();
        ctx.fill();

        // Pilares metálicos traseros y delanteros de estadio grande
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1.8;
        [z0, z1].forEach((zp) => {
            const pInBot = projSt(st.innerX, 0, zp);
            const pInTop = projSt(st.innerX, 2.2, zp);
            const pOutBot = projSt(st.outerX, 0, zp);
            const pOutTop = projSt(st.outerX, 11.4, zp);
            ctx.beginPath();
            ctx.moveTo(pInBot.x, pInBot.y);
            ctx.lineTo(pInTop.x, pInTop.y);
            ctx.moveTo(pOutBot.x, pOutBot.y);
            ctx.lineTo(pOutTop.x, pOutTop.y);
            ctx.stroke();
        });

        // 5 filas escalonadas amplias tipo estadio
        const rows = 5;
        for (let r = rows - 1; r >= 0; r--) {
            const rx0 = st.innerX + st.side * (r * 3.15);
            const rx1 = rx0 + st.side * 3.05;
            const ry = 1.2 + r * 1.95;
            const stepTop = ry + 0.72;

            const q1 = projSt(rx0, ry, z0);
            const q2 = projSt(rx1, stepTop, z0);
            const q3 = projSt(rx1, stepTop, z1);
            const q4 = projSt(rx0, ry, z1);

            ctx.fillStyle = r % 2 === 0 ? "#e2e8f0" : "#cbd5e1";
            ctx.beginPath();
            ctx.moveTo(q1.x, q1.y);
            ctx.lineTo(q2.x, q2.y);
            ctx.lineTo(q3.x, q3.y);
            ctx.lineTo(q4.x, q4.y);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = "#334155";
            ctx.lineWidth = 0.8;
            ctx.stroke();

            const f1 = projSt(rx0, ry - 1.2, z0);
            const f4 = projSt(rx0, ry - 1.2, z1);
            ctx.fillStyle = "#1e293b";
            ctx.beginPath();
            ctx.moveTo(q1.x, q1.y);
            ctx.lineTo(f1.x, f1.y);
            ctx.lineTo(f4.x, f4.y);
            ctx.lineTo(q4.x, q4.y);
            ctx.closePath();
            ctx.fill();
        }

        // Muro lateral alto con acento de torneo
        const b1 = projSt(st.innerX, 0, z0);
        const b2 = projSt(st.innerX, 1.75, z0);
        const b3 = projSt(st.innerX, 1.75, z1);
        const b4 = projSt(st.innerX, 0, z1);
        ctx.fillStyle = st.accent;
        ctx.beginPath();
        ctx.moveTo(b1.x, b1.y);
        ctx.lineTo(b2.x, b2.y);
        ctx.lineTo(b3.x, b3.y);
        ctx.lineTo(b4.x, b4.y);
        ctx.closePath();
        ctx.fill();

        // Espectadores sentados en las gradas
        const now = performance.now() * 0.008;
        const cheering = state.crowdCheer > 0;
        const sortedSpec = [...st.spectators].sort((a, b) => (b.y - a.y) || (b.z - a.z));

        for (const sp of sortedSpec) {
            if (sp.z <= state.camZ + CAM_NEAR) continue;
            const jump = cheering ? Math.abs(Math.sin(now * 1.9 + sp.seed)) * 1.45 : 0;
            const seatP = projSt(sp.x, sp.y + jump, sp.z);
            if (seatP.x < -20 || seatP.x > W + 20 || seatP.y < HORIZON_Y - 18) continue;

            const s = Math.max(0.24, seatP.scale * 1.15);
            const sx = seatP.x;
            const sy = seatP.y;
            const clap = cheering
                ? Math.sin(now * 2.8 + sp.seed) * 1.9 * s
                : Math.sin(now * 0.25 + sp.seed) * 0.35 * s;

            ctx.fillStyle = sp.shirt;
            drawRoundRect(sx - 2.1 * s, sy - 4.6 * s, 4.2 * s, 4.4 * s, 1.3 * s);
            ctx.fill();

            ctx.strokeStyle = sp.shirt;
            ctx.lineWidth = Math.max(0.75, 1.1 * s);
            ctx.lineCap = "round";
            ctx.beginPath();
            if (cheering) {
                ctx.moveTo(sx - 1.8 * s, sy - 3.6 * s);
                ctx.lineTo(sx - 3.6 * s, sy - 7.6 * s + clap);
                ctx.moveTo(sx + 1.8 * s, sy - 3.6 * s);
                ctx.lineTo(sx + 3.6 * s, sy - 7.6 * s - clap);
            } else {
                ctx.moveTo(sx - 1.8 * s, sy - 3.6 * s);
                ctx.lineTo(sx - 2.6 * s, sy - 1.4 * s + clap * 0.3);
                ctx.moveTo(sx + 1.8 * s, sy - 3.6 * s);
                ctx.lineTo(sx + 2.6 * s, sy - 1.4 * s - clap * 0.3);
            }
            ctx.stroke();

            ctx.fillStyle = "#fed7aa";
            ctx.beginPath();
            ctx.arc(sx, sy - 6.3 * s, 1.85 * s, 0, Math.PI * 2);
            ctx.fill();
        }

        if (st.hasRoof) {
            const r1 = projSt(st.innerX + st.side * 2.5, 11.8, z0);
            const r2 = projSt(st.outerX + st.side * 1.0, 12.8, z0);
            const r3 = projSt(st.outerX + st.side * 1.0, 12.8, z1);
            const r4 = projSt(st.innerX + st.side * 2.5, 11.8, z1);
            ctx.fillStyle = "rgba(248, 250, 252, 0.94)";
            ctx.beginPath();
            ctx.moveTo(r1.x, r1.y);
            ctx.lineTo(r2.x, r2.y);
            ctx.lineTo(r3.x, r3.y);
            ctx.lineTo(r4.x, r4.y);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = st.accent;
            ctx.lineWidth = 1.6;
            ctx.stroke();
        }
    }

    function drawTree(hole, wx, wz, idx) {
        if (wz <= state.camZ + CAM_NEAR + 1) return;
        const p = projectGround(hole, wx, wz);
        if (p.x < -36 || p.x > W + 36 || p.y < HORIZON_Y - 18) return;
        const s = Math.max(0.24, p.scale * 1.38);
        const sway = Math.sin(performance.now() * 0.0018 + idx * 1.3) * 0.7 * s;
        const x = p.x;
        const y = p.y;

        ctx.fillStyle = "rgba(4, 14, 10, 0.28)";
        ctx.beginPath();
        ctx.ellipse(x + 2.5 * s, y, 8.5 * s, 2.7 * s, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#5c3419";
        drawRoundRect(x - 1.8 * s, y - 9.5 * s, 3.6 * s, 9.8 * s, 1.2 * s);
        ctx.fill();

        const foliage = [
            { dx: -3.2 * s + sway * 0.5, dy: -11.5 * s, r: 6.2 * s, c1: "#15803d", c2: "#064e3b" },
            { dx: 3.4 * s + sway * 0.5,  dy: -11.2 * s, r: 5.8 * s, c1: "#16a34a", c2: "#065f46" },
            { dx: sway,                   dy: -15.6 * s, r: 7.4 * s, c1: "#4ade80", c2: "#047857" }
        ];
        for (const f of foliage) {
            const g = ctx.createRadialGradient(x + f.dx - f.r * 0.28, y + f.dy - f.r * 0.28, f.r * 0.15, x + f.dx, y + f.dy, f.r);
            g.addColorStop(0, f.c1);
            g.addColorStop(1, f.c2);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x + f.dx, y + f.dy, f.r, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function drawFlagAndCup(hole) {
        if (hole.cupZ <= state.camZ + CAM_NEAR) return;
        const p = projectGround(hole, hole.cupX, hole.cupZ);
        const s = Math.max(0.26, p.scale * 1.42);
        const cx = p.x;
        const cy = p.y;

        ctx.fillStyle = "#090d16";
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(1.8, 4.2 * s), Math.max(0.9, 1.9 * s), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.lineWidth = Math.max(0.6, 0.9 * s);
        ctx.stroke();

        const poleH = Math.max(12, 27 * s);
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = Math.max(1.0, 1.4 * s);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy - poleH);
        ctx.stroke();

        const t = performance.now() * 0.007;
        const dir = state.windX >= 0 ? 1 : -1;
        const fw = Math.max(6, 12.5 * s) * dir;
        const fh = Math.max(4, 7.2 * s);
        const w1 = Math.sin(t) * 1.6 * s;
        const w2 = Math.cos(t * 1.3) * 1.9 * s;

        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.moveTo(cx, cy - poleH);
        ctx.quadraticCurveTo(cx + fw * 0.55, cy - poleH + fh * 0.2 + w1, cx + fw, cy - poleH + fh * 0.45 + w2);
        ctx.quadraticCurveTo(cx + fw * 0.5, cy - poleH + fh * 0.8 + w1 * 0.5, cx, cy - poleH + fh);
        ctx.closePath();
        ctx.fill();
    }

    function drawAimParabola(hole) {
        if (state.phase !== "aim" && state.phase !== "charging") return;

        const previewPower = state.phase === "charging" ? Math.max(0.25, state.power) : 1.0;
        const vel = computeShotVelocity(previewPower);
        const club = CLUBS[config.club] || CLUBS.driver;
        const totalT = vel.flightTime;
        const steps = 26;
        const flow = (performance.now() * 0.0022) % (1 / steps);

        ctx.save();
        ctx.strokeStyle = "rgba(6, 16, 28, 0.34)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
            const t = (i / steps) * totalT;
            const wx = state.ball.x + vel.vx * t + (club.id === "putter" ? 0 : 0.26 * state.windX * t * t);
            const wz = state.ball.z + vel.vz * t + (club.id === "putter" ? 0 : 0.21 * state.windZ * t * t);
            const gp = project(wx, 0, wz);
            if (i === 0) ctx.moveTo(gp.x, gp.y);
            else ctx.lineTo(gp.x, gp.y);
        }
        ctx.stroke();
        ctx.restore();

        const arcColor = state.phase === "charging"
            ? (state.power >= 0.90 ? "#34d399" : "#facc15")
            : "#fef08a";

        ctx.save();
        ctx.strokeStyle = state.phase === "charging"
            ? "rgba(250, 204, 21, 0.48)"
            : "rgba(56, 189, 248, 0.44)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
            const t = (i / steps) * totalT;
            const wx = state.ball.x + vel.vx * t + (club.id === "putter" ? 0 : 0.26 * state.windX * t * t);
            const wz = state.ball.z + vel.vz * t + (club.id === "putter" ? 0 : 0.21 * state.windZ * t * t);
            const wy = club.id === "putter" ? 0.15 : Math.max(0, vel.vy * t - 0.5 * GRAVITY * t * t);
            const p = project(wx, wy, wz);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();

        for (let i = 1; i <= 16; i++) {
            const u = Math.min(1, ((i - 1) / 16 + flow * 1.6) % 1);
            const t = u * totalT;
            const wx = state.ball.x + vel.vx * t + (club.id === "putter" ? 0 : 0.26 * state.windX * t * t);
            const wz = state.ball.z + vel.vz * t + (club.id === "putter" ? 0 : 0.21 * state.windZ * t * t);
            const wy = club.id === "putter" ? 0.15 : Math.max(0, vel.vy * t - 0.5 * GRAVITY * t * t);
            const p = project(wx, wy, wz);
            ctx.fillStyle = arcColor;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 1.55 - u * 0.45, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        const targetP = projectGround(hole, state.aimX, state.aimZ);
        const pulse = 1 + Math.sin(performance.now() * 0.007) * 0.14;
        const rx = Math.max(4, 8.5 * targetP.scale * pulse);
        const ry = Math.max(2, rx * 0.45);

        ctx.fillStyle = "rgba(254, 240, 138, 0.22)";
        ctx.beginPath();
        ctx.ellipse(targetP.x, targetP.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(targetP.x, targetP.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.arc(targetP.x, targetP.y, Math.max(1.2, 2.0 * targetP.scale), 0, Math.PI * 2);
        ctx.fill();
    }

    function drawGolferAndBall(hole) {
        const b = state.ball;

        if (b.trail.length > 1) {
            ctx.save();
            ctx.lineCap = "round";
            for (let i = 1; i < b.trail.length; i++) {
                const a = b.trail[i - 1];
                const c = b.trail[i];
                if (a.z <= state.camZ + CAM_NEAR || c.z <= state.camZ + CAM_NEAR) continue;
                const p1 = project(a.x, a.y, a.z);
                const p2 = project(c.x, c.y, c.z);
                ctx.strokeStyle = `rgba(255, 255, 255, ${(i / b.trail.length) * 0.55})`;
                ctx.lineWidth = 1.2 + (i / b.trail.length) * 1.4;
                ctx.beginPath();
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(p2.x, p2.y);
                ctx.stroke();
            }
            ctx.restore();
        }

        // Golfista estático donde realizó el tiro: ejecuta el swing y se mantiene visible en el remate mirando volar la bola
        const inShotView = state.phase === "flight" || state.phase === "hole_out";
        const golferBallX = inShotView ? b.safeX : b.x;
        const golferBallZ = inShotView ? b.safeZ : b.z;
        if ((state.phase === "aim" || state.phase === "charging" || inShotView) && golferBallZ + 0.35 > state.camZ + CAM_NEAR) {
            const gp = projectGround(hole, golferBallX - 2.35, golferBallZ + 0.35);
            const bp = projectGround(hole, golferBallX, golferBallZ);
            const gx = gp.x;
            const gy = gp.y;
            const s = Math.max(0.55, Math.min(1.2, gp.scale * 1.05));

            // Ángulo natural del palo alrededor del hombro:
            // 0 = apuntando abajo-derecha hacia la bola; negativo = backswing arriba-izquierda; positivo = follow-through arriba-derecha
            const ballAngle = Math.atan2(bp.x - (gx + 1.5 * s), bp.y - (gy - 14.5 * s));
            const maxBack = config.club === "putter" ? 0.52 : 2.15;
            const followMax = config.club === "putter" ? 0.58 : 2.28;
            let swingOffset = 0;

            if (state.phase === "aim") {
                swingOffset = Math.sin(performance.now() * 0.004) * 0.03;
            } else if (state.phase === "charging") {
                swingOffset = -Math.min(1, state.power) * maxBack;
            } else if (state.golferSwing > 0) {
                const p = 1 - state.golferSwing / 0.48; // 0 -> 1
                const peak = state.swingPeakAngle ?? -maxBack;
                if (p < 0.22) {
                    const u = p / 0.22;
                    swingOffset = peak * (1 - u * u);
                } else {
                    const u = (p - 0.22) / 0.78;
                    const eased = 1 - Math.pow(1 - u, 3);
                    swingOffset = eased * followMax;
                }
            } else if (inShotView) {
                // Quieto en la postura final mirando volar la pelota o celebrando el hoyo
                swingOffset = followMax;
            }

            const shoulderX = gx + 1.4 * s;
            const shoulderY = gy - 15.2 * s;
            const clubAngle = ballAngle + swingOffset;
            const clubLen = Math.hypot(bp.x - shoulderX, bp.y - shoulderY);

            const gripX = shoulderX + Math.sin(clubAngle) * (clubLen * 0.36);
            const gripY = shoulderY + Math.cos(clubAngle) * (clubLen * 0.36);
            const headX = shoulderX + Math.sin(clubAngle) * clubLen;
            const headY = shoulderY + Math.cos(clubAngle) * clubLen;

            // Sombra en el césped
            ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
            ctx.beginPath();
            ctx.ellipse(gx, gy, 6.2 * s, 2.2 * s, 0, 0, Math.PI * 2);
            ctx.fill();

            // Piernas ligeramente abiertas en postura atlética
            ctx.strokeStyle = "#f1f5f9";
            ctx.lineWidth = 2.6 * s;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(gx - 1.8 * s, gy - 8.8 * s);
            ctx.lineTo(gx - 3.0 * s, gy - 0.5 * s);
            ctx.moveTo(gx + 1.8 * s, gy - 8.8 * s);
            ctx.lineTo(gx + 3.2 * s, gy - 0.5 * s);
            ctx.stroke();

            // Torso inclinado levemente hacia adelante
            ctx.save();
            ctx.translate(gx, gy - 13.5 * s);
            ctx.rotate(0.14);
            ctx.fillStyle = "#10b981";
            drawRoundRect(-4.6 * s, -4.8 * s, 9.2 * s, 10 * s, 3 * s);
            ctx.fill();
            ctx.restore();

            // Cabeza + gorra mirando la bola
            ctx.fillStyle = "#fed7aa";
            ctx.beginPath();
            ctx.arc(gx + 1.2 * s, gy - 21.8 * s, 3.8 * s, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = "#2563eb";
            ctx.beginPath();
            ctx.arc(gx + 1.1 * s, gy - 23.0 * s, 4.0 * s, Math.PI, 0);
            ctx.fill();
            ctx.fillRect(gx + 0.8 * s, gy - 23.4 * s, 5.6 * s, 1.6 * s);

            // Estela curva del swing al golpear
            if (state.golferSwing > 0 && config.club !== "putter") {
                state.swingArc.push({ x: headX, y: headY });
                if (state.swingArc.length > 9) state.swingArc.shift();
                if (state.swingArc.length > 1) {
                    ctx.save();
                    ctx.lineCap = "round";
                    for (let i = 1; i < state.swingArc.length; i++) {
                        ctx.strokeStyle = `rgba(255, 255, 255, ${(i / state.swingArc.length) * 0.55})`;
                        ctx.lineWidth = 1.8;
                        ctx.beginPath();
                        ctx.moveTo(state.swingArc[i - 1].x, state.swingArc[i - 1].y);
                        ctx.lineTo(state.swingArc[i].x, state.swingArc[i].y);
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            }

            // Varilla metálica + grip + cabeza del palo
            ctx.strokeStyle = "#cbd5e1";
            ctx.lineWidth = 1.45 * s;
            ctx.beginPath();
            ctx.moveTo(gripX, gripY);
            ctx.lineTo(headX, headY);
            ctx.stroke();

            // Grip oscuro en las manos
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 2.1 * s;
            ctx.beginPath();
            ctx.moveTo(gripX, gripY);
            ctx.lineTo(
                gripX + (headX - gripX) * 0.22,
                gripY + (headY - gripY) * 0.22
            );
            ctx.stroke();

            // Brazos unidos del hombro al grip
            ctx.strokeStyle = "#34d399";
            ctx.lineWidth = 2.0 * s;
            ctx.beginPath();
            ctx.moveTo(shoulderX - 1.5 * s, shoulderY);
            ctx.lineTo(gripX, gripY);
            ctx.moveTo(shoulderX + 1.2 * s, shoulderY + 0.6 * s);
            ctx.lineTo(gripX, gripY);
            ctx.stroke();

            // Cabeza del palo diferenciada
            ctx.fillStyle = config.club === "driver" ? "#1e293b" : "#94a3b8";
            ctx.beginPath();
            const headR = config.club === "driver" ? 2.6 * s : 1.9 * s;
            ctx.ellipse(
                headX + Math.cos(clubAngle) * 1.2 * s,
                headY - Math.sin(clubAngle) * 0.6 * s,
                headR,
                headR * 0.6,
                clubAngle,
                0,
                Math.PI * 2
            );
            ctx.fill();
        }

        // Bola esférica 3D + sombra proyectada sobre el césped plano
        if (state.phase !== "hole_out" && b.z > state.camZ + CAM_NEAR) {
            const gsp = project(b.x, 0, b.z);
            const bp = project(b.x, b.y, b.z);
            const r = Math.max(1.35, 2.5 * bp.scale);

            ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
            ctx.beginPath();
            ctx.ellipse(gsp.x, gsp.y, r * 1.15, Math.max(0.7, r * 0.55), 0, 0, Math.PI * 2);
            ctx.fill();

            const bg = ctx.createRadialGradient(bp.x - r * 0.35, bp.y - r - r * 0.25, r * 0.15, bp.x, bp.y - r, r);
            bg.addColorStop(0, "#ffffff");
            bg.addColorStop(0.7, "#e2e8f0");
            bg.addColorStop(1, "#94a3b8");
            ctx.fillStyle = bg;
            ctx.beginPath();
            ctx.arc(bp.x, bp.y - r, r, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function drawCanvasHud(hole) {
        // Contenedor de Viento (izquierda)
        ctx.fillStyle = "rgba(9, 14, 26, 0.72)";
        drawRoundRect(8, 8, 76, 20, 6);
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.38)";
        ctx.lineWidth = 1;
        ctx.stroke();

        const windMag = Math.hypot(state.windX, state.windZ).toFixed(1);
        const windAng = Math.atan2(state.windX, state.windZ);
        ctx.fillStyle = "#f1f5f9";
        ctx.font = "600 6.8px 'Outfit', system-ui, sans-serif";
        ctx.fillText(`Viento ${windMag}`, 13, 20.5);

        const ax = 72, ay = 18;
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(ax - Math.sin(windAng) * 4.2, ay + Math.cos(windAng) * 4.2);
        ctx.lineTo(ax + Math.sin(windAng) * 4.2, ay - Math.cos(windAng) * 4.2);
        ctx.stroke();

        if (!demoMode) {
            // Contenedor de foto de perfil + tiempo al lado del viento
            ctx.fillStyle = "rgba(9, 14, 26, 0.72)";
            drawRoundRect(88, 8, 62, 20, 6);
            ctx.fill();
            ctx.strokeStyle = "rgba(148, 163, 184, 0.38)";
            ctx.lineWidth = 1;
            ctx.stroke();

            const avX = 98, avY = 18, avR = 6.8;
            ctx.save();
            ctx.beginPath();
            ctx.arc(avX, avY, avR, 0, Math.PI * 2);
            ctx.clip();
            if (playerProfile.imgLoaded && playerProfile.img) {
                ctx.drawImage(playerProfile.img, avX - avR, avY - avR, avR * 2, avR * 2);
            } else {
                ctx.fillStyle = "#0f766e";
                ctx.fillRect(avX - avR, avY - avR, avR * 2, avR * 2);
                const initial = (playerProfile.name || "J").trim().charAt(0).toUpperCase() || "J";
                ctx.fillStyle = "#f8fafc";
                ctx.font = "700 7px 'Outfit', system-ui, sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(initial, avX, avY + 0.5);
                ctx.textAlign = "left";
                ctx.textBaseline = "alphabetic";
            }
            ctx.restore();
            ctx.strokeStyle = "rgba(52, 211, 153, 0.75)";
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.arc(avX, avY, avR, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = "#f1f5f9";
            ctx.font = "700 7px 'JetBrains Mono', monospace";
            ctx.fillText(formatHudClock(state.elapsedSec), 110, 20.5);

            // Contenedor derecho: PIN, debajo HOYO X / Y, debajo puntos
            const distCup = Math.max(0, Math.round(Math.hypot(hole.cupX - state.ball.x, hole.cupZ - state.ball.z)));
            ctx.fillStyle = "rgba(9, 14, 26, 0.74)";
            drawRoundRect(W - 86, 8, 78, 43, 6);
            ctx.fill();
            ctx.strokeStyle = "rgba(52, 211, 153, 0.48)";
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.fillStyle = "#34d399";
            ctx.font = "700 7.2px 'JetBrains Mono', monospace";
            ctx.fillText(`PIN ${distCup}m`, W - 79, 19);

            ctx.fillStyle = "#f8fafc";
            ctx.font = "700 6.8px 'Outfit', system-ui, sans-serif";
            ctx.fillText(`HOYO ${hole.num} / ${state.holesTotal}`, W - 79, 31.5);

            ctx.fillStyle = "#facc15";
            ctx.font = "700 6.8px 'JetBrains Mono', monospace";
            ctx.fillText(`${state.score} PTS`, W - 79, 43.5);
        }

        // Barra vertical moderna de POTENCIA
        const bx = 11, by = 80, bw = 9, bh = 108;
        ctx.fillStyle = "rgba(9, 14, 26, 0.72)";
        drawRoundRect(bx - 3, by - 3, bw + 6, bh + 18, 5);
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.stroke();

        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        drawRoundRect(bx, by, bw, bh, 3);
        ctx.fill();

        // Zona dulce superior (90%–102%)
        ctx.fillStyle = "rgba(52, 211, 153, 0.34)";
        ctx.fillRect(bx, by + Math.round(bh * 0.03), bw, Math.round(bh * 0.12));

        const pVal = state.phase === "flight" ? state.shotPowerLocked : state.power;
        const fillH = bh * Math.max(0, Math.min(1, pVal));
        if (fillH > 0.5) {
            const grad = ctx.createLinearGradient(0, by + bh, 0, by);
            grad.addColorStop(0, "#38bdf8");
            grad.addColorStop(0.65, "#facc15");
            grad.addColorStop(1, "#34d399");
            ctx.fillStyle = grad;
            drawRoundRect(bx, by + bh - fillH, bw, fillH, 3);
            ctx.fill();
        }

        ctx.fillStyle = "#e2e8f0";
        ctx.font = "700 5.8px 'JetBrains Mono', monospace";
        ctx.fillText("PWR", bx - 1, by + bh + 10.5);

        // Banner breve solo durante el juego activo (el hoyo anotado ya muestra su tarjeta HTML dedicada en Golf.razor)
        if (state.banner && (demoMode || state.phase !== "hole_out")) {
            ctx.font = "700 10px 'Outfit', system-ui, sans-serif";
            const tw = ctx.measureText(state.banner.text).width;
            const px = (W - tw) * 0.5 - 12;
            ctx.fillStyle = "rgba(9, 14, 26, 0.85)";
            drawRoundRect(px, 38, tw + 24, 22, 8);
            ctx.fill();
            ctx.strokeStyle = state.banner.color;
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.fillStyle = state.banner.color;
            ctx.fillText(state.banner.text, px + 12, 52.5);
        }
    }

    function render() {
        if (!ctx || !state) return;
        const theme = THEMES[config.theme] || THEMES.day;
        const holes = activeHoles();
        const hole = holes[state.holeIndex % holes.length];
        const rainy = isRainyMode();
        const now = performance.now();

        const sky = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
        sky.addColorStop(0, rainy ? "#1e293b" : theme.skyTop);
        sky.addColorStop(0.55, rainy ? "#334155" : theme.skyMid);
        sky.addColorStop(1, rainy ? "#475569" : theme.skyBot);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, HORIZON_Y);

        if (!rainy) {
            const sx = W - 54, sy = 22;
            const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 22);
            glow.addColorStop(0, theme.sunCore);
            glow.addColorStop(0.35, theme.sunGlow);
            glow.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(sx, sy, 22, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = theme.sunCore;
            ctx.beginPath();
            ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
            ctx.fill();
        }

        if (config.theme === "night" && !rainy) {
            ctx.fillStyle = "rgba(248, 250, 252, 0.78)";
            for (let i = 0; i < 20; i++) {
                ctx.beginPath();
                ctx.arc((i * 47 + 13) % W, (i * 19 + 7) % (HORIZON_Y - 14), 0.7, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        ctx.fillStyle = rainy ? "rgba(71, 85, 105, 0.85)" : theme.cloud;
        for (const cl of CLOUDS) {
            const cx = ((cl.x + now * 0.004 * cl.speed) % (W + 80)) - 40;
            ctx.beginPath();
            ctx.ellipse(cx, cl.y, cl.w * 0.4, cl.h * 0.45, 0, 0, Math.PI * 2);
            ctx.ellipse(cx - cl.w * 0.22, cl.y + 1.5, cl.w * 0.28, cl.h * 0.35, 0, 0, Math.PI * 2);
            ctx.ellipse(cx + cl.w * 0.24, cl.y + 1.5, cl.w * 0.3, cl.h * 0.36, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.fillStyle = theme.mtnFar;
        ctx.beginPath();
        ctx.moveTo(0, HORIZON_Y);
        for (let x = 0; x <= W; x += 24) {
            const h = 11 + Math.sin(x * 0.03 + 1.2) * 5 + Math.cos(x * 0.07) * 3;
            ctx.lineTo(x, HORIZON_Y - h);
        }
        ctx.lineTo(W, HORIZON_Y);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = theme.mtnNear;
        ctx.beginPath();
        ctx.moveTo(0, HORIZON_Y);
        for (let x = 0; x <= W; x += 20) {
            const h = 6 + Math.sin(x * 0.05 + 3.1) * 4 + Math.cos(x * 0.09) * 2.5;
            ctx.lineTo(x, HORIZON_Y - h);
        }
        ctx.lineTo(W, HORIZON_Y);
        ctx.closePath();
        ctx.fill();

        const groundGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, H);
        groundGrad.addColorStop(0, theme.roughA);
        groundGrad.addColorStop(1, theme.roughB);
        ctx.fillStyle = groundGrad;
        ctx.fillRect(0, HORIZON_Y, W, GROUND_H);

        // Suelo plano en perspectiva continua (rough y fairway verde claro a lo largo de todo el hoyo)
        const stepY = 1.5;
        for (let y = HORIZON_Y + 1; y < H; y += stepY) {
            const inv = Math.max(0.015, (y + stepY * 0.5 - HORIZON_Y) / GROUND_H);
            const zRel = CAM_NEAR + (1 / inv - 1) / CAM_K;
            const wz = state.camZ + zRel;
            const stripe = Math.floor(wz / 14) % 2 === 0;

            ctx.fillStyle = stripe ? theme.roughA : theme.roughB;
            ctx.fillRect(0, y, W, stepY + 0.4);

            if (wz >= -10 && wz <= hole.length + 35) {
                const fc = fairwayCenter(hole, Math.max(0, Math.min(hole.length, wz)));
                const xLeft = W * 0.5 + (fc - hole.fairW - state.camX) * 6.4 * inv;
                const xRight = W * 0.5 + (fc + hole.fairW - state.camX) * 6.4 * inv;
                const fw = xRight - xLeft;
                if (fw > 0.5) {
                    ctx.fillStyle = stripe ? theme.fairA : theme.fairB;
                    ctx.fillRect(xLeft, y, fw, stepY + 0.4);
                }
            }

            if (hole.rivers) {
                const flowShift = performance.now() * 0.016;
                for (const r of hole.rivers) {
                    if (wz >= r.zStart && wz <= r.zEnd) {
                        const rCx = getRiverCenterX(hole, r, wz);
                        const rLeft = W * 0.5 + (rCx - r.width * 0.5 - state.camX) * 6.4 * inv;
                        const rRight = W * 0.5 + (rCx + r.width * 0.5 - state.camX) * 6.4 * inv;
                        const rw = rRight - rLeft;
                        if (rw > 0.4) {
                            const bankW = Math.max(0.8, 1.3 * 6.4 * inv);
                            ctx.fillStyle = theme.waterShore;
                            ctx.fillRect(rLeft - bankW, y, rw + bankW * 2, stepY + 0.4);
                            const waterFlow = Math.floor((wz - flowShift) / 14) % 2 === 0;
                            ctx.fillStyle = waterFlow ? theme.waterB : theme.waterA;
                            ctx.fillRect(rLeft, y, rw, stepY + 0.4);
                            if (rw > 3) {
                                ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
                                ctx.fillRect(rLeft + rw * 0.36, y, Math.max(0.6, rw * 0.14), stepY + 0.4);
                            }
                        }
                    }
                }
            }
        }

        const hazeGrad = ctx.createLinearGradient(0, HORIZON_Y - 2, 0, HORIZON_Y + 14);
        hazeGrad.addColorStop(0, theme.haze);
        hazeGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = hazeGrad;
        ctx.fillRect(0, HORIZON_Y - 2, W, 16);

        for (const w of hole.waters) {
            drawGroundEllipseFeature(hole, w.x, w.z, w.rx, w.rz, "water", theme);
        }
        drawGroundEllipseFeature(hole, hole.cupX, hole.cupZ, hole.greenR, hole.greenR, "green", theme);
        for (const bk of hole.bunkers) {
            drawGroundEllipseFeature(hole, bk.x, bk.z, bk.rx, bk.rz, "sand", theme);
        }

        drawTeeMarkers(hole);

        // Flores planas sobre el césped
        if (state.decor?.flowers) {
            for (const fl of state.decor.flowers) drawFlowerPatch(hole, fl);
        }

        // Ordenar todos los objetos con volumen por profundidad Z (montañas, obstáculos, árboles, arbustos, juncos, gradas con público, bandera)
        const treeList = state.decor?.trees ?? hole.trees;
        const props = treeList.map(([tx, tz], idx) => ({ type: "tree", z: tz, x: tx, idx }));
        if (hole.obstacles) {
            for (const obs of hole.obstacles) props.push({ type: "obstacle", z: obs.z, data: obs });
        }
        if (state.decor) {
            if (state.decor.mountains) {
                for (const m of state.decor.mountains) props.push({ type: "mountain", z: m.z, data: m });
            }
            for (const sb of state.decor.shrubs) props.push({ type: "shrub", z: sb.z, data: sb });
            for (const rd of state.decor.reeds) props.push({ type: "reed", z: rd.z, data: rd });
            for (const st of state.decor.stands) props.push({ type: "stand", z: st.zCenter, data: st });
        }
        props.push({ type: "flag", z: hole.cupZ });
        props.sort((a, b) => b.z - a.z);

        for (const item of props) {
            if (item.type === "mountain") drawMountain3D(hole, item.data);
            else if (item.type === "obstacle") drawObstacle(hole, item.data);
            else if (item.type === "tree") drawTree(hole, item.x, item.z, item.idx);
            else if (item.type === "shrub") drawShrub(hole, item.data);
            else if (item.type === "reed") drawReed(hole, item.data);
            else if (item.type === "stand") drawBleachersAndCrowd(hole, item.data);
            else drawFlagAndCup(hole);
        }

        drawAimParabola(hole);
        drawGolferAndBall(hole);

        if (state.decor?.motes) {
            ctx.fillStyle = theme.moteColor;
            for (const m of state.decor.motes) {
                ctx.beginPath();
                ctx.arc(m.x, m.y, config.theme === "night" ? 1.1 : 0.75, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        for (const pt of state.particles) {
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.r || 1.2, 0, Math.PI * 2);
            ctx.fill();
        }

        if (state.decor?.rainDrops && state.decor.rainDrops.length > 0) {
            ctx.strokeStyle = "rgba(186, 230, 253, 0.44)";
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            for (const rd of state.decor.rainDrops) {
                ctx.moveTo(rd.x, rd.y);
                ctx.lineTo(rd.x - 2.2, rd.y + rd.len);
            }
            ctx.stroke();
        }

        drawCanvasHud(hole);
    }

    function loop(now) {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        update(dt);
        render();
        rafId = requestAnimationFrame(loop);
    }

    function updateAimFromClient(clientX, clientY) {
        if (!canvas || !state || (state.phase !== "aim" && state.phase !== "charging")) return;
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const sx = ((clientX - rect.left) / rect.width) * W;
        const sy = ((clientY - rect.top) / rect.height) * H;
        const g = unprojectGround(sx, sy);
        state.aimX = g.x;
        state.aimZ = g.z;
        clampAimToClub();
        pushHud();
    }

    function onPointerDown(e) {
        if (demoMode || !state) return;
        ensureAudio();
        if (e.pointerType === "touch") {
            e.preventDefault();
            updateAimFromClient(e.clientX, e.clientY);
            return;
        }
        if (e.button === 0 && state.phase === "aim") {
            updateAimFromClient(e.clientX, e.clientY);
            startCharge();
        }
    }

    function onPointerMove(e) {
        if (demoMode || !state) return;
        if (e.pointerType === "touch") {
            e.preventDefault();
            updateAimFromClient(e.clientX, e.clientY);
        } else if (state.phase === "aim") {
            updateAimFromClient(e.clientX, e.clientY);
        }
    }

    function onPointerUp() {
        if (demoMode || !state) return;
        if (state.phase === "charging") {
            releaseCharge();
        }
    }

    function onKeyDown(e) {
        if (demoMode || !state) return;
        const tag = e.target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

        if (e.code === "Digit1") window.golfGame.setClub("driver");
        else if (e.code === "Digit2") window.golfGame.setClub("iron");
        else if (e.code === "Digit3") window.golfGame.setClub("wedge");
        else if (e.code === "Digit4") window.golfGame.setClub("putter");
        else if (e.code === "Space") {
            e.preventDefault();
            if (state.phase === "aim") startCharge();
        }
    }

    function onKeyUp(e) {
        if (demoMode || !state) return;
        if (e.code === "Space" && state.phase === "charging") {
            e.preventDefault();
            releaseCharge();
        }
    }

    window.golfGame = {
        init(canvasEl, netRef, initialConfig) {
            this.dispose();
            if (window.golfHero) window.golfHero.dispose();
            demoMode = false;
            canvas = canvasEl;
            dotNetRef = netRef;

            if (initialConfig) {
                muted = !!initialConfig.muted;
                setPlayerProfile(initialConfig.playerName, initialConfig.playerPhoto);
                config = { ...config, ...initialConfig };
            }

            canvas.width = W * RENDER_SCALE;
            canvas.height = H * RENDER_SCALE;
            ctx = canvas.getContext("2d");
            ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
            ctx.imageSmoothingEnabled = true;

            state = createRoundState();
            setupHole(0);

            canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
            canvas.addEventListener("pointermove", onPointerMove, { passive: false });
            window.addEventListener("pointerup", onPointerUp);
            window.addEventListener("keydown", onKeyDown);
            window.addEventListener("keyup", onKeyUp);
            document.addEventListener("visibilitychange", onVisibilityChange);

            syncMusic();
            lastTime = performance.now();
            rafId = requestAnimationFrame(loop);
        },

        newRound(newConfig) {
            if (newConfig) config = { ...config, ...newConfig };
            state = createRoundState();
            setupHole(0);
        },

        nextHole() {
            advanceAfterHoleOut();
        },

        setClub(clubId) {
            if (!CLUBS[clubId] || !state) return;
            config.club = clubId;
            clampAimToClub();
            pushHud();
        },

        setTheme(themeId) {
            if (THEMES[themeId]) config.theme = themeId;
        },

        setMuted(val) {
            muted = !!val;
            syncMusic();
        },

        setProfile(profile) {
            if (profile) {
                setPlayerProfile(profile.playerName, profile.playerPhoto);
            } else {
                setPlayerProfile("", "");
            }
        },

        startCharge() {
            startCharge();
        },

        releaseCharge() {
            releaseCharge();
        },

        dispose() {
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            if (canvas) {
                canvas.removeEventListener("pointerdown", onPointerDown);
                canvas.removeEventListener("pointermove", onPointerMove);
            }
            window.removeEventListener("pointerup", onPointerUp);
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
            document.removeEventListener("visibilitychange", onVisibilityChange);
            if (bgMusic) {
                bgMusic.pause();
                bgMusic.currentTime = 0;
            }
            canvas = null;
            ctx = null;
            dotNetRef = null;
        }
    };

    window.golfHero = {
        init(canvasEl) {
            if (!canvasEl) return;
            window.golfGame.dispose();
            this.dispose();

            demoMode = true;
            canvas = canvasEl;
            dotNetRef = null;
            config = { circuit: "3H", theme: "day", club: "driver" };

            canvas.width = W * RENDER_SCALE;
            canvas.height = H * RENDER_SCALE;
            ctx = canvas.getContext("2d");
            ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
            ctx.imageSmoothingEnabled = true;

            state = createRoundState();
            setupHole(0);

            lastTime = performance.now();
            rafId = requestAnimationFrame(loop);
        },

        dispose() {
            if (!demoMode) return;
            demoMode = false;
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            canvas = null;
            ctx = null;
        }
    };
})();
