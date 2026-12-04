/**
 * Effets sonores synthétisés en Web Audio : aucun fichier à héberger ni à
 * précharger. Chaque son est une petite partition (oscillateurs + enveloppes)
 * jouée à la volée. Le son est coupé/rétabli par l'utilisateur (préférence
 * mémorisée par navigateur, cf. useMuted / SoundToggle).
 */

export type SoundName =
    | "tap"
    | "select"
    | "submit"
    | "correct"
    | "wrong"
    | "tick"
    | "tickUrgent"
    | "timeUp"
    | "whoosh"
    | "join"
    | "go"
    | "streak"
    | "eliminated"
    | "fanfare"
    | "victory"
    | "pop"
    | "notify"
    | "errorSoft"
    // Raté d'un AUTRE joueur : comique et discret (cf. PlayersArena, joués à volume réduit).
    | "boing"
    | "honk"
    | "wahwah"
    // Taunt d'un joueur (comptine moqueuse « na-na-nère »).
    | "taunt"
    | "tauntKazoo"
    | "tauntSlide"
    | "tauntQuack"
    | "tauntHorn"
    | "tauntRaspberry"
    | "tauntCuckoo"
    | "tauntCowbell"
    // Marmonnement des animateurs quand la synthèse vocale est indisponible.
    | "mumble"
    // Mise en scène du classement final.
    | "drumroll"
    | "crash"
    | "heartbeat"
    | "riser"
    | "impact"
    // Kid Carcasse punit les mauvaises réponses : coup de feu (tir.mp3, cf. SAMPLE_URLS), vitre brisée.
    | "gunshot"
    | "glass";

const STORAGE_KEY = "quizzy:muted";
const MASTER_VOLUME = 0.22;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = readMuted();
const listeners = new Set<() => void>();

function readMuted(): boolean {
    try {
        return localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
        return false;
    }
}

function getCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        ctx = new Ctor();
        master = ctx.createGain();
        master.gain.value = MASTER_VOLUME;
        master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

/**
 * Les navigateurs bloquent l'audio tant que la page n'a pas reçu de geste
 * utilisateur : on crée/réveille le contexte au premier clic ou touche, pour
 * que les sons déclenchés ensuite par le serveur (résultats, questions)
 * puissent jouer sans clic préalable.
 */
export function installAudioUnlock() {
    if (typeof window === "undefined") return;
    const unlock = () => {
        getCtx();
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
}

export function isMuted() {
    return muted;
}

export function setMuted(value: boolean) {
    muted = value;
    try {
        localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
    } catch {
        /* navigation privée : préférence non persistée */
    }
    listeners.forEach((l) => l());
}

export function toggleMuted() {
    setMuted(!muted);
    if (!muted) play("pop");
}

export function subscribeMuted(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

interface ToneOpts {
    freq: number;
    /** Fréquence d'arrivée (glissando), optionnelle. */
    to?: number;
    start?: number;
    duration: number;
    type?: OscillatorType;
    gain?: number;
    attack?: number;
}

function tone(c: AudioContext, out: AudioNode, { freq, to, start = 0, duration, type = "sine", gain = 1, attack = 0.005 }: ToneOpts) {
    const t0 = c.currentTime + start;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + duration);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(env).connect(out);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
}

/** Note avec vibrato (LFO sur la fréquence) : la base des sons « cartoon ». */
function wobble(
    c: AudioContext,
    out: AudioNode,
    { freq, to, start = 0, duration, rate = 7, depth = 12, type = "triangle", gain = 1 }:
    { freq: number; to?: number; start?: number; duration: number; rate?: number; depth?: number; type?: OscillatorType; gain?: number }
) {
    const t0 = c.currentTime + start;
    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const env = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + duration);
    lfo.frequency.value = rate;
    lfoGain.gain.value = depth;
    lfo.connect(lfoGain).connect(osc.frequency);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
    env.gain.setValueAtTime(gain, t0 + duration * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(env).connect(out);
    osc.start(t0);
    lfo.start(t0);
    osc.stop(t0 + duration + 0.02);
    lfo.stop(t0 + duration + 0.02);
}

/** Coup de caisse claire (roulements de tambour). */
function snare(c: AudioContext, out: AudioNode, start: number, gain: number) {
    noise(c, out, { start, duration: 0.07, from: 2500, to: 1800, gain, attack: 0.05 });
}

function noise(
    c: AudioContext,
    out: AudioNode,
    { start = 0, duration, from, to, gain = 0.6, attack = 0.3 }: { start?: number; duration: number; from: number; to: number; gain?: number; attack?: number }
) {
    const t0 = c.currentTime + start;
    const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * duration), c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(to, t0 + duration);
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + duration * attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter).connect(env).connect(out);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
}

