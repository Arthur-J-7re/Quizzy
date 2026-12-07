import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
    CINQ_ETAGES_ACTIONS,
    CINQ_ETAGES_EVENTS,
    cellIndex,
    type CinqEtagesQuestion,
    type CinqEtagesResult,
    type CinqEtagesState,
} from "shared-types";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { LiveScoreboard } from "../GameUI/LiveScoreboard";
import { correctAnswerText } from "../GameUI/correctAnswer";
import { ResultReveal } from "../GameUI/ResultReveal";
import { formatGivenAnswer } from "../List/formatGivenAnswer";
import RefereeOverrideButton, { isRefereeEligible } from "../Referee/RefereeOverrideButton";
import { useHotkey } from "../../fx/hooks";
import { play } from "../../fx/sound";
import { reducedMotion } from "../../fx/celebrate";
import { CinqEtagesLadders, type LadderClimber } from "./CinqEtagesLadders";
import { themeLabel } from "./cinqEtagesText";
import "./CinqEtages.css";

/** Durée de la montée de l'avatar avant l'affichage de la question. */
const CLIMB_MS = 900;

/**
 * Plateau de Cinq Étages : une échelle par thème. Le joueur dont c'est le tour
 * choisit un barreau (clic, ou ←/→ puis 1–5), son avatar y grimpe, puis la
 * question s'affiche ; lui seul répond, les autres la voient en lecture seule.
 */
