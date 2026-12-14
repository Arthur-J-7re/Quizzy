import { useEffect, useRef, useState } from "react";
import { Socket } from "socket.io-client";
import { Button } from "@mui/material";
import {
    MASQUE_MOT_ACTIONS,
    MASQUE_MOT_EVENTS,
    MASQUE_MOT_SLOTS,
    type MasqueMotFinished,
    type MasqueMotMasking,
    type MasqueMotResult,
    type MasqueMotRevealed,
    type MasqueMotState,
} from "shared-types";
import { useHotkey } from "../../fx/hooks";
import { play } from "../../fx/sound";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { PlayerTag } from "../GameUI/gamePlayers";
import "./MasqueMot.css";

const SLOT_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];

/** Une case : le rectangle est au-dessus du mot, ou descendu dessus pour le cacher. */
function Slot({ word, covered, onToggle, index }: { word: string | null; covered: boolean; onToggle?: () => void; index: number }) {
    const empty = word === null;
    return (
        <button
            type="button"
            className={`mmSlot${covered ? " covered" : ""}${onToggle && !empty ? " clickable" : ""}`}
            onClick={empty ? undefined : onToggle}
            disabled={!onToggle || empty}
            data-sfx="off"
            aria-label={empty ? `Case ${index + 1} vide` : `${covered ? "Découvrir" : "Masquer"} : ${word}`}
        >
            <span className="mmCover" aria-hidden />
            <span className="mmWord">{empty ? " " : word}</span>
            {onToggle && !empty && <kbd className="fxKbd mmKey" aria-hidden>{SLOT_KEYS[index]}</kbd>}
        </button>
    );
}

/** Chez le devineur : rectangles qui bougent au hasard, sans lien avec les clics de l'émetteur. */
function DecoySlots() {
    const [covered, setCovered] = useState<boolean[]>(() => Array.from({ length: MASQUE_MOT_SLOTS }, () => true));
    useEffect(() => {
        const id = window.setInterval(() => {
            setCovered((prev) => prev.map((c) => (Math.random() < 0.25 ? !c : c)));
        }, 650);
        return () => window.clearInterval(id);
    }, []);
    return (
        <div className="mmSlots decoy" aria-hidden>
            {covered.map((c, i) => <Slot key={i} index={i} word={"•••"} covered={c} />)}
        </div>
    );
}

const QuestionMark = ({ ask }: { ask?: boolean }) => (ask ? <span className="mmMark">?</span> : null);

const padSlots = (slots: (string | null)[]) => Array.from({ length: MASQUE_MOT_SLOTS }, (_, i) => slots[i] ?? null);