const NOTE = {
    C4: 261.63, E4: 329.63, G4: 392.0, A4: 440.0,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77,
    C6: 1046.5, E6: 1318.5, G6: 1568.0,
};

const SOUNDS: Record<SoundName, (c: AudioContext, out: AudioNode, opts: { pitch: number; duration: number }) => void> = {
    tap: (c, o) => tone(c, o, { freq: 520, to: 600, duration: 0.05, type: "sine", gain: 0.35 }),
    pop: (c, o) => tone(c, o, { freq: 400, to: 900, duration: 0.09, type: "sine", gain: 0.6 }),
    select: (c, o, { pitch }) => tone(c, o, { freq: 660 * pitch, to: 880 * pitch, duration: 0.08, type: "triangle", gain: 0.6 }),
    submit: (c, o) => {
        tone(c, o, { freq: NOTE.C5, duration: 0.09, type: "triangle", gain: 0.6 });
        tone(c, o, { freq: NOTE.G5, start: 0.07, duration: 0.14, type: "triangle", gain: 0.6 });
    },
    correct: (c, o, { pitch }) => {
        [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) =>
            tone(c, o, { freq: f * pitch, start: i * 0.06, duration: 0.22, type: "triangle", gain: 0.7 })
        );
        tone(c, o, { freq: NOTE.C6 * 2 * pitch, start: 0.24, duration: 0.3, type: "sine", gain: 0.25 });
    },
    wrong: (c, o) => {
        tone(c, o, { freq: 220, to: 150, duration: 0.18, type: "square", gain: 0.25 });
        tone(c, o, { freq: 185, to: 110, start: 0.14, duration: 0.3, type: "square", gain: 0.25 });
    },
    tick: (c, o) => tone(c, o, { freq: 1200, duration: 0.03, type: "square", gain: 0.12 }),
    tickUrgent: (c, o) => {
        tone(c, o, { freq: 1600, duration: 0.05, type: "square", gain: 0.2 });
        tone(c, o, { freq: 800, start: 0.02, duration: 0.06, type: "sine", gain: 0.3 });
    },
    timeUp: (c, o) => {
        tone(c, o, { freq: 330, duration: 0.35, type: "sawtooth", gain: 0.18 });
        tone(c, o, { freq: 311, duration: 0.35, type: "sawtooth", gain: 0.18 });
    },
    whoosh: (c, o) => noise(c, o, { duration: 0.35, from: 300, to: 3000, gain: 0.35 }),
    join: (c, o) => {
        tone(c, o, { freq: NOTE.G5, duration: 0.08, type: "sine", gain: 0.5 });
        tone(c, o, { freq: NOTE.C6, start: 0.07, duration: 0.14, type: "sine", gain: 0.5 });
    },
    go: (c, o) => {
        [NOTE.C5, NOTE.C5, NOTE.C5].forEach((f, i) => tone(c, o, { freq: f, start: i * 0.16, duration: 0.1, type: "square", gain: 0.2 }));
        tone(c, o, { freq: NOTE.C6, start: 0.48, duration: 0.4, type: "square", gain: 0.25 });
        noise(c, o, { start: 0.45, duration: 0.4, from: 800, to: 5000, gain: 0.2 });
    },
    streak: (c, o, { pitch }) => {
        [NOTE.E5, NOTE.G5, NOTE.B5, NOTE.E6].forEach((f, i) =>
            tone(c, o, { freq: f * pitch, start: i * 0.045, duration: 0.16, type: "square", gain: 0.18 })
        );
    },
    eliminated: (c, o) => {
        tone(c, o, { freq: 392, to: 98, duration: 0.9, type: "sawtooth", gain: 0.2 });
        noise(c, o, { duration: 0.6, from: 2000, to: 200, gain: 0.25 });
    },
    fanfare: (c, o) => {
        const seq: [number, number, number][] = [
            [NOTE.C5, 0, 0.12], [NOTE.E5, 0.12, 0.12], [NOTE.G5, 0.24, 0.12],
            [NOTE.C6, 0.36, 0.5],
        ];
        seq.forEach(([f, s, d]) => {
            tone(c, o, { freq: f, start: s, duration: d, type: "sawtooth", gain: 0.15 });
            tone(c, o, { freq: f / 2, start: s, duration: d, type: "triangle", gain: 0.3 });
        });
        [NOTE.E6, NOTE.G6].forEach((f) => tone(c, o, { freq: f, start: 0.36, duration: 0.6, type: "sine", gain: 0.12 }));
    },
    // Notifications d'interface (toasts) : plus discrètes que les sons de jeu.
    notify: (c, o) => {
        tone(c, o, { freq: NOTE.E5, duration: 0.09, type: "sine", gain: 0.45 });
        tone(c, o, { freq: NOTE.A5, start: 0.08, duration: 0.18, type: "sine", gain: 0.45 });
    },
    errorSoft: (c, o) => {
        tone(c, o, { freq: NOTE.E4, duration: 0.12, type: "triangle", gain: 0.5 });
        tone(c, o, { freq: NOTE.C4, start: 0.1, duration: 0.2, type: "triangle", gain: 0.5 });
    },
    victory: (c, o) => {
        const seq: [number, number, number][] = [
            [NOTE.G4, 0, 0.1], [NOTE.C5, 0.1, 0.1], [NOTE.E5, 0.2, 0.1], [NOTE.G5, 0.3, 0.25],
            [NOTE.E5, 0.55, 0.1], [NOTE.G5, 0.65, 0.7],
        ];
        seq.forEach(([f, s, d]) => {
            tone(c, o, { freq: f, start: s, duration: d, type: "square", gain: 0.14 });
            tone(c, o, { freq: f * 2, start: s, duration: d, type: "sine", gain: 0.12 });
        });
        [NOTE.C4, NOTE.E4, NOTE.G4].forEach((f) => tone(c, o, { freq: f, start: 0.65, duration: 0.9, type: "triangle", gain: 0.25 }));
        noise(c, o, { start: 0.6, duration: 0.8, from: 6000, to: 1500, gain: 0.12 });
    },

    // --- Ratés des autres joueurs (comiques, courts) ---
    boing: (c, o, { pitch }) => wobble(c, o, { freq: 140 * pitch, to: 420 * pitch, duration: 0.32, rate: 18, depth: 40, type: "sine", gain: 0.7 }),
    honk: (c, o, { pitch }) => {
        wobble(c, o, { freq: 330 * pitch, duration: 0.11, rate: 30, depth: 8, type: "square", gain: 0.25 });
        wobble(c, o, { freq: 247 * pitch, start: 0.13, duration: 0.2, rate: 30, depth: 8, type: "square", gain: 0.25 });
    },
    wahwah: (c, o, { pitch }) => {
        [311, 294, 277].forEach((f, i) => wobble(c, o, { freq: f * pitch, start: i * 0.2, duration: 0.18, rate: 5, depth: 3, type: "triangle", gain: 0.6 }));
        wobble(c, o, { freq: 262 * pitch, to: 247 * pitch, start: 0.6, duration: 0.6, rate: 6, depth: 10, type: "triangle", gain: 0.6 });
    },

    // --- Taunts : un bruitage par phrase (cf. TAUNT_SOUNDS) ---
    tauntKazoo: (c, o, { pitch }) => {
        const seq: [number, number, number][] = [[NOTE.G4, 0, 0.11], [NOTE.G4, 0.13, 0.11], [NOTE.C5, 0.26, 0.11], [NOTE.E5, 0.39, 0.42]];
        seq.forEach(([f, s, d]) => wobble(c, o, { freq: f * pitch, start: s, duration: d, rate: 7, depth: 9, type: "sawtooth", gain: 0.16 }));
    },
    tauntSlide: (c, o, { pitch }) => {
        tone(c, o, { freq: 380 * pitch, to: 1700 * pitch, duration: 0.38, type: "sine", gain: 0.5, attack: 0.04 });
        tone(c, o, { freq: 1700 * pitch, to: 520 * pitch, start: 0.4, duration: 0.34, type: "sine", gain: 0.45 });
    },
    tauntQuack: (c, o, { pitch }) => {
        [0, 0.2].forEach((s) => {
            tone(c, o, { freq: 560 * pitch, to: 330 * pitch, start: s, duration: 0.13, type: "sawtooth", gain: 0.22 });
            tone(c, o, { freq: 1120 * pitch, to: 700 * pitch, start: s, duration: 0.1, type: "square", gain: 0.06 });
        });
    },
    tauntHorn: (c, o, { pitch }) => {
        [0, 0.24, 0.48].forEach((s, i) => {
            const d = i === 2 ? 0.55 : 0.18;
            [466, 587, 698].forEach((f) => tone(c, o, { freq: f * pitch, start: s, duration: d, type: "sawtooth", gain: 0.07, attack: 0.01 }));
        });
    },
    tauntRaspberry: (c, o, { pitch }) => {
        wobble(c, o, { freq: 95 * pitch, to: 75 * pitch, duration: 0.65, rate: 34, depth: 28, type: "sawtooth", gain: 0.35 });
        noise(c, o, { duration: 0.6, from: 900, to: 300, gain: 0.25, attack: 0.1 });
    },
    tauntCuckoo: (c, o, { pitch }) => {
        [0, 0.5].forEach((s) => {
            tone(c, o, { freq: NOTE.E5 * pitch, start: s, duration: 0.16, type: "sine", gain: 0.55 });
            tone(c, o, { freq: NOTE.C5 * pitch, start: s + 0.2, duration: 0.26, type: "sine", gain: 0.55 });
        });
    },
    tauntCowbell: (c, o, { pitch }) => {
        [0, 0.18, 0.36, 0.45].forEach((s) => {
            tone(c, o, { freq: 545 * pitch, start: s, duration: 0.16, type: "square", gain: 0.12, attack: 0.002 });
            tone(c, o, { freq: 815 * pitch, start: s, duration: 0.12, type: "square", gain: 0.1, attack: 0.002 });
        });
    },
    taunt: (c, o, { pitch }) => {
        const seq: [number, number, number][] = [
            [NOTE.G5, 0, 0.16], [NOTE.E5, 0.18, 0.12], [NOTE.A5, 0.32, 0.12], [NOTE.G5, 0.46, 0.12], [NOTE.E5, 0.6, 0.24],
        ];
        seq.forEach(([f, s, d]) => wobble(c, o, { freq: f * pitch, start: s, duration: d, rate: 9, depth: 6, type: "square", gain: 0.18 }));
    },

    // Syllabe grave et nasillarde (façon « blabla » de jeu vidéo), hauteur variée par `pitch`.
    mumble: (c, o, { pitch }) => {
        tone(c, o, { freq: 150 * pitch, to: 120 * pitch, duration: 0.07, type: "sawtooth", gain: 0.22 });
        tone(c, o, { freq: 300 * pitch, duration: 0.05, type: "triangle", gain: 0.25 });
    },

    // --- Classement final ---
    /** Roulement qui accélère et enfle pendant `duration` secondes. */
    drumroll: (c, o, { duration }) => {
        let t = 0;
        while (t < duration) {
            const p = t / duration;
            snare(c, o, t, 0.15 + p * 0.45);
            t += 0.085 - p * 0.05;
        }
    },
    crash: (c, o) => {
        noise(c, o, { duration: 1.8, from: 9000, to: 3500, gain: 0.5, attack: 0.01 });
        tone(c, o, { freq: 70, to: 40, duration: 0.4, type: "sine", gain: 0.9 });
    },
    heartbeat: (c, o) => {
        tone(c, o, { freq: 70, to: 45, duration: 0.14, type: "sine", gain: 1 });
        tone(c, o, { freq: 65, to: 42, start: 0.2, duration: 0.16, type: "sine", gain: 0.8 });
    },
    riser: (c, o, { duration }) => {
        tone(c, o, { freq: 180, to: 1400, duration, type: "sawtooth", gain: 0.08, attack: duration * 0.8 });
        noise(c, o, { duration, from: 400, to: 7000, gain: 0.25, attack: 0.9 });
    },
    impact: (c, o) => {
        tone(c, o, { freq: 110, to: 38, duration: 0.6, type: "sine", gain: 1 });
        noise(c, o, { duration: 0.5, from: 3000, to: 400, gain: 0.4, attack: 0.02 });
        [NOTE.C4, NOTE.G4, NOTE.C5].forEach((f) => tone(c, o, { freq: f, duration: 0.7, type: "sawtooth", gain: 0.09 }));
    },
    gunshot: (c, o) => {
        noise(c, o, { duration: 0.28, from: 5000, to: 250, gain: 0.95, attack: 0.01 });
        tone(c, o, { freq: 160, to: 38, duration: 0.22, type: "sine", gain: 1 });
    },
    glass: (c, o) => {
        noise(c, o, { duration: 0.35, from: 9000, to: 5000, gain: 0.3, attack: 0.01 });
        // Éclats : petites notes aiguës, au hasard.
        for (let i = 0; i < 7; i++) {
            tone(c, o, { freq: 2200 + Math.random() * 3800, start: 0.03 + Math.random() * 0.35, duration: 0.09 + Math.random() * 0.12, type: "sine", gain: 0.18 });
        }
    },
};

