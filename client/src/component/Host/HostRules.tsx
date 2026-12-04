import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Socket } from "socket.io-client";
import { RULES_EVENTS, sanitizeHost, type HostId } from "shared-types";
import VolumeOffRounded from "@mui/icons-material/VolumeOffRounded";
import FastForwardRounded from "@mui/icons-material/FastForwardRounded";
import { BodyPortal } from "../../fx/BodyPortal";
import { useHotkey } from "../../fx/hooks";
import { isMuted, play } from "../../fx/sound";
import { HostCharacter } from "./HostCharacter";
import { HOSTS } from "./hosts";
import { hostSettings, loadHostSettings, MODE_LABEL, rulesScript } from "./hostLines";
import { pickVoice, readVoicePref, saveVoicePref, stopSpeaking } from "./hostVoice";
import "./Host.css";

const TYPE_MS = 26;
/** Pause entre deux bulles. */
const GAP_MS = 550;

/**
 * Un animateur explique les règles du mode AVANT la partie, puis s'en va :
 * il n'apparaît pas pendant le jeu.
 *
 * Déclenché par `rules:show { host }` (le chef du salon a cliqué
 * « Commencer » et tiré un animateur, cf. Room.requestStart), chez tout le
 * monde en même temps. Il dit une réplique de son intro, toutes les lignes de
 * règles du mode, puis une de son outro (cf. repliques.txt) : texte tapé à la
 * machine + voix étrangère (son accent), ou marmonnement synthétisé sans voix
 * disponible. À la fin, le client du chef lance la partie (`onLaunch`) ; le
 * chef peut aussi passer à tout moment (bouton, Espace). Tout se ferme dès
 * « Starting game » ou une erreur de lancement. Cliquer sur l'animateur
 * coupe/rétablit sa voix ; le mute global coupe tout.
 */
