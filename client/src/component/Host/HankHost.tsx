import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Socket } from "socket.io-client";
import {
    BR_EVENTS,
    DUEL_EVENTS,
    GRID_EVENTS,
    JOKER_EVENTS,
    LIST_EVENTS,
    NINE_POINTS_EVENTS,
    PICKBAN_EVENTS,
    POINTS_EVENTS,
    TAUNT_ACTIONS,
} from "shared-types";
import VolumeOffRounded from "@mui/icons-material/VolumeOffRounded";
import { BodyPortal } from "../../fx/BodyPortal";
import { isGood, onOutcomes, type Outcome } from "../../fx/outcomes";
import { isMuted, play } from "../../fx/sound";
import { useGamePlayers } from "../GameUI/gamePlayers";
import { HankCharacter, type HankMood } from "./HankCharacter";
import { HANK_LINES, fillLine, type Situation } from "./hostLines";
import { useWander } from "./useWander";
import "./Hank.css";

interface Speech {
    id: number;
    text: string;
    mood: HankMood;
    priority: number;
}

/** Une réplique plus importante coupe la parole à une moins importante, jamais l'inverse. */
const PRIORITY: Record<Situation, number> = {
    nouvelle_question: 0,
    bonne_reponse: 1,
    mauvaise_reponse: 1,
    pas_de_reponse: 1,
    taunt: 1,
    tout_le_monde_juste: 2,
    personne_juste: 2,
    serie: 2,
    debut_partie: 3,
    elimination: 3,
    fin_partie: 4,
};

/** Probabilité de parler : les situations fréquentes ne déclenchent pas une réplique à chaque fois. */
const CHANCE: Partial<Record<Situation, number>> = {
    nouvelle_question: 0.35,
    bonne_reponse: 0.6,
    mauvaise_reponse: 0.6,
    pas_de_reponse: 0.5,
    taunt: 0.5,
};

const MOOD: Record<Situation, HankMood> = {
    debut_partie: "happy",
    nouvelle_question: "neutral",
    bonne_reponse: "happy",
    mauvaise_reponse: "shocked",
    pas_de_reponse: "neutral",
    tout_le_monde_juste: "happy",
    personne_juste: "shocked",
    serie: "happy",
    elimination: "shocked",
    taunt: "neutral",
    fin_partie: "happy",
};

const SERIES = new Set([3, 5, 7, 10, 15]);
/** Durée de la cérémonie du classement final avant que Hank félicite le vainqueur. */
const AFTER_CEREMONY_MS = 11500;
const TYPE_MS = 28;
const VOICE_KEY = "quizzy:hankVoice";

/** Voix anglaise (américaine de préférence) : lit le texte français avec l'accent. */
function pickVoice(): SpeechSynthesisVoice | null {
    if (typeof speechSynthesis === "undefined") return null;
    const voices = speechSynthesis.getVoices();
    const us = voices.filter((v) => v.lang?.toLowerCase().startsWith("en-us"));
    const male = /(male|guy|david|alex|fred|daniel|mark|tom|aaron|christopher|eric|roger|steffan)/i;
    return us.find((v) => male.test(v.name)) ?? us[0] ?? voices.find((v) => v.lang?.toLowerCase().startsWith("en")) ?? null;
}

function readVoicePref() {
    try {
        return localStorage.getItem(VOICE_KEY) !== "off";
    } catch {
        return true;
    }
}

/**
 * Hank, l'animateur automatique : monté par Room quand le salon joue SANS
 * présentateur humain (`enabled`). Il commente la partie à partir des
 * événements de jeu (lancement, questions, résultats via `onOutcomes`,
 * éliminations, séries, taunts, fin de partie), avec les répliques de
 * `repliques.txt`. Bulle de texte tapée à la machine + voix : synthèse
 * vocale anglaise si disponible (accent garanti), sinon marmonnement
 * synthétisé. Cliquer sur Hank coupe/rétablit sa voix (mémorisé) ; le
 * mute global coupe tout. Purement décoratif, comme GameFx.
 *
 * Il se promène sur l'écran (useWander) sans jamais recouvrir un bouton, le
 * chrono ni l'arène ; sa bulle s'ouvre du côté où il y a de la place.
 */