/**
 * Bruitages enregistrés (fichiers de client/public), qui remplacent le son
 * synthétisé du même nom une fois décodés. Tant que le fichier n'est pas
 * prêt (ou s'il manque), le son synthétisé joue à sa place.
 */
const SAMPLE_URLS: Partial<Record<SoundName, string>> = {
    gunshot: "/tir.mp3",
};
// Au-delà, le son est coupé en fondu : en rafale, les traînes se superposaient.
const SAMPLE_MAX_S = 1.6;
const samples: Partial<Record<SoundName, { buffer: AudioBuffer; offset: number }>> = {};
const loading = new Set<SoundName>();

/** Charge et décode à l'avance un bruitage enregistré (sans effet pour un son synthétisé). */
export function preloadSound(name: SoundName) {
    const url = SAMPLE_URLS[name];
    const c = getCtx();
    if (!url || !c || samples[name] || loading.has(name)) return;
    loading.add(name);
    fetch(url)
        .then((r) => r.arrayBuffer())
        .then((data) => c.decodeAudioData(data))
        .then((buffer) => {
            // Saute le blanc du début : le son doit tomber pile sur l'impact.
            const ch = buffer.getChannelData(0);
            let first = 0;
            while (first < ch.length && Math.abs(ch[first]) < 0.02) first++;
            samples[name] = { buffer, offset: first < ch.length ? first / buffer.sampleRate : 0 };
        })
        .catch(() => {
            /* fichier absent ou illisible : le son synthétisé reste */
        })
        .finally(() => loading.delete(name));
}

