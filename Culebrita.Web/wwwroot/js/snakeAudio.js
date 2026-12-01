(() => {
    let audioCtx = null;
    let masterGain = null;
    let sfxBus = null;
    let musicBus = null;
    let musicFilter = null;
    let delayNode = null;

    let rainBuffer = null;
    let rainSource = null;
    let rainGain = null;

    let muted = false;
    let musicLoopId = null;
    let musicActive = false;
    let musicMode = "menu"; // "menu" | "playing" | "paused"
    let stormMode = false;
    let winterMode = false;
    let autumnMode = false;
    let stepIndex = 0;

    let unlockBound = false;
    let visibilityBound = false;

    // Progresión tranquila (Cmaj9 -> Am9 -> Fmaj9 -> G6)
    const CALM_CHORDS = [
        [261.63, 329.63, 392.00, 493.88, 587.33],
        [220.00, 261.63, 329.63, 392.00, 493.88],
        [174.61, 220.00, 261.63, 329.63, 392.00],
        [196.00, 246.94, 293.66, 329.63, 440.00]
    ];
    const CALM_MELODY_NOTES = [523.25, 587.33, 659.25, 783.99, 880.00, 987.77];
    const CALM_MELODY_PATTERN = [0, -1, 2, 4, -1, 3, 2, -1, 1, 2, -1, 5, 3, -1, 2, 0];

    // Progresión tormentosa menor (Am(add9) -> Fmaj7 -> Dm9 -> E7sus4)
    const STORM_CHORDS = [
        [220.00, 261.63, 329.63, 493.88],
        [174.61, 220.00, 261.63, 329.63],
        [146.83, 174.61, 220.00, 329.63],
        [164.81, 220.00, 246.94, 293.66]
    ];
    const STORM_MELODY_NOTES = [440.00, 493.88, 523.25, 587.33, 659.25, 698.46];
    const STORM_MELODY_PATTERN = [0, -1, 2, 1, -1, 4, 3, -1, 2, 0, -1, 5, 4, 3, 1, -1];

    // Progresión cálida y rítmica para otoño (Dm9 -> Bbmaj7 -> Gm9 -> A7sus4)
    const AUTUMN_CHORDS = [
        [293.66, 349.23, 440.00, 523.25],
        [233.08, 293.66, 349.23, 440.00],
        [196.00, 233.08, 293.66, 392.00],
        [220.00, 293.66, 329.63, 392.00]
    ];
    const AUTUMN_MELODY_NOTES = [587.33, 659.25, 698.46, 783.99, 880.00, 1046.50];
    const AUTUMN_MELODY_PATTERN = [0, 2, -1, 4, 3, -1, 2, 1, 0, 2, 4, -1, 5, 4, 2, -1];

    function ensureContext() {
        if (audioCtx) return audioCtx;

        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;

        audioCtx = new Ctx();

        masterGain = audioCtx.createGain();
        masterGain.gain.value = muted ? 0 : 0.85;
        masterGain.connect(audioCtx.destination);

        // Bus de efectos con filtro cálido
        sfxBus = audioCtx.createBiquadFilter();
        sfxBus.type = "lowpass";
        sfxBus.frequency.value = 3200;
        sfxBus.connect(masterGain);

        // Bus de música ambiental con filtro y eco
        musicFilter = audioCtx.createBiquadFilter();
        musicFilter.type = "lowpass";
        musicFilter.frequency.value = stormMode ? 900 : 1150;

        musicBus = audioCtx.createGain();
        musicBus.gain.value = 0.24;
        musicBus.connect(musicFilter);
        musicFilter.connect(masterGain);

        delayNode = audioCtx.createDelay(1.0);
        delayNode.delayTime.value = 0.36;
        const delayFeedback = audioCtx.createGain();
        delayFeedback.gain.value = 0.26;
        const delayWet = audioCtx.createGain();
        delayWet.gain.value = 0.30;

        musicFilter.connect(delayNode);
        delayNode.connect(delayFeedback);
        delayFeedback.connect(delayNode);
        delayNode.connect(delayWet);
        delayWet.connect(masterGain);

        // Bus de lluvia ambiental
        rainGain = audioCtx.createGain();
        rainGain.gain.value = 0;

        const rainFilterLow = audioCtx.createBiquadFilter();
        rainFilterLow.type = "lowpass";
        rainFilterLow.frequency.value = 1850;

        const rainFilterHigh = audioCtx.createBiquadFilter();
        rainFilterHigh.type = "highpass";
        rainFilterHigh.frequency.value = 260;

        rainGain.connect(rainFilterHigh);
        rainFilterHigh.connect(rainFilterLow);
        rainFilterLow.connect(masterGain);

        return audioCtx;
    }

    function ensureRainBuffer(ctx) {
        if (rainBuffer) return rainBuffer;

        // 3 segundos de ruido rosa suave continuo para textura realista de lluvia
        const sampleRate = ctx.sampleRate;
        const length = sampleRate * 3;
        const buffer = ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);

        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
            b6 = white * 0.115926;

            // Microgotas sutiles ocasionales
            const droplet = Math.random() < 0.0018 ? (Math.random() - 0.5) * 0.18 : 0;
            data[i] = Math.max(-1, Math.min(1, pink + droplet));
        }

        // Crossfade ligero en los bordes para bucle sin saltos
        const fadeSamples = Math.floor(sampleRate * 0.05);
        for (let i = 0; i < fadeSamples; i++) {
            const ratio = i / fadeSamples;
            data[i] *= ratio;
            data[length - 1 - i] *= ratio;
        }

        rainBuffer = buffer;
        return rainBuffer;
    }

    function updateRainState() {
        const shouldPlay = stormMode && !muted && !document.hidden;
        if (!shouldPlay) {
            if (rainGain && audioCtx) {
                rainGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.25);
            }
            if (!stormMode || muted || document.hidden) {
                stopRainSourceDelayed();
            }
            return;
        }

        const ctx = ensureContext();
        if (!ctx || ctx.state !== "running") return;

        if (!rainSource) {
            const buf = ensureRainBuffer(ctx);
            rainSource = ctx.createBufferSource();
            rainSource.buffer = buf;
            rainSource.loop = true;
            rainSource.connect(rainGain);
            rainSource.start();
        }

        const targetLevel = musicMode === "paused" ? 0.045 : 0.11;
        rainGain.gain.setTargetAtTime(targetLevel, ctx.currentTime, 0.55);
    }

    function stopRainSourceDelayed() {
        if (!rainSource) return;
        const src = rainSource;
        rainSource = null;
        setTimeout(() => {
            try {
                src.stop();
                src.disconnect();
            } catch {
            }
        }, 450);
    }

    function playThunderSwell() {
        if (muted) return;
        const ctx = ensureContext();
        if (!ctx || ctx.state !== "running") return;

        const buf = ensureRainBuffer(ctx);
        const src = ctx.createBufferSource();
        src.buffer = buf;

        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(140, ctx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(65, ctx.currentTime + 2.4);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, ctx.currentTime);
        env.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 0.28);
        env.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2.5);

        src.connect(filter);
        filter.connect(env);
        env.connect(masterGain);

        src.start();
        src.stop(ctx.currentTime + 2.6);
    }

    function unlockAudio() {
        const ctx = ensureContext();
        if (!ctx) return;

        const afterResume = () => {
            if (musicActive && !muted && !musicLoopId) {
                scheduleMusicLoop();
            }
            updateRainState();
        };

        if (ctx.state === "suspended") {
            ctx.resume().then(afterResume).catch(() => { });
        } else {
            afterResume();
        }
    }

    function playTone({
        freq,
        freqEnd = null,
        type = "sine",
        gainPeak = 0.1,
        attack = 0.012,
        duration = 0.18,
        delay = 0,
        bus = null
    }) {
        if (muted) return;
        const ctx = ensureContext();
        if (!ctx || ctx.state !== "running") return;

        const start = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const env = ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        if (freqEnd !== null) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
        }

        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(gainPeak, start + attack);
        env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        osc.connect(env);
        env.connect(bus || sfxBus);

        osc.start(start);
        osc.stop(start + duration + 0.03);
    }

    function playAmbientStep() {
        if (muted || !musicActive || document.hidden) return;
        const ctx = ensureContext();
        if (!ctx || ctx.state !== "running") return;

        const chords = stormMode ? STORM_CHORDS : (autumnMode ? AUTUMN_CHORDS : CALM_CHORDS);
        const melNotes = stormMode ? STORM_MELODY_NOTES : (autumnMode ? AUTUMN_MELODY_NOTES : CALM_MELODY_NOTES);
        const melPattern = stormMode ? STORM_MELODY_PATTERN : (autumnMode ? AUTUMN_MELODY_PATTERN : CALM_MELODY_PATTERN);

        const chordIdx = Math.floor(stepIndex / 4) % chords.length;
        const posInBar = stepIndex % 4;

        // Pad / acorde al inicio de cada compás de 4 tiempos
        if (posInBar === 0) {
            const chord = chords[chordIdx];
            chord.forEach((noteFreq, idx) => {
                playTone({
                    freq: noteFreq * 0.5,
                    type: stormMode ? "triangle" : (idx % 2 === 0 ? "sine" : "triangle"),
                    gainPeak: idx === 0 ? (stormMode ? 0.068 : 0.055) : (stormMode ? 0.038 : 0.032),
                    attack: stormMode ? 0.30 : (autumnMode ? 0.25 : 0.45),
                    duration: stormMode ? 2.55 : (autumnMode ? 2.4 : 3.1),
                    delay: idx * 0.035,
                    bus: musicBus
                });
            });

            if (stormMode) {
                // Pulso grave suave en modo tormenta
                playTone({
                    freq: chord[0] * 0.25,
                    type: "sine",
                    gainPeak: 0.075,
                    attack: 0.08,
                    duration: 1.4,
                    bus: musicBus
                });
            }
        }

        // Nota melódica suave
        const melIdx = melPattern[stepIndex % melPattern.length];
        if (melIdx >= 0 && musicMode !== "paused") {
            const note = melNotes[melIdx] * (winterMode ? 1.5 : 1);
            playTone({
                freq: note,
                type: "sine",
                gainPeak: stormMode ? 0.046 : (winterMode ? 0.036 : 0.042),
                attack: winterMode ? 0.035 : 0.02,
                duration: stormMode ? 0.85 : (winterMode ? 1.25 : (autumnMode ? 0.72 : 0.95)),
                delay: 0.02,
                bus: musicBus
            });
        }

        stepIndex = (stepIndex + 1) % (chords.length * 4);
    }

    function scheduleMusicLoop() {
        if (musicLoopId !== null) return;
        const intervalMs = stormMode ? 620 : (winterMode ? 880 : (autumnMode ? 660 : (musicMode === "home" ? 920 : 780)));
        playAmbientStep();
        musicLoopId = setInterval(playAmbientStep, intervalMs);
    }

    function clearMusicLoop() {
        if (musicLoopId !== null) {
            clearInterval(musicLoopId);
            musicLoopId = null;
        }
    }

    function updateMusicMix() {
        if (!audioCtx || !musicBus) return;
        const targetGain = musicMode === "paused" ? 0.10 : (musicMode === "home" ? 0.17 : (stormMode ? 0.27 : (autumnMode ? 0.25 : 0.23)));
        musicBus.gain.setTargetAtTime(targetGain, audioCtx.currentTime, 0.18);
        if (musicFilter) {
            const freq = stormMode ? 880 : (winterMode ? 1450 : (autumnMode ? 1320 : (musicMode === "home" ? 1020 : 1150)));
            musicFilter.frequency.setTargetAtTime(freq, audioCtx.currentTime, 0.35);
        }
    }

    const onFirstGesture = () => unlockAudio();
    const onVisibilityChange = () => {
        if (document.hidden) {
            clearMusicLoop();
            updateRainState();
        } else {
            if (musicActive && !muted) {
                unlockAudio();
                scheduleMusicLoop();
            }
            updateRainState();
        }
    };

    window.snakeAudio = {
        init(isMuted) {
            muted = !!isMuted;

            if (!unlockBound) {
                unlockBound = true;
                window.addEventListener("pointerdown", onFirstGesture, { passive: true });
                window.addEventListener("keydown", onFirstGesture, { passive: true });
                window.addEventListener("touchstart", onFirstGesture, { passive: true });
            }

            if (!visibilityBound) {
                visibilityBound = true;
                document.addEventListener("visibilitychange", onVisibilityChange);
            }
        },

        setMuted(isMuted) {
            muted = !!isMuted;
            if (masterGain && audioCtx) {
                masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, audioCtx.currentTime, 0.06);
            }

            if (muted) {
                clearMusicLoop();
                updateRainState();
            } else {
                unlockAudio();
                if (musicActive) scheduleMusicLoop();
                updateRainState();
            }
        },

        setMusicMode(mode) {
            musicMode = mode || "menu";
            if (musicMode === "home") {
                stormMode = false;
                winterMode = false;
                autumnMode = false;
                clearMusicLoop();
            }
            musicActive = true;
            updateMusicMix();
            if (!muted) {
                unlockAudio();
                scheduleMusicLoop();
            }
            updateRainState();
        },

        setStormMode(enabled) {
            const next = !!enabled;
            if (stormMode === next && !winterMode && !autumnMode) return;

            stormMode = next;
            if (stormMode) {
                winterMode = false;
                autumnMode = false;
            }
            stepIndex = 0;
            updateMusicMix();

            if (!muted && musicActive) {
                unlockAudio();
                clearMusicLoop();
                scheduleMusicLoop();
                if (stormMode) {
                    playThunderSwell();
                }
            }

            updateRainState();
        },

        setWinterMode(enabled) {
            const next = !!enabled;
            if (winterMode === next && !stormMode && !autumnMode) return;

            winterMode = next;
            if (winterMode) {
                stormMode = false;
                autumnMode = false;
            }
            stepIndex = 0;
            updateMusicMix();

            if (!muted && musicActive) {
                unlockAudio();
                clearMusicLoop();
                scheduleMusicLoop();
            }

            updateRainState();
        },

        setAutumnMode(enabled) {
            const next = !!enabled;
            if (autumnMode === next) return;

            autumnMode = next;
            if (autumnMode) {
                stormMode = false;
                winterMode = false;
            }
            stepIndex = 0;
            updateMusicMix();

            if (!muted && musicActive) {
                unlockAudio();
                clearMusicLoop();
                scheduleMusicLoop();
            }

            updateRainState();
        },

        playTurn() {
            unlockAudio();
            playTone({
                freq: 380,
                freqEnd: 460,
                type: "sine",
                gainPeak: 0.032,
                attack: 0.005,
                duration: 0.055
            });
        },

        playEat(points) {
            unlockAudio();
            const scale = stormMode
                ? [440.00, 493.88, 523.25, 587.33, 659.25]
                : [523.25, 587.33, 659.25, 783.99, 880.00];
            const base = scale[(points || 0) % scale.length];

            playTone({
                freq: base,
                type: "sine",
                gainPeak: 0.12,
                attack: 0.008,
                duration: 0.16
            });
            playTone({
                freq: base * 1.25,
                type: "triangle",
                gainPeak: 0.08,
                attack: 0.01,
                duration: 0.22,
                delay: 0.055
            });
        },

        playNewRecord() {
            unlockAudio();
            const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51];
            notes.forEach((f, idx) => {
                playTone({
                    freq: f,
                    type: "triangle",
                    gainPeak: 0.16,
                    attack: 0.008,
                    duration: 0.34,
                    delay: idx * 0.065
                });
                playTone({
                    freq: f * 2,
                    type: "sine",
                    gainPeak: 0.075,
                    attack: 0.008,
                    duration: 0.28,
                    delay: idx * 0.065
                });
            });
        },

        playPause(paused) {
            unlockAudio();
            if (paused) {
                playTone({ freq: 523.25, type: "sine", gainPeak: 0.075, duration: 0.12 });
                playTone({ freq: 392.00, type: "sine", gainPeak: 0.065, duration: 0.18, delay: 0.065 });
            } else {
                playTone({ freq: 392.00, type: "sine", gainPeak: 0.075, duration: 0.12 });
                playTone({ freq: 523.25, type: "sine", gainPeak: 0.075, duration: 0.18, delay: 0.065 });
            }
        },

        playGameOver() {
            unlockAudio();
            const notes = [392.00, 329.63, 261.63];
            notes.forEach((f, idx) => {
                playTone({
                    freq: f,
                    type: "triangle",
                    gainPeak: 0.095,
                    attack: 0.015,
                    duration: 0.28,
                    delay: idx * 0.11
                });
            });
        },

        playVictory() {
            unlockAudio();
            const notes = [523.25, 659.25, 783.99, 987.77, 1046.50];
            notes.forEach((f, idx) => {
                playTone({
                    freq: f,
                    type: "sine",
                    gainPeak: 0.10,
                    attack: 0.012,
                    duration: 0.38,
                    delay: idx * 0.08
                });
            });
        },

        dispose() {
            musicActive = false;
            stormMode = false;
            winterMode = false;
            autumnMode = false;
            clearMusicLoop();
            stopRainSourceDelayed();
            if (unlockBound) {
                window.removeEventListener("pointerdown", onFirstGesture);
                window.removeEventListener("keydown", onFirstGesture);
                window.removeEventListener("touchstart", onFirstGesture);
                unlockBound = false;
            }
            if (visibilityBound) {
                document.removeEventListener("visibilitychange", onVisibilityChange);
                visibilityBound = false;
            }
            if (audioCtx) {
                audioCtx.close().catch(() => { });
                audioCtx = null;
                masterGain = null;
                sfxBus = null;
                musicBus = null;
                musicFilter = null;
                delayNode = null;
                rainBuffer = null;
                rainGain = null;
            }
        }
    };
})();