export function HostRules({
    socket,
    mode,
    isHost,
    onLaunch,
    onActiveChange,
}: {
    socket: Socket | null;
    mode: string | null;
    isHost: boolean;
    /** Lance la partie (startGame) : appelé par le client du chef uniquement. */
    onLaunch: () => void;
    onActiveChange?: (active: boolean) => void;
}) {
    const [script, setScript] = useState<{ id: number; host: HostId; lines: string[] } | null>(null);
    const [index, setIndex] = useState(0);
    const [shown, setShown] = useState(0);
    const [voiceOn, setVoiceOn] = useState(readVoicePref);
    const [ttsTalking, setTtsTalking] = useState(false);
    const seq = useRef(0);

    // Lus depuis les écouteurs sans s'y réabonner.
    const ctx = useRef({ mode, isHost, onLaunch, onActiveChange });
    ctx.current = { mode, isHost, onLaunch, onActiveChange };

    const close = () => {
        stopSpeaking();
        setTtsTalking(false);
        setScript(null);
        ctx.current.onActiveChange?.(false);
    };

    const launch = () => {
        close();
        if (ctx.current.isHost) ctx.current.onLaunch();
    };

    useEffect(() => {
        if (!socket) return;
        // Réglages admin (voix coupée, répliques) : relus à chaque entrée dans un salon.
        void loadHostSettings();
        // Charge la liste des voix (asynchrone dans Chrome).
        if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();
        const onShow = (payload?: { host?: unknown }) => {
            const host = sanitizeHost(payload?.host);
            const lines = rulesScript(ctx.current.mode, host);
            if (!lines.length) {
                if (ctx.current.isHost) ctx.current.onLaunch();
                return;
            }
            play("whoosh");
            setScript({ id: ++seq.current, host, lines });
            setIndex(0);
            ctx.current.onActiveChange?.(true);
        };
        socket.on(RULES_EVENTS.show, onShow);
        socket.on("Starting game", close);
        socket.on("emission:error", close);
        return () => {
            socket.off(RULES_EVENTS.show, onShow);
            socket.off("Starting game", close);
            socket.off("emission:error", close);
            stopSpeaking();
        };
    }, [socket]);

    // Une bulle par ligne : voix (ou durée de lecture), courte pause, ligne suivante.
    useEffect(() => {
        if (!script) return;
        const text = script.lines[index];
        if (text === undefined) return;
        setShown(0);
        let gapTimer: number | undefined;
        let fallbackTimer: number | undefined;
        let cancelled = false;
        let advanced = false;
        // Une seule avancée par bulle (fin de voix OU filet de sécurité).
        const next = () => {
            if (cancelled || advanced) return;
            advanced = true;
            window.clearTimeout(fallbackTimer);
            gapTimer = window.setTimeout(() => {
                if (cancelled) return;
                if (index + 1 < script.lines.length) setIndex(index + 1);
                // Dernière ligne : le chef lance la partie ; les autres attendent « Starting game ».
                else if (ctx.current.isHost) launch();
            }, GAP_MS);
        };

        const spec = HOSTS[script.host].voice;
        const voice = voiceOn && hostSettings(script.host).voice && !isMuted() ? pickVoice(spec) : null;
        if (voice) {
            const u = new SpeechSynthesisUtterance(text);
            u.voice = voice;
            u.lang = voice.lang;
            u.rate = spec.rate;
            u.pitch = spec.pitch;
            u.onstart = () => setTtsTalking(true);
            u.onend = () => {
                setTtsTalking(false);
                next();
            };
            stopSpeaking();
            speechSynthesis.speak(u);
            // Filet : certaines voix ne déclenchent jamais onend.
            fallbackTimer = window.setTimeout(() => {
                stopSpeaking();
                next();
            }, Math.max(4000, text.length * 110));
        } else {
            fallbackTimer = window.setTimeout(next, Math.max(2200, text.length * 62));
        }
        return () => {
            cancelled = true;
            window.clearTimeout(gapTimer);
            window.clearTimeout(fallbackTimer);
        };
        // launch ne lit que des refs.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [script, index]);

    // Texte tapé à la machine ; sans voix, un « blabla » grave par syllabe.
    useEffect(() => {
        if (!script) return;
        const text = script.lines[index] ?? "";
        if (shown >= text.length) return;
        const t = window.setTimeout(() => {
            setShown((n) => n + 1);
            const speaking = typeof speechSynthesis !== "undefined" && speechSynthesis.speaking;
            if (!speaking && voiceOn && hostSettings(script.host).voice && shown % 3 === 0 && /[a-zà-ÿ]/i.test(text[shown] ?? "")) {
                const base = HOSTS[script.host].mumblePitch;
                play("mumble", { pitch: base * (1 + Math.random() * 0.4), volume: 0.5 });
            }
        }, TYPE_MS);
        return () => window.clearTimeout(t);
    }, [script, index, shown, voiceOn]);

    // Le chef passe l'explication (Entrée est déjà géré par Room).
    useHotkey(" ", (e) => {
        e.preventDefault();
        launch();
    }, { enabled: Boolean(script) && isHost });

    if (!script) return null;

    const text = script.lines[index] ?? "";
    const typing = shown < text.length;
    const last = index === script.lines.length - 1;
    const host = HOSTS[script.host];
    // Les animateurs sont hauts (chapeau, chignon, antennes) : la hauteur suit l'écran.
    const height = typeof window === "undefined" ? 360 : window.innerWidth < 640 ? Math.min(260, window.innerHeight * 0.4) : Math.min(480, window.innerHeight * 0.68);
    const toggleVoice = () => {
        const nextOn = !voiceOn;
        setVoiceOn(nextOn);
        saveVoicePref(nextOn);
        if (!nextOn) {
            stopSpeaking();
            setTtsTalking(false);
        }
    };

    return (
        <BodyPortal>
            <div
                className={`hostRules${host.theme === "dark" ? " hostRulesDark" : ""}`}
                role="region"
                aria-label={`${host.name} explique les règles`}
                style={{ "--host-color": host.color } as CSSProperties}
            >
                <div className="hostRulesStage">
                    <button
                        type="button"
                        className="hostButton"
                        onClick={toggleVoice}
                        title={voiceOn ? `Couper la voix de ${host.name}` : `Rétablir la voix de ${host.name}`}
                        aria-pressed={!voiceOn}
                        data-sfx="off"
                    >
                        <HostCharacter host={host.id} height={height} talking={typing || ttsTalking} mood={last ? "happy" : "neutral"} />
                        {!voiceOn && (
                            <span className="hostMuted" aria-hidden>
                                <VolumeOffRounded fontSize="inherit" />
                            </span>
                        )}
                    </button>
                    <div className="hostRulesBubble" aria-live="polite">
                        <span className="hostBubbleName">
                            {host.name}, {host.title} · Les règles{mode && MODE_LABEL[mode] ? ` · ${MODE_LABEL[mode]}` : ""}
                        </span>
                        <p key={`${script.id}-${index}`} className="hostBubbleText">
                            {text.slice(0, shown)}
                            <span className="hostBubbleRest" aria-hidden>{text.slice(shown)}</span>
                        </p>
                        <div className="hostRulesFooter">
                            <span className="hostRulesDots" aria-label={`Bulle ${index + 1} sur ${script.lines.length}`}>
                                {script.lines.map((_, i) => (
                                    <i key={i} className={i < index ? "done" : i === index ? "now" : ""} style={{ "--i": i } as CSSProperties} />
                                ))}
                            </span>
                            {isHost ? (
                                <button type="button" className="hostRulesSkip" onClick={launch}>
                                    Passer et lancer <FastForwardRounded fontSize="small" />
                                    <kbd className="fxKbd">Espace</kbd>
                                </button>
                            ) : (
                                <span className="hostRulesWait">Le chef du salon peut passer les règles</span>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </BodyPortal>
    );
}
