import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Socket } from "socket.io-client";
import { Button } from "@mui/material";
import {
    JOKER_ACTIONS,
    JOKER_EVENTS,
    JOKER_KINDS,
    type JokerKind,
    type JokerPlayerResult,
    type JokerRanking,
    type JokerRevealPayload,
    type JokerState,
    type Question,
} from "shared-types";
import FinalRanking from "../FinalRanking/FinalRanking";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import BackHandOutlined from "@mui/icons-material/BackHandOutlined";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import { expectedAnswer } from "../NinePoints/expectedAnswer";
import "../NinePoints/NinePointsBoard.css";
import { useHotkey } from "../../fx/hooks";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { PlayerTag } from "../GameUI/gamePlayers";
import "./JokerBoard.css";

const ROUND_LABELS = { 1: "QCM", 2: "QCM rapidité", 3: "Buzzer" } as const;
const ROUND_SCALES = {
    1: "Bonne réponse +1",
    2: "1er +3 · 2e +2 · 3e +1 · erreur −1",
    3: "Bonne réponse +4 · erreur −1",
} as const;
const JOKER_NAMES: Record<JokerKind, string> = { block: "Block", steal: "Steal", x2: "×2" };
const JOKER_EFFECTS: Record<JokerKind, string> = {
    block: "Empêche un joueur de répondre (et annule son joker)",
    steal: "Vole les points d'un joueur sur cette question",
    x2: "Double vos points… et vos malus",
};

/** Nom du joker précédé de son icône (bouclier, main qui prend ; ×2 se suffit). */
function JokerLabel({ kind }: { kind: JokerKind }) {
    const icon =
        kind === "block" ? <ShieldOutlined fontSize="inherit" /> : kind === "steal" ? <BackHandOutlined fontSize="inherit" /> : null;
    return (
        <span className="jkLabel">
            {icon}
            {JOKER_NAMES[kind]}
        </span>
    );
}

/** Réponse attendue lisible : proposition du QCM / Carré (manches 1-2) ou réponse libre (manche 3). */
function revealAnswer(question: Question, round: number): string {
    if (round === 3) return expectedAnswer(question);
    const choices = "carre" in question ? question.carre : "choices" in question ? question.choices : undefined;
    const answer = "answer" in question ? question.answer : undefined;
    return choices?.[`ans${answer}` as keyof typeof choices] ?? "";
}

function resultLine(r: JokerPlayerResult): string {
    const parts = [`brut ${r.raw > 0 ? "+" : ""}${r.raw}`];
    if (r.afterX2 !== r.raw) parts.push(`×2 → ${r.afterX2}`);
    if (r.stoleFrom) parts.push(`vole ${r.stolen > 0 ? "+" : ""}${r.stolen} à ${r.stoleFrom}`);
    if (r.stolenBy) parts.push(`volé par ${r.stolenBy}`);
    if (r.cancelled) parts.push(`${JOKER_NAMES[r.cancelled]} annulé (rendu)`);
    return parts.join(" · ");
}

/**
 * Plateau du mode « Joker en folie » (cf. JokerGame côté serveur) : phase
 * joker (tag + choix du joker), puis question selon la manche, puis reveal
 * avec le détail des jokers. Toute la vérité de jeu vient du serveur.
 */