export default function CinqEtagesBoard({ socket, username, isReferee = false }: { socket: Socket; username: string; isReferee?: boolean }) {
    const [state, setState] = useState<CinqEtagesState | null>(null);
    const [active, setActive] = useState<CinqEtagesQuestion | null>(null);
    const [showQuestion, setShowQuestion] = useState(false);
    const [result, setResult] = useState<CinqEtagesResult | null>(null);
    const [countdown, setCountdown] = useState<number | null>(null);
    const [focusTheme, setFocusTheme] = useState(0);
    const [error, setError] = useState("");
    const timer = useRef<ReturnType<typeof setInterval> | null>(null);
    const stateRef = useRef<CinqEtagesState | null>(null);
    const climbTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const runCountdown = (ms: number) => {
        if (timer.current) clearInterval(timer.current);
        const endsAt = Date.now() + ms;
        setCountdown(Math.ceil(ms / 1000));
        timer.current = setInterval(() => {
            const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
            setCountdown(left);
            if (left === 0 && timer.current) clearInterval(timer.current);
        }, 250);
    };

    useEffect(() => {
        const onState = (next: CinqEtagesState) => {
            const prev = stateRef.current;
            stateRef.current = next;
            // Chrono du choix : relancé à chaque nouveau tour (un barreau de plus a été joué).
            const playedCount = (st: CinqEtagesState | null) => st?.themes.reduce((n, t) => n + t.played.filter(Boolean).length, 0) ?? -1;
            if (next.phase === "pick" && (prev?.phase !== "pick" || prev.turn !== next.turn || playedCount(prev) !== playedCount(next))) {
                runCountdown(next.remainingMs);
                setResult(null);
                setActive(null);
                setShowQuestion(false);
            }
            if (next.phase === "finished" && timer.current) {
                clearInterval(timer.current);
                setCountdown(null);
            }
            setState(next);
        };
        const onQuestion = (q: CinqEtagesQuestion) => {
            setActive(q);
            setResult(null);
            setShowQuestion(false);
            play("whoosh");
            if (climbTimer.current) clearTimeout(climbTimer.current);
            // La question n'apparaît qu'une fois l'avatar en haut du barreau.
            climbTimer.current = setTimeout(() => {
                setShowQuestion(true);
                runCountdown(Math.max(0, q.durationMs - CLIMB_MS));
            }, reducedMotion() ? 0 : CLIMB_MS);
        };
        const onResult = (r: CinqEtagesResult) => {
            if (timer.current) clearInterval(timer.current);
            setCountdown(null);
            setResult(r);
            setShowQuestion(false);
        };
        const onError = ({ message }: { message: string }) => setError(message);

        socket.on(CINQ_ETAGES_EVENTS.state, onState);
        socket.on(CINQ_ETAGES_EVENTS.question, onQuestion);
        socket.on(CINQ_ETAGES_EVENTS.result, onResult);
        socket.on(CINQ_ETAGES_EVENTS.error, onError);
        return () => {
            socket.off(CINQ_ETAGES_EVENTS.state, onState);
            socket.off(CINQ_ETAGES_EVENTS.question, onQuestion);
            socket.off(CINQ_ETAGES_EVENTS.result, onResult);
            socket.off(CINQ_ETAGES_EVENTS.error, onError);
            if (timer.current) clearInterval(timer.current);
            if (climbTimer.current) clearTimeout(climbTimer.current);
        };
    }, [socket]);

    const myPick = state?.phase === "pick" && state.turn === username;
    const pick = (theme: number, rung: number) => {
        if (!myPick || state?.themes[theme]?.played[rung] !== false) return;
        play("select", { pitch: 1 + rung * 0.08 });
        socket.emit(CINQ_ETAGES_ACTIONS.pick, { cell: cellIndex(theme, rung) });
    };

    const themeCount = state?.themes.length ?? 0;
    useHotkey(["arrowleft", "arrowright"], (e) => {
        e.preventDefault();
        setFocusTheme((f) => (f + (e.key === "ArrowRight" ? 1 : themeCount - 1)) % Math.max(1, themeCount));
    }, { enabled: Boolean(myPick) });
    useHotkey(["1", "2", "3", "4", "5"], (e) => pick(Math.min(focusTheme, themeCount - 1), Number(e.key) - 1), { enabled: Boolean(myPick) });

    if (!state) {
        return (
            <div className="gBoard">
                {error ? <div className="gError">{error}</div> : (
                    <div className="gStage"><GameWaiting username={username} title="On monte les échelles…" hint="Choisis ta marche : de 1 à 5 points." /></div>
                )}
            </div>
        );
    }

    const answering = state.phase === "question" && active && showQuestion;
    const climber: LadderClimber | null = result
        ? { name: result.player, theme: result.theme, rung: result.rung, move: result.correct ? "jump" : "slide" }
        : active && state.phase === "question"
            ? { name: active.player, theme: active.theme, rung: active.rung, move: "climb" }
            : null;
    const turnLabel = state.phase === "pick"
        ? (myPick ? "À toi de choisir un barreau !" : `À ${state.turn} de choisir un barreau`)
        : active ? `${active.player === username ? "Tu réponds" : `${active.player} répond`} · ${themeLabel(state.themes[active.theme]?.title ?? "")}, ${active.value} pt${active.value > 1 ? "s" : ""}`
            : "";
    const free = state.themes.reduce((n, t) => n + t.played.filter((p) => !p).length, 0);

    return (
        <div className="gBoard ceBoard">
            <GameHud
                mode="CinqEtages"
                title="Cinq Étages"
                subtitle={state.phase === "finished" ? "Partie terminée" : `${free} barreau${free > 1 ? "x" : ""} libre${free > 1 ? "s" : ""}`}
                countdown={countdown}
                countdownSound={Boolean(myPick || (answering && active?.player === username))}
                right={state.settings.penalty ? <span className="gChip">Erreur = −valeur</span> : undefined}
            />
            {error && <div className="gError">{error}</div>}
            <div className="gLayout withSide">
                <div className="gMainColumn">
                    {/* Pendant la révélation, le bandeau du tour porte le verdict : les échelles ne bougent pas. */}
                    {result ? (
                        <div className={`gTurn ceVerdict ${result.correct ? "ok" : "ko"}`} role="status">
                            <strong>
                                {result.player === username ? "Toi" : result.player} :{" "}
                                {result.correct ? `+${result.points}` : result.points < 0 ? `${result.points}` : "raté"}
                            </strong>
                            <span>Réponse : {correctAnswerText(result.question)}</span>
                        </div>
                    ) : turnLabel && <div className={`gTurn${myPick || active?.player === username ? " mine" : ""}`}>{turnLabel}</div>}
                    {answering ? (
                        <div className="gStage ceQuestion">
                            <GameQuestionAnswer
                                key={active.question.question_id}
                                question={active.question}
                                socket={socket}
                                room_id=""
                                username={username}
                                canAnswer={active.player === username}
                                answerEvent={CINQ_ETAGES_ACTIONS.answer}
                            />
                        </div>
                    ) : (
                        <div className="gStage">
                            <CinqEtagesLadders
                                themes={state.themes}
                                current={state.current}
                                selectable={Boolean(myPick)}
                                focusTheme={focusTheme}
                                onPick={pick}
                                climber={climber}
                            />
                            {myPick && (
                                <p className="ceHint">
                                    Choisis un barreau
                                    {/* Masqué sur écran tactile (fx.css). */}
                                    <span className="fxKbdHint" aria-hidden>ou <kbd className="fxKbd">←</kbd><kbd className="fxKbd">→</kbd> puis <kbd className="fxKbd">1</kbd>–<kbd className="fxKbd">5</kbd></span>
                                </p>
                            )}
                        </div>
                    )}
                    {result && isReferee && (
                        <ResultReveal
                            question={result.question}
                            showQuestion={false}
                            username={username}
                            rows={[{
                                player: result.player,
                                given: formatGivenAnswer(result.question, result.given),
                                correct: result.correct,
                                action: (
                                    <RefereeOverrideButton
                                        socket={socket}
                                        isReferee={isReferee}
                                        eligible={isRefereeEligible(result.question.mode, result.given)}
                                        playerName={result.player}
                                        currentCorrect={result.correct}
                                    />
                                ),
                            }]}
                        />
                    )}
                </div>
                <LiveScoreboard
                    username={username}
                    entries={state.order
                        .map((name) => ({ name, value: state.scores[name] ?? 0, highlight: name === state.turn }))
                        .sort((a, b) => b.value - a.value)}
                />
            </div>
        </div>
    );
}