export function HankHost({
    socket,
    enabled,
}: {
    socket: Socket | null;
    enabled: boolean;
}) {
    const { displayName } = useGamePlayers();
    const [speech, setSpeech] = useState<Speech | null>(null);
    const [shown, setShown] = useState(0);
    const [voiceOn, setVoiceOn] = useState(readVoicePref);
    const [ttsTalking, setTtsTalking] = useState(false);

    const seq = useRef(0);
    const current = useRef<Speech | null>(null);
    const lastLine = useRef<Partial<Record<Situation, string>>>({});
    const streaks = useRef<Record<string, number>>({});
    const timers = useRef<number[]>([]);
    const endTimer = useRef<number | undefined>(undefined);
    const ctx = useRef({ displayName, voiceOn });
    ctx.current = { displayName, voiceOn };

    // Taille rendue : énorme sur grand écran, raisonnable sur téléphone.
    const width = typeof window !== "undefined" && window.innerWidth < 640 ? 128 : 230;
    const height = width * 1.25;
    const { spot, walking, facingLeft, blocking } = useWander(enabled, width, height);

    const stopVoice = () => {
        if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
        setTtsTalking(false);
    };

    useEffect(() => {
        if (!socket || !enabled) return;
        const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
        // Charge la liste des voix (asynchrone dans Chrome).
        if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();

        const finish = (id: number) => {
            if (current.current?.id !== id) return;
            current.current = null;
            setSpeech(null);
            setTtsTalking(false);
        };

        const say = (situation: Situation, vars: Record<string, string | number | undefined> = {}) => {
            const lines = HANK_LINES[situation];
            if (!lines.length) return;
            if (Math.random() > (CHANCE[situation] ?? 1)) return;
            const priority = PRIORITY[situation];
            if (current.current && current.current.priority > priority) return;

            // Jamais deux fois de suite la même réplique pour une situation.
            const pool = lines.length > 1 ? lines.filter((l) => l !== lastLine.current[situation]) : lines;
            const line = pool[Math.floor(Math.random() * pool.length)];
            lastLine.current[situation] = line;
            const text = fillLine(line, vars);

            stopVoice();
            window.clearTimeout(endTimer.current);
            const id = ++seq.current;
            const next: Speech = { id, text, mood: MOOD[situation], priority };
            current.current = next;
            setSpeech(next);
            setShown(0);

            const readMs = Math.max(2600, text.length * 70) + 1400;
            endTimer.current = window.setTimeout(() => finish(id), readMs);

            const voice = ctx.current.voiceOn && !isMuted() ? pickVoice() : null;
            if (voice) {
                const u = new SpeechSynthesisUtterance(text);
                u.voice = voice;
                u.lang = voice.lang;
                u.rate = 1.02;
                u.pitch = 0.75;
                u.onstart = () => setTtsTalking(true);
                u.onend = () => {
                    setTtsTalking(false);
                    // Laisse la bulle un instant après la fin de la phrase.
                    window.clearTimeout(endTimer.current);
                    endTimer.current = window.setTimeout(() => finish(id), 1200);
                };
                speechSynthesis.speak(u);
            }
        };

        const name = (n: string) => ctx.current.displayName(n);

        const onStart = () => {
            streaks.current = {};
            later(1500, () => say("debut_partie"));
        };
        const onQuestion = () => later(350, () => say("nouvelle_question"));

        const offOutcomes = onOutcomes(socket, (outcomes: Outcome[]) => {
            // Timer : réponses à la chaîne, Hank se tait pour ne pas couvrir le jeu.
            if (outcomes.some((o) => o.compact)) return;
            for (const o of outcomes) streaks.current[o.player] = isGood(o.verdict) ? (streaks.current[o.player] ?? 0) + 1 : 0;

            const eliminated = outcomes.find((o) => o.verdict === "eliminated");
            const onFire = outcomes.find((o) => isGood(o.verdict) && SERIES.has(streaks.current[o.player]));
            const good = outcomes.filter((o) => isGood(o.verdict));
            const wrong = outcomes.filter((o) => o.verdict === "wrong");
            const late = outcomes.filter((o) => o.verdict === "late");
            const random = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

            // Après le son de résultat du joueur (GameFx), pas par-dessus.
            later(800, () => {
                if (eliminated) return say("elimination", { joueur: name(eliminated.player) });
                if (onFire) return say("serie", { joueur: name(onFire.player), serie: streaks.current[onFire.player] });
                if (outcomes.length >= 2 && good.length === outcomes.length) return say("tout_le_monde_juste");
                if (outcomes.length >= 2 && good.length === 0) return say("personne_juste");
                if (outcomes.length === 1 && good.length === 1) {
                    return say("bonne_reponse", { joueur: name(good[0].player), points: good[0].points });
                }
                if (wrong.length) return say("mauvaise_reponse", { joueur: name(random(wrong).player) });
                if (late.length) return say("pas_de_reponse", { joueur: name(random(late).player) });
            });
        });

        const onTaunt = ({ name: n }: { name: string }) => later(1100, () => say("taunt", { joueur: name(n) }));

        // Fin de partie (tous les modes) et fin d'émission : après la cérémonie du podium.
        const onAny = (event: string, payload?: { ranking?: { name: string; rank?: number }[] }) => {
            if (!/:finished$/.test(event) || event === "emission:stepFinished") return;
            const winner = payload?.ranking?.[0]?.name;
            if (winner) later(AFTER_CEREMONY_MS, () => say("fin_partie", { gagnant: name(winner) }));
        };

        const bindings: [string, (...args: never[]) => void][] = [
            ["Starting game", onStart],
            [LIST_EVENTS.question, onQuestion],
            [POINTS_EVENTS.question, onQuestion],
            [BR_EVENTS.question, onQuestion],
            [GRID_EVENTS.question, onQuestion],
            [PICKBAN_EVENTS.question, onQuestion],
            [DUEL_EVENTS.question, onQuestion],
            [NINE_POINTS_EVENTS.question, onQuestion],
            [JOKER_EVENTS.question, onQuestion],
            [TAUNT_ACTIONS.received, onTaunt],
        ];
        bindings.forEach(([ev, fn]) => socket.on(ev, fn as (...args: unknown[]) => void));
        socket.onAny(onAny);

        return () => {
            bindings.forEach(([ev, fn]) => socket.off(ev, fn as (...args: unknown[]) => void));
            socket.offAny(onAny);
            offOutcomes();
            timers.current.forEach((t) => window.clearTimeout(t));
            timers.current = [];
            window.clearTimeout(endTimer.current);
            stopVoice();
        };
    }, [socket, enabled]);

    // Texte tapé à la machine ; sans synthèse vocale, un « blabla » grave par syllabe.
    useEffect(() => {
        if (!speech) return;
        if (shown >= speech.text.length) return;
        const t = window.setTimeout(() => {
            setShown((n) => n + 1);
            const speaking = typeof speechSynthesis !== "undefined" && speechSynthesis.speaking;
            if (!speaking && voiceOn && shown % 3 === 0 && /[a-zà-ÿ]/i.test(speech.text[shown] ?? "")) {
                play("mumble", { pitch: 0.85 + Math.random() * 0.35, volume: 0.5 });
            }
        }, TYPE_MS);
        return () => window.clearTimeout(t);
    }, [speech, shown, voiceOn]);

    if (!enabled || !spot) return null;

    const typing = Boolean(speech && shown < speech.text.length);
    const toggleVoice = () => {
        const next = !voiceOn;
        setVoiceOn(next);
        try {
            localStorage.setItem(VOICE_KEY, next ? "on" : "off");
        } catch {
            /* navigation privée : préférence non persistée */
        }
        if (!next) stopVoice();
    };

    // Bulle du côté le plus dégagé, à hauteur de bouche ; au-dessus ou en
    // dessous de lui si aucun côté n'a la place (téléphone).
    const vw = window.innerWidth;
    const roomRight = vw - (spot.x + width) - 12;
    const roomLeft = spot.x - 12;
    const sideRoom = Math.max(roomLeft, roomRight);
    const bubbleSide = sideRoom >= 170 ? (roomRight >= roomLeft ? "right" : "left") : spot.y > window.innerHeight / 2 ? "above" : "below";
    const mouth = height * 0.36;
    const bubbleStyle: CSSProperties =
        bubbleSide === "right"
            ? { left: width + 4, bottom: mouth, maxWidth: Math.min(360, roomRight) }
            : bubbleSide === "left"
                ? { right: width + 4, bottom: mouth, maxWidth: Math.min(360, roomLeft) }
                : { left: 8 - spot.x, width: vw - 16, ...(bubbleSide === "above" ? { bottom: height + 4 } : { top: height + 4 }) };

    return (
        <BodyPortal>
            <div
                className={`hankHost${speech ? " speaking" : ""}${walking ? " walking" : ""}${facingLeft ? " facingLeft" : ""}${blocking ? " blocking" : ""}`}
                style={{ transform: `translate(${spot.x}px, ${spot.y}px)`, width, height }}
            >
                <button
                    type="button"
                    className="hankButton"
                    onClick={toggleVoice}
                    title={voiceOn ? "Hank, l'animateur — cliquer pour couper sa voix" : "Hank, l'animateur — cliquer pour rétablir sa voix"}
                    aria-label={voiceOn ? "Couper la voix de Hank" : "Rétablir la voix de Hank"}
                    aria-pressed={!voiceOn}
                    data-sfx="off"
                >
                    <span className="hankFlip">
                        <HankCharacter size={width} talking={typing || ttsTalking} mood={speech?.mood ?? "neutral"} />
                    </span>
                    {!voiceOn && (
                        <span className="hankMuted" aria-hidden>
                            <VolumeOffRounded fontSize="inherit" />
                        </span>
                    )}
                </button>
                {speech && (
                    <div key={speech.id} className={`hankBubble ${bubbleSide}`} style={bubbleStyle} role="status" aria-live="polite">
                        <span className="hankBubbleName">Hank</span>
                        <span className="hankBubbleText">
                            {speech.text.slice(0, shown)}
                            <span className="hankBubbleRest" aria-hidden>{speech.text.slice(shown)}</span>
                        </span>
                    </div>
                )}
            </div>
        </BodyPortal>
    );
}