function playSample(c: AudioContext, out: AudioNode, sample: { buffer: AudioBuffer; offset: number }, pitch: number) {
    const t0 = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = sample.buffer;
    src.playbackRate.value = pitch;
    const env = c.createGain();
    const length = Math.min(SAMPLE_MAX_S, (sample.buffer.duration - sample.offset) / pitch);
    env.gain.setValueAtTime(1, t0);
    env.gain.setValueAtTime(1, t0 + length * 0.7);
    env.gain.linearRampToValueAtTime(0.0001, t0 + length);
    src.connect(env).connect(out);
    src.start(t0, sample.offset);
    src.stop(t0 + length + 0.02);
}

/**
 * Bruitage de chaque phrase de taunt (index = `kind`, modulo la liste) :
 * tous les joueurs entendent le même pour la même phrase.
 */
export const TAUNT_SOUNDS: SoundName[] = [
    "taunt",
    "tauntKazoo",
    "tauntSlide",
    "tauntQuack",
    "tauntHorn",
    "tauntRaspberry",
    "tauntCuckoo",
    "tauntCowbell",
];

let lastPlayed: Partial<Record<SoundName, number>> = {};

/**
 * Joue un son. `pitch` (1 = normal) permet de monter d'un cran à chaque
 * bonne réponse consécutive (série). Anti-rafale : un même son n'est pas
 * rejoué à moins de 40 ms d'intervalle (plusieurs écouteurs du même
 * événement, double clic…).
 */
export function play(
    name: SoundName,
    { pitch = 1, volume = 1, duration = 2 }: { pitch?: number; volume?: number; duration?: number } = {}
) {
    if (muted) return;
    const now = performance.now();
    if ((lastPlayed[name] ?? 0) > now - 40) return;
    lastPlayed = { ...lastPlayed, [name]: now };
    const c = getCtx();
    if (!c || !master) return;
    try {
        // `volume` < 1 : sons d'ambiance (ratés des autres joueurs), en retrait
        // derrière ceux qui concernent le joueur lui-même.
        let out: AudioNode = master;
        if (volume !== 1) {
            const g = c.createGain();
            g.gain.value = volume;
            g.connect(master);
            out = g;
            window.setTimeout(() => g.disconnect(), (duration + 3) * 1000);
        }
        const sample = samples[name];
        if (sample) playSample(c, out, sample, pitch);
        else {
            preloadSound(name);
            SOUNDS[name](c, out, { pitch, duration });
        }
    } catch {
        /* un son raté ne doit jamais casser le jeu */
    }
}