export default function JokerBoard({
    socket,
    username,
    buffered,
}: {
    socket: Socket;
    username: string;
    /** Dernier état reçu par Room.tsx avant le montage du plateau (relu une fois abonné). */
    buffered?: { current: { state: JokerState | null } };
}) {
    const [state, setState] = useState<JokerState | null>(buffered?.current.state ?? null);
    const [reveal, setReveal] = useState<JokerRevealPayload | null>(null);
    const [ranking, setRanking] = useState<JokerRanking[] | null>(null);
    const [error, setError] = useState("");
    const [pending, setPending] = useState<JokerKind | null>(null);
    const [countdown, setCountdown] = useState<number | null>(null);
    const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

    useEffect(() => {
        const startCountdown = (durationMs: number | undefined) => {
            if (countdownTimer.current) clearInterval(countdownTimer.current);
            countdownTimer.current = null;
            if (durationMs === undefined) {
                setCountdown(null);
                return;
            }
            const endsAt = Date.now() + durationMs;
            setCountdown(Math.ceil(durationMs / 1000));
            countdownTimer.current = setInterval(() => setCountdown(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))), 250);
        };
        const onState = (next: JokerState) => {
            setState(next);
            if (next.phase !== "joker") setPending(null);
            if (next.phase === "joker") setReveal(null);
            startCountdown(next.phase === "reveal" || next.phase === "finished" ? undefined : next.remainingMs);
        };
        const onReveal = (payload: JokerRevealPayload) => setReveal(payload);
        const onFinished = ({ ranking: r }: { ranking: JokerRanking[] }) => setRanking(r);
        const onError = ({ message }: { message: string }) => {
            setError(message);
            setTimeout(() => setError(""), 4000);
        };
        socket.on(JOKER_EVENTS.state, onState);
        socket.on(JOKER_EVENTS.reveal, onReveal);
        socket.on(JOKER_EVENTS.finished, onFinished);
        socket.on(JOKER_EVENTS.error, onError);
        const late = buffered?.current;
        if (late?.state) setState((cur) => cur ?? late.state);
        return () => {
            socket.off(JOKER_EVENTS.state, onState);
            socket.off(JOKER_EVENTS.reveal, onReveal);
            socket.off(JOKER_EVENTS.finished, onFinished);
            socket.off(JOKER_EVENTS.error, onError);
            if (countdownTimer.current) clearInterval(countdownTimer.current);
        };
    }, [socket, buffered]);

    // Buzzer au clavier (manche 3) : Espace ou B. Déclaré avant le retour
    // anticipé, donc recalculé ici à partir de l'état éventuellement absent.
    const meForKeys = state?.players.find((p) => p.name === username);
    const canBuzzByKey = Boolean(
        state && meForKeys && state.round === 3 && state.phase === "question" && !meForKeys.blocked && !state.lockedOut.includes(username)
    );
    useHotkey([" ", "b"], (e) => {
        e.preventDefault();
        socket.emit(JOKER_ACTIONS.buzz);
    }, { enabled: canBuzzByKey });

    if (!state) {
        return (
            <div className="gBoard">
                <div className="gStage">
                    <GameWaiting username={username} title="Joker en folie" hint="Bloque, vole, double : joue tes jokers au bon moment." />
                </div>
            </div>
        );
    }

    const me = state.players.find((p) => p.name === username);
    const others = state.players.filter((p) => p.name !== username);
    const blockedBy = state.plays.filter((p) => p.joker === "block" && p.target === username).map((p) => p.player);
    const canPlayJoker = (k: JokerKind) =>
        Boolean(me && state.phase === "joker" && !state.myPlay && me.hand[k] > 0 && !(k === "steal" && state.stealTaken));
    const playJoker = (joker: JokerKind, target?: string) => {
        socket.emit(JOKER_ACTIONS.useJoker, { joker, target });
        setPending(null);
    };
    const canBuzz = Boolean(me && state.round === 3 && state.phase === "question" && !me.blocked && !state.lockedOut.includes(username));

    const renderJokerPhase = () => (
        <div className="gStage npPlayZone">
            <p className="npInfo">Thème de la question</p>
            <h2 className="jkTag">{state.tag}</h2>
            {me &&
                (state.myPlay ? (
                    <p className="npInfo">
                        Joker joué : <JokerLabel kind={state.myPlay.joker} />
                        {state.myPlay.target ? ` sur ${state.myPlay.target}` : ""}
                    </p>
                ) : pending ? (
                    <div className="jkTargets">
                        <p className="npInfo"><JokerLabel kind={pending} /> : choisissez une cible</p>
                        {others.map((p) => (
                            <Button key={p.name} variant="outlined" onClick={() => playJoker(pending, p.name)}>{p.name}</Button>
                        ))}
                        <Button onClick={() => setPending(null)}>Annuler</Button>
                    </div>
                ) : (
                    <div className="jkJokers">
                        {JOKER_KINDS.map((k) => (
                            <Button
                                key={k}
                                variant="contained"
                                disabled={!canPlayJoker(k)}
                                onClick={() => (k === "x2" ? playJoker(k) : setPending(k))}
                            >
                                <span className="jkJokerButton">
                                    <span><JokerLabel kind={k} /> ({me.hand[k]})</span>
                                    <span className="jkEffect">{JOKER_EFFECTS[k]}</span>
                                </span>
                            </Button>
                        ))}
                        {state.stealTaken && <p className="npInfo">Un steal a déjà été pris sur cette question.</p>}
                    </div>
                ))}
        </div>
    );

    const renderQuestion = () => {
        const question = state.question;
        if (!question) return null;
        if (me?.blocked) {
            return (
                <div className="gStage npPlayZone">
                    <h2 className="npQuestion">{question.title}</h2>
                    <p className="npInfo">Vous êtes bloqué par {blockedBy.join(", ")} sur cette question.</p>
                </div>
            );
        }
        if (state.round !== 3) {
            return (
                <div className="gStage npPlayZone">
                    {me && !me.answered ? (
                        <GameQuestionAnswer key={state.index} question={question} socket={socket} room_id="" username={username} canAnswer={true} answerEvent={JOKER_ACTIONS.answer} />
                    ) : (
                        <>
                            <h2 className="npQuestion">{question.title}</h2>
                            <p className="npInfo">{me ? "Réponse envoyée, en attente des autres…" : ""}</p>
                        </>
                    )}
                </div>
            );
        }
        const hasHand = state.phase === "answering" && state.buzzer === username;
        return (
            <div className="gStage npPlayZone">
                {!hasHand && <h2 className="npQuestion">{question.title}</h2>}
                {hasHand ? (
                    <GameQuestionAnswer key={`${state.index}-${username}`} question={question} socket={socket} room_id="" username={username} canAnswer={true} answerEvent={JOKER_ACTIONS.answer} />
                ) : state.phase === "answering" ? (
                    <p className="npInfo">{state.buzzer} a la main… (5 s)</p>
                ) : me ? (
                    <button type="button" className="npBuzzer" disabled={!canBuzz} onClick={() => socket.emit(JOKER_ACTIONS.buzz)} data-sfx="off">BUZZ<kbd className="fxKbd npBuzzKey">Espace</kbd></button>
                ) : null}
                {state.lockedOut.includes(username) && <p className="npInfo">Vous ne pouvez plus buzzer sur cette question.</p>}
            </div>
        );
    };

    return (
        <div className="gBoard">
            <GameHud
                mode="Joker"
                title="Joker en folie"
                subtitle={state.phase === "finished" ? "Partie terminée" : `Manche ${state.round}/3 · ${ROUND_LABELS[state.round]} · Question ${state.index + 1} / ${state.total}`}
                progress={{ index: state.phase === "finished" ? state.total : state.index, total: state.total }}
                countdown={countdown}
            />
            {state.phase !== "finished" && <div className="jkScale">{ROUND_SCALES[state.round]}</div>}

            {error && <div className="gError">{error}</div>}

            <ul className="npScores">
                {state.players.map((p) => (
                    <li key={p.name} className={["npScore", p.blocked ? "lockedOut" : "", state.buzzer === p.name ? "hasHand" : ""].join(" ")}>
                        <PlayerTag name={p.name} size={34} you={p.name === username} className="npName" />
                        <span className="npPoints">{p.score} pts</span>
                        <span className="jkHand">
                            {JOKER_KINDS.map((k) => (
                                <span key={k} className={p.hand[k] > 0 ? "" : "empty"}><JokerLabel kind={k} /> {p.hand[k]}</span>
                            ))}
                        </span>
                        {p.blocked && <span className="npBadge">bloqué</span>}
                    </li>
                ))}
            </ul>

            {state.phase === "joker" && renderJokerPhase()}
            {(state.phase === "question" || state.phase === "answering") && renderQuestion()}

            {reveal && state.phase === "reveal" && (
                <div className="gReveal npReveal">
                    <header className="gRevealHead">
                        <span className="gRevealKicker">Résultats de la question</span>
                        <h3>{reveal.question.title}</h3>
                        <span className="gRevealAnswer">{revealAnswer(reveal.question, state.round)}</span>
                    </header>
                    <ul className="gRevealList fxStagger">
                        {[...reveal.results].sort((a, b) => b.total - a.total).map((r, i) => (
                            <li
                                key={r.name}
                                className={`gRevealRow ${r.total > 0 ? "ok" : r.total < 0 ? "ko" : "none"}${r.name === username ? " me" : ""}`}
                                style={{ "--i": i } as CSSProperties}
                            >
                                <PlayerTag name={r.name} size={30} you={r.name === username} />
                                <span className="gRevealGiven jkDetail">{resultLine(r)}</span>
                                <span className="gRevealBadge">{r.total > 0 ? "+" : ""}{r.total} pt{Math.abs(r.total) > 1 ? "s" : ""}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {ranking && <FinalRanking ranking={ranking} currentUsername={username} />}
        </div>
    );
}
