import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
    CONQUETE_ACTIONS,
    CONQUETE_EVENTS,
    CONQUETE_PALETTE,
    type ConqueteQuestion,
    type ConqueteResult,
    type ConqueteState,
} from "shared-types";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { LiveScoreboard } from "../GameUI/LiveScoreboard";
import { correctAnswerText } from "../GameUI/correctAnswer";
import { ResultReveal } from "../GameUI/ResultReveal";
import { useGamePlayers } from "../GameUI/gamePlayers";
import { formatGivenAnswer } from "../List/formatGivenAnswer";
import RefereeOverrideButton, { isRefereeEligible } from "../Referee/RefereeOverrideButton";
import { useHotkey } from "../../fx/hooks";
import { play } from "../../fx/sound";
import { ConqueteGrid } from "./ConqueteGrid";
import { isFree, ownerSwatch } from "./conqueteCells";
import "./Conquete.css";

const freeCount = (st: ConqueteState | null) => st?.cells.filter(isFree).length ?? -1;

/**
 * Plateau de Conquête : une grille de cases à indice. Le joueur (ou l'équipe)
 * dont c'est le tour choisit une case libre (clic, flèches + Entrée, ou deux
 * touchers sur écran tactile), puis répond seul ; les autres voient la
 * question en lecture seule.
 */
