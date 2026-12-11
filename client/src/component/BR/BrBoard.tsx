import { useEffect, useRef, useState } from "react";
import { AnsweredCount } from "../GameUI/gamePlayers";
import { useHotkey } from "../../fx/hooks";
import { Socket } from "socket.io-client";
import {
    BR_ACTIONS,
    BR_EVENTS,
    type BrQuestionPayload,
    type BrQuestionResult,
    type BrRanking,
    type BrState,
} from "shared-types";
import FinalRanking from "../FinalRanking/FinalRanking";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import { formatGivenAnswer } from "../List/formatGivenAnswer";
import RefereeOverrideButton, { isRefereeEligible } from "../Referee/RefereeOverrideButton";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { HostBar } from "../GameUI/HostBar";
import { LiveScoreboard } from "../GameUI/LiveScoreboard";
import { ResultReveal } from "../GameUI/ResultReveal";
import { AnswerReveal, hasAnswerReveal } from "../GameUI/AnswerReveal";
import "./BrBoard.css";

import FavoriteRounded from "@mui/icons-material/FavoriteRounded";
import HeartBrokenRounded from "@mui/icons-material/HeartBrokenRounded";
import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
/**
 * Plateau du mode Battle Royale : questions tirées au hasard par tag, une
 * par une (comme Points), mais chaque joueur a des vies plutôt qu'un score —
 * une mauvaise réponse en coûte une, à 0 il est éliminé et passe spectateur
 * pour le reste de la partie.
 */