export default function MasqueMotBoard({ socket, username }: { socket: Socket; username: string }) {
    const [state, setState] = useState<MasqueMotState | null>(null);
    const [masking, setMasking] = useState<MasqueMotMasking | null>(null);
    const [hidden, setHidden] = useState<Set<number>>(new Set());
    const [revealed, setRevealed] = useState<MasqueMotRevealed | null>(null);
    const [result, setResult] = useState<MasqueMotResult | null>(null);
    const [typed, setTyped] = useState("");
    const [sent, setSent] = useState(false);
    const [countdown, setCountdown] = useState<number | null>(null);
    const [error, setError] = useState("");
    const endsAt = useRef<number | null>(null);
    const hiddenRef = useRef(hidden);
    hiddenRef.current = hidden;
    const sentRound = useRef<string>("");

    useEffect(() => {
        const onState = (s: MasqueMotState) => {
            setState(s);
            endsAt.current = s.remainingMs !== undefined && !s.paused ? Date.now() + s.remainingMs : null;
            setCountdown(s.remainingMs !== undefined ? Math.ceil(s.remainingMs / 1000) : null);
            if (s.phase === "masking") { setRevealed(null); setResult(null); }
            if (s.phase !== "guessing") { setTyped(""); setSent(false); }
        };
        const onMasking = (m: MasqueMotMasking) => {
            play("whoosh");
            setMasking(m);
            setHidden(new Set());
        };
        const onRevealed = (r: MasqueMotRevealed) => setRevealed(r);
        const onResult = (r: MasqueMotResult) => { setResult(r); setMasking(null); };
        const onError = ({ message }: { message: string }) => setError(message);
        socket.on(MASQUE_MOT_EVENTS.state, onState);
        socket.on(MASQUE_MOT_EVENTS.masking, onMasking);
        socket.on(MASQUE_MOT_EVENTS.revealed, onRevealed);
        socket.on(MASQUE_MOT_EVENTS.result, onResult);
        socket.on(MASQUE_MOT_EVENTS.error, onError);
        // « Starting game » et le premier état partent ensemble : le plateau monte trop tard pour l'entendre.
        socket.emit(MASQUE_MOT_ACTIONS.sync);
        return () => {
            socket.off(MASQUE_MOT_EVENTS.state, onState);
            socket.off(MASQUE_MOT_EVENTS.masking, onMasking);
            socket.off(MASQUE_MOT_EVENTS.revealed, onRevealed);
            socket.off(MASQUE_MOT_EVENTS.result, onResult);
            socket.off(MASQUE_MOT_EVENTS.error, onError);
        };
    }, [socket]);

    const isEmitter = state?.emitter === username;
    const phase = state?.phase;
    const roundKey = `${state?.round}`;

    const sendReveal = () => {
        if (!masking || sentRound.current === roundKey) return;
        sentRound.current = roundKey;
        const visible = masking.words.map((_, i) => i).filter((i) => !hiddenRef.current.has(i));
        play("submit");
        socket.emit(MASQUE_MOT_ACTIONS.reveal, { visible });
    };

    // Compte à rebours ; à 0 s, le client de l'émetteur envoie lui-même la question telle qu'elle est.
    useEffect(() => {
        const id = window.setInterval(() => {
            if (endsAt.current === null) return;
            const left = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
            setCountdown(left);
            if (left === 0 && phase === "masking" && isEmitter) sendReveal();
        }, 250);
        return () => window.clearInterval(id);
    });

    const toggle = (i: number) => {
        if (!masking || i >= masking.words.length) return;
        play("tap", { volume: 0.6 });
        setHidden((prev) => {
            const next = new Set(prev);
            if (next.has(i)) next.delete(i); else next.add(i);
            return next;
        });
    };

    const canMask = phase === "masking" && isEmitter && Boolean(masking) && !state?.paused;
    const canAnswer = phase === "guessing" && !isEmitter && !sent && !state?.paused;
    useHotkey(SLOT_KEYS, (e) => toggle(SLOT_KEYS.indexOf(e.key)), { enabled: canMask });
    useHotkey("Enter", () => sendReveal(), { enabled: canMask });
    useHotkey("Enter", () => socket.emit(MASQUE_MOT_ACTIONS.next), { enabled: phase === "reveal" && !state?.paused });

    const submit = () => {
        if (!canAnswer) return;
        setSent(true);
        play("submit");
        socket.emit(MASQUE_MOT_ACTIONS.answer, { answer: typed });
    };

    if (error && !state) return <div className="gBoard"><p className="gError">{error}</p></div>;
    if (!state) return <div className="gBoard"><GameWaiting username={username} title="Le Masque-mot se prépare…" /></div>;

    const partner = isEmitter ? state.guesser : state.emitter;
    const hud = (
        <GameHud
            mode="MasqueMot"
            title="Masque-mot"
            subtitle={isEmitter ? "Tu fais deviner" : "Tu devines"}
            progress={{ index: state.round - (phase === "reveal" || phase === "finished" ? 0 : 1), total: state.total }}
            countdown={phase === "masking" || phase === "guessing" ? countdown : null}
            countdownSound={(phase === "masking" && isEmitter) || canAnswer}
            right={
                <>
                    {state.theme && <span className="gChip">Thème : {state.theme}</span>}
                    {state.paused && <span className="gChip mmPaused">En pause</span>}
                    <span className="gChip">{state.score} pts</span>
                </>
            }
        />
    );

    let stage;
    if (phase === "masking" && isEmitter && masking) {
        stage = (
            <div className="gStage mmStage">
                <p className="mmHint">Clique sur les mots à cacher (ou <kbd className="fxKbd">1</kbd>…<kbd className="fxKbd">0</kbd>). Chaque mot affiché coûte 10 points.</p>
                <div className="mmSlots">
                    {padSlots(masking.words).map((w, i) => (
                        <Slot key={i} index={i} word={w} covered={w === null || hidden.has(i)} onToggle={canMask ? () => toggle(i) : undefined} />
                    ))}
                    <QuestionMark ask={masking.ask} />
                </div>
                <p className="mmCount">{masking.words.length - hidden.size} mot{masking.words.length - hidden.size > 1 ? "s" : ""} affiché{masking.words.length - hidden.size > 1 ? "s" : ""} · {100 - 10 * (masking.words.length - hidden.size)} pts si {partner} trouve</p>
                <Button variant="contained" className="primary-button fxPulse" onClick={sendReveal} disabled={!canMask}>
                    Afficher la question <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Entrée</kbd></span>
                </Button>
            </div>
        );
    } else if (phase === "masking") {
        stage = (
            <div className="gStage mmStage">
                <DecoySlots />
                <GameWaiting username={state.emitter} title={`${state.emitter} prépare la question…`} compact />
            </div>
        );
    } else if (phase === "guessing" && revealed) {
        const slots = padSlots(revealed.slots);
        stage = isEmitter ? (
            <div className="gStage mmStage">
                <div className="mmSlots">{slots.map((w, i) => <Slot key={i} index={i} word={w} covered={w === null} />)}<QuestionMark ask={revealed.ask} /></div>
                <GameWaiting username={state.guesser} title={`${state.guesser} cherche…`} hint={<>La réponse : <strong>{revealed.answer}</strong></>} compact />
            </div>
        ) : (
            <div className="gStage mmStage">
                <div className="mmSlots">{slots.map((w, i) => <Slot key={i} index={i} word={w} covered={w === null} />)}<QuestionMark ask={revealed.ask} /></div>
                <form className="mmAnswer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
                    <input className="mmInput" autoFocus value={typed} disabled={!canAnswer} onChange={(e) => setTyped(e.target.value)} placeholder="Ta réponse" maxLength={200} aria-label="Ta réponse" />
                    <Button type="submit" variant="contained" className="primary-button" disabled={!canAnswer || !typed.trim()}>Valider</Button>
                </form>
                {sent && <p className="mmHint">Réponse envoyée…</p>}
            </div>
        );
    } else if (phase === "reveal" && result) {
        stage = (
            <div className={`gStage mmStage mmResult ${result.correct ? "good" : "bad"}`}>
                <h2>{result.correct ? "Trouvé !" : "Raté…"}</h2>
                <div className="mmSlots">
                    {padSlots(result.words).map((w, i) => (
                        <span key={i} className={`mmSlot static${w !== null && !result.visible.includes(i) ? " wasHidden" : ""}${w === null ? " covered" : ""}`}>
                            <span className="mmCover" aria-hidden /><span className="mmWord">{w ?? " "}</span>
                        </span>
                    ))}
                </div>
                <p className="mmBig">{result.correctAnswer}</p>
                <p className="mmHint">
                    <PlayerTag name={result.guesser} size={22} /> a répondu « {result.given || "rien"} » · {result.visible.length} mot{result.visible.length > 1 ? "s" : ""} affiché{result.visible.length > 1 ? "s" : ""} · +{result.points} pts
                </p>
                <Button variant="contained" className="primary-button" onClick={() => socket.emit(MASQUE_MOT_ACTIONS.next)} disabled={state.paused}>
                    {result.round >= result.total ? "Voir le résultat final" : "Manche suivante"} <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Entrée</kbd></span>
                </Button>
            </div>
        );
    } else {
        stage = <div className="gStage mmStage"><GameWaiting username={username} title="Un instant…" /></div>;
    }

    return (
        <div className="gBoard mmBoard">
            {hud}
            {state.paused && <p className="gTurn">{partner} s'est déconnecté : la partie reprendra à son retour (arrêt au bout de 30 s).</p>}
            {stage}
        </div>
    );
}

/** Écran de fin (monté par Room à la place du podium : un classement à deux n'a pas de sens ici). */
export function MasqueMotEnd({ data, onContinue }: { data: MasqueMotFinished | { message: string }; onContinue: () => void }) {
    useHotkey("Enter", onContinue);
    const aborted = "message" in data;
    return (
        <div className="gStage mmStage mmEnd">
            <h2>{aborted ? "Partie arrêtée" : "Partie terminée !"}</h2>
            {aborted ? <p className="mmHint">{data.message}</p> : (
                <>
                    <p className="mmBig">{data.score} pts</p>
                    <p className="mmHint">sur {data.rounds.length * 100} possibles</p>
                    <ol className="mmRecap">
                        {data.rounds.map((r) => (
                            <li key={r.round} className={r.correct ? "good" : "bad"}>
                                <span>{r.emitter} → {r.guesser}</span>
                                <span className="mmRecapAnswer">{r.correctAnswer}</span>
                                <span>{r.visible.length} mot{r.visible.length > 1 ? "s" : ""}</span>
                                <strong>+{r.points}</strong>
                            </li>
                        ))}
                    </ol>
                </>
            )}
            <Button variant="contained" className="primary-button" onClick={onContinue}>
                Revenir au salon <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Entrée</kbd></span>
            </Button>
        </div>
    );
}