export default function ConqueteBoard({ socket, username, isReferee = false }: { socket: Socket; username: string; isReferee?: boolean }) {
    const { displayName } = useGamePlayers();
    const [state, setState] = useState<ConqueteState | null>(null);
    const [active, setActive] = useState<ConqueteQuestion | null>(null);
    const [result, setResult] = useState<ConqueteResult | null>(null);
    const [countdown, setCountdown] = useState<number | null>(null);
    const [focus, setFocus] = useState(0);
    // Écran tactile : case touchée une première fois, en attente de confirmation.
    const [selected, setSelected] = useState<number | null>(null);
    const [error, setError] = useState("");
    const timer = useRef<ReturnType<typeof setInterval> | null>(null);
    const stateRef = useRef<ConqueteState | null>(null);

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
        const onState = (next: ConqueteState) => {
            const prev = stateRef.current;
            stateRef.current = next;
            // Nouveau tour : chaque tour retire au moins une case libre (la case choisie).
            if (next.phase === "pick" && (prev?.phase !== "pick" || prev.turn !== next.turn || freeCount(prev) !== freeCount(next))) {
                runCountdown(next.remainingMs);
                setResult(null);
                setActive(null);
                setSelected(null);
                setFocus((f) => (isFree(next.cells[f]) ? f : Math.max(0, next.cells.findIndex(isFree))));
            }
            if (next.phase === "finished") {
                if (timer.current) clearInterval(timer.current);
                setCountdown(null);
            }
            setState(next);
        };
        const onQuestion = (q: ConqueteQuestion) => {
            setActive(q);
            setResult(null);
            setSelected(null);
            play("whoosh");
            runCountdown(q.durationMs);
        };
        const onResult = (r: ConqueteResult) => {
            if (timer.current) clearInterval(timer.current);
            setCountdown(null);
            setResult(r);
        };
        const onError = ({ message }: { message: string }) => setError(message);

        socket.on(CONQUETE_EVENTS.state, onState);
        socket.on(CONQUETE_EVENTS.question, onQuestion);
        socket.on(CONQUETE_EVENTS.result, onResult);
        socket.on(CONQUETE_EVENTS.error, onError);
        return () => {
            socket.off(CONQUETE_EVENTS.state, onState);
            socket.off(CONQUETE_EVENTS.question, onQuestion);
            socket.off(CONQUETE_EVENTS.result, onResult);
            socket.off(CONQUETE_EVENTS.error, onError);
            if (timer.current) clearInterval(timer.current);
        };
    }, [socket]);

    const myPick = state?.phase === "pick" && state.turn === username;
    const pick = (cell: number) => {
        if (!myPick || !isFree(state?.cells[cell])) return;
        play("select");
        setSelected(null);
        socket.emit(CONQUETE_ACTIONS.pick, { cell });
    };
    const onCell = (cell: number) => {
        // Sur écran tactile, l'indice tronqué ne se lit pas : un premier toucher l'affiche en entier.
        if (window.matchMedia("(hover: none)").matches && selected !== cell) {
            play("tap");
            setSelected(cell);
            return;
        }
        pick(cell);
    };

    const size = state?.size ?? 1;
    useHotkey(["arrowleft", "arrowright", "arrowup", "arrowdown"], (e) => {
        e.preventDefault();
        setFocus((f) => {
            const row = Math.floor(f / size);
            const col = f % size;
            if (e.key === "ArrowLeft") return row * size + Math.max(0, col - 1);
            if (e.key === "ArrowRight") return row * size + Math.min(size - 1, col + 1);
            if (e.key === "ArrowUp") return Math.max(0, row - 1) * size + col;
            return Math.min(size - 1, row + 1) * size + col;
        });
    }, { enabled: Boolean(myPick) });
    useHotkey("enter", (e) => {
        // Sur un bouton (case focalisée au Tab, « Choisir »), son clic natif agit : sinon il partait en plus du raccourci, vers une autre case.
        if ((e.target as HTMLElement | null)?.closest?.("button")) return;
        pick(focus);
    }, { enabled: Boolean(myPick) });

    if (!state) {
        return (
            <div className="gBoard">
                {error ? <div className="gError">{error}</div> : (
                    <div className="gStage"><GameWaiting username={username} title="On trace la grille…" hint="Bonne réponse : la case et ses voisines prennent ta couleur." /></div>
                )}
            </div>
        );
    }

    const answering = state.phase === "question" && active;
    const free = freeCount(state);
    const gray = state.cells.filter((c) => c.gray).length;
    const who = (name: string) => (name === username ? "Toi" : displayName(name));
    const turnLabel = state.phase === "pick" && state.turn
        ? (myPick ? "À toi de choisir une case !" : `À ${displayName(state.turn)} de choisir une case`)
        : answering
            ? `${active.player === username ? "Tu réponds" : `${displayName(active.player)} répond`}${state.cells[active.cell]?.hint ? ` · ${state.cells[active.cell].hint}` : ""}`
            : "";
    const selectedHint = selected !== null ? state.cells[selected]?.hint : null;

    return (
        <div className="gBoard cqBoard">
            <GameHud
                mode="Conquete"
                title="Conquête"
                subtitle={state.phase === "finished" ? "Partie terminée" : `${free} case${free > 1 ? "s" : ""} libre${free > 1 ? "s" : ""}`}
                countdown={countdown}
                countdownSound={Boolean(myPick || (answering && active.player === username))}
            />
            {error && <div className="gError">{error}</div>}
            <div className="gLayout withSide">
                <div className="gMainColumn">
                    {result ? (
                        <div className={`gTurn cqVerdict ${result.correct ? "ok" : "ko"}`} role="status">
                            <strong>
                                {who(result.player)} :{" "}
                                {result.correct ? `+${result.painted.length} case${result.painted.length > 1 ? "s" : ""}` : "raté, la case se grise"}
                            </strong>
                            <span>Réponse : {correctAnswerText(result.question)}</span>
                        </div>
                    ) : turnLabel && <div className={`gTurn${myPick || active?.player === username ? " mine" : ""}`}>{turnLabel}</div>}
                    {/* Part de la grille par couleur, grises comprises ; le reste est libre. */}
                    <div className="cqTerritory" aria-hidden>
                        {state.order.map((name) => state.counts[name] ? (
                            <span key={name} style={{ flexGrow: state.counts[name], ...ownerSwatch(state.colors, name) }} />
                        ) : null)}
                        {gray > 0 && <span className="gray" style={{ flexGrow: gray }} />}
                        {free > 0 && <span className="free" style={{ flexGrow: free }} />}
                    </div>
                    {answering ? (
                        <div className="gStage cqQuestion">
                            <GameQuestionAnswer
                                key={active.question.question_id}
                                question={active.question}
                                socket={socket}
                                room_id=""
                                username={username}
                                canAnswer={active.player === username}
                                answerEvent={CONQUETE_ACTIONS.answer}
                            />
                        </div>
                    ) : (
                        <div className="gStage">
                            {/* Au-dessus de la grille : dessous, l'arène des joueurs la cachait. */}
                            {myPick && (selectedHint ? (
                                <div className="cqPicked">
                                    <span>{selectedHint}</span>
                                    <button type="button" className="cqPickButton" onClick={() => pick(selected!)}>Choisir</button>
                                </div>
                            ) : (
                                <p className="cqHintLine">
                                    Choisis une case
                                    {/* Masqué sur écran tactile (fx.css). */}
                                    <span className="fxKbdHint" aria-hidden>ou <kbd className="fxKbd">←</kbd><kbd className="fxKbd">↑</kbd><kbd className="fxKbd">↓</kbd><kbd className="fxKbd">→</kbd> puis <kbd className="fxKbd">Entrée</kbd></span>
                                </p>
                            ))}
                            <ConqueteGrid
                                size={state.size}
                                cells={state.cells}
                                colors={state.colors}
                                current={state.current}
                                selectable={Boolean(myPick)}
                                focus={focus}
                                selected={selected}
                                onCell={onCell}
                                onFocusCell={setFocus}
                                splash={result?.correct ? result : null}
                                shake={result && !result.correct ? result.cell : null}
                            />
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
                    suffix=" cases"
                    entries={state.order
                        .map((name) => ({
                            name,
                            value: state.counts[name] ?? 0,
                            highlight: name === state.turn,
                            color: CONQUETE_PALETTE[state.colors[name] ?? 0]?.color,
                            correct: state.correct[name] ?? 0,
                        }))
                        .sort((a, b) => (b.value - a.value) || (b.correct - a.correct))}
                />
            </div>
        </div>
    );
}