export default function BrBoard({
    socket,
    username,
    isPresentator = false,
    withPresentator = false,
    isReferee = false,
}: {
    socket: Socket;
    username: string;
    isPresentator?: boolean;
    withPresentator?: boolean;
    isReferee?: boolean;
}) {
    const [state, setState] = useState<BrState | null>(null);
    const [active, setActive] = useState<BrQuestionPayload | null>(null);
    const [lastResult, setLastResult] = useState<BrQuestionResult | null>(null);
    const [ranking, setRanking] = useState<BrRanking[] | null>(null);
    const [error, setError] = useState("");
    const [countdown, setCountdown] = useState<number | null>(null);

    const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
    // Miroir de `state` lisible depuis le handler `onError` (closure figée sur
    // le rendu du montage) : une erreur reçue avant le tout premier `state`
    // (ex. aucune question ne correspond aux tags choisis) ne doit jamais
    // s'auto-effacer, sinon l'écran retombe sur "En attente…" sans explication.
    const stateRef = useRef<BrState | null>(null);

    const startCountdown = (durationMs: number) => {
        if (countdownTimer.current) clearInterval(countdownTimer.current);
        const endsAt = Date.now() + durationMs;
        setCountdown(Math.ceil(durationMs / 1000));
        countdownTimer.current = setInterval(() => {
            const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
            setCountdown(left);
            if (left === 0 && countdownTimer.current) {
                clearInterval(countdownTimer.current);
                countdownTimer.current = null;
            }
        }, 250);
    };

    /**
     * Arrête VRAIMENT le décompte : un simple setCountdown(null) laissait
     * tourner l'intervalle, qui réaffichait le chrono pendant la révélation
     * puis jouait le buzzer « temps écoulé » à zéro (alors que le joueur
     * avait répondu juste).
     */
    const stopCountdown = () => {
        if (countdownTimer.current) clearInterval(countdownTimer.current);
        countdownTimer.current = null;
        setCountdown(null);
    };

    useEffect(() => {
        const onState = (next: BrState) => { stateRef.current = next; setState(next); };
        const onQuestion = (payload: BrQuestionPayload) => {
            setActive(payload);
            setLastResult(null);
            startCountdown(payload.durationMs);
        };
        const onResult = (result: BrQuestionResult) => {
            setLastResult(result);
            setActive(null);
            stopCountdown();
        };
        const onFinished = ({ ranking: r }: { ranking: BrRanking[] }) => {
            setRanking(r);
            setActive(null);
            stopCountdown();
        };
        const onError = ({ message }: { message: string }) => {
            setError(message);
            if (stateRef.current) {
                setTimeout(() => setError(""), 4000);
            }
        };

        socket.on(BR_EVENTS.state, onState);
        socket.on(BR_EVENTS.question, onQuestion);
        socket.on(BR_EVENTS.result, onResult);
        socket.on(BR_EVENTS.finished, onFinished);
        socket.on(BR_EVENTS.error, onError);

        return () => {
            socket.off(BR_EVENTS.state, onState);
            socket.off(BR_EVENTS.question, onQuestion);
            socket.off(BR_EVENTS.result, onResult);
            socket.off(BR_EVENTS.finished, onFinished);
            socket.off(BR_EVENTS.error, onError);
            if (countdownTimer.current) clearInterval(countdownTimer.current);
        };
    }, [socket]);

    const hostAdvance = () => {
        socket.emit(BR_ACTIONS.hostAdvance);
    };

    // Présentateur : Espace ou → pour enchaîner sans viser le bouton.
    useHotkey([" ", "ArrowRight"], (e) => {
        e.preventDefault();
        hostAdvance();
    }, { enabled: isPresentator && state?.phase === "reveal" });

    if (!state) {
        return (
            <div className="gBoard">
                {error && <div className="gError">{error}</div>}
                {!error && (
                    <div className="gStage">
                        <GameWaiting username={username} title="Que le meilleur survive" hint="Une erreur coûte une vie. Le dernier debout gagne." />
                    </div>
                )}
            </div>
        );
    }

    const self = state.players.find((p) => p.name === username);
    const isEliminated = Boolean(self) && !self?.alive;
    const hasAnswered = state.answeredNames.includes(username);
    const finished = state.phase === "finished";
    const alive = state.players.filter((p) => p.alive).length;

    const hearts = (lives: number) => (
        <span className="brHearts" aria-label={`${lives} vie${lives > 1 ? "s" : ""}`}>
            {Array.from({ length: lives }, (_, i) => <FavoriteRounded key={i} fontSize="inherit" />)}
        </span>
    );

    const nextLabel = isPresentator
        ? "Lance la question suivante quand tu es prêt"
        : withPresentator
            ? "Le présentateur prépare la suite"
            : "Manche suivante";

    return (
        <div className="gBoard">
            <GameHud
                mode="BR"
                title="Battle Royale"
                subtitle={finished ? "Partie terminée" : `Manche ${state.index + 1}`}
                countdown={countdown}
                countdownSound={!hasAnswered && !isEliminated && !isPresentator}
                right={<span className="brAlive"><FavoriteRounded fontSize="inherit" /> {alive} en vie</span>}
            />

            {error && <div className="gError">{error}</div>}

            {isPresentator && (
                <HostBar>
                    {state.phase === "reveal" ? (
                        <button type="button" className="primary fxPulse" onClick={() => hostAdvance()}>
                            Question suivante ▶ <kbd className="fxKbd">Espace</kbd>
                        </button>
                    ) : (
                        <span className="gHostNext">Les joueurs répondent…</span>
                    )}
                </HostBar>
            )}

            <div className="gLayout withSide">
                <div className="gMainColumn">
                    {!finished && !lastResult && (
                        <div className="gStage">
                            {isEliminated && (
                                <GameWaiting
                                    username={username}
                                    tone="danger"
                                    title="Tu es éliminé·e"
                                    hint="Tu suis la fin de la partie en spectateur."
                                />
                            )}
                            {/* Après l'envoi, la carte reste affichée (réponse verrouillée) jusqu'au résultat. */}
                            {!isEliminated && active?.question && (
                                <GameQuestionAnswer
                                    question={active.question}
                                    socket={socket}
                                    room_id=""
                                    username={username}
                                    canAnswer={!hasAnswered}
                                    answerEvent={BR_ACTIONS.answer}
                                />
                            )}
                            {!isEliminated && active && hasAnswered && (
                                <p className="gLockedNote" role="status">
                                    Réponse verrouillée · <AnsweredCount names={state.answeredNames} />
                                </p>
                            )}
                            {!isEliminated && !active && (
                                <GameWaiting
                                    username={username}
                                    title={nextLabel}
                                />
                            )}
                        </div>
                    )}

                    {lastResult && hasAnswerReveal(lastResult.question) && (
                        <div className="gStage">
                            <AnswerReveal question={lastResult.question} answers={lastResult.answers} username={username} next={finished ? undefined : nextLabel} />
                        </div>
                    )}
                    {/* Sous la carte révélée, le détail par joueur ne sert plus qu'à l'arbitre (corrections). */}
                    {lastResult && (isReferee || !hasAnswerReveal(lastResult.question)) && (
                        <ResultReveal
                            question={lastResult.question}
                            showQuestion={!hasAnswerReveal(lastResult.question)}
                            next={finished ? undefined : nextLabel}
                            username={username}
                            rows={lastResult.answers.map((a) => ({
                                player: a.player,
                                given: formatGivenAnswer(lastResult.question, a.given),
                                correct: a.correct,
                                badge: lastResult.eliminated.includes(a.player) ? (
                                    <span className="brOut"><HeartBrokenRounded fontSize="inherit" /> Éliminé</span>
                                ) : !a.correct && a.livesLost ? `−${a.livesLost} vie${a.livesLost > 1 ? "s" : ""}` : undefined,
                                action: (
                                    <RefereeOverrideButton
                                        socket={socket}
                                        isReferee={isReferee}
                                        eligible={isRefereeEligible(lastResult.question.mode, a.given)}
                                        playerName={a.player}
                                        currentCorrect={a.correct}
                                    />
                                ),
                            }))}
                        />
                    )}
                </div>

                <LiveScoreboard
                    title="Survivants"
                    username={username}
                    entries={[...state.players]
                        .sort((a, b) => Number(b.alive) - Number(a.alive) || b.lives - a.lives)
                        .map((p) => ({ name: p.name, dim: !p.alive, value: p.alive ? hearts(p.lives) : <span className="brOutLabel">Éliminé</span> }))}
                />
            </div>

            {ranking && (
                <FinalRanking
                    ranking={ranking}
                    currentUsername={username}
                    renderScore={() => ""}
                    renderBadge={(r) => (r.rank === 1 ? <strong className="brWinner">Survivant <EmojiEventsRounded fontSize="inherit" style={{ color: "#eab308", verticalAlign: "-2px" }} /></strong> : null)}
                />
            )}
        </div>
    );
}
