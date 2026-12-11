import { useEffect, useRef, useState } from "react";
import { AnsweredCount } from "../GameUI/gamePlayers";
import { useHotkey } from "../../fx/hooks";
import { Socket } from "socket.io-client";
import {
    POINTS_ACTIONS,
    POINTS_EVENTS,
    levelColor,
    pointsForLevel,
    type PointsQuestionPayload,
    type PointsQuestionResult,
    type PointsRanking,
    type PointsState,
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
import "./PointsBoard.css";

/**
 * Plateau du mode Points : même déroulé que LIST (une question à la fois,
 * tout le monde répond, score cumulé), mais les questions sont tirées au
 * hasard par tag manche après manche — pas de titre de question suivante à
 * annoncer au présentateur, elle n'est pas encore connue tant qu'on n'a pas
 * lancé la manche.
 */
export default function PointsBoard({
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
    const [state, setState] = useState<PointsState | null>(null);
    const [active, setActive] = useState<PointsQuestionPayload | null>(null);
    const [lastResult, setLastResult] = useState<PointsQuestionResult | null>(null);
    const [ranking, setRanking] = useState<PointsRanking[] | null>(null);
    const [error, setError] = useState("");
    const [countdown, setCountdown] = useState<number | null>(null);

    const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
    // Miroir de `state` lisible depuis le handler `onError` (closure figée sur
    // le rendu du montage) : une erreur reçue avant le tout premier `state`
    // (ex. aucune question ne correspond aux tags choisis) ne doit jamais
    // s'auto-effacer, sinon l'écran retombe sur "En attente…" sans explication.
    const stateRef = useRef<PointsState | null>(null);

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
        const onState = (next: PointsState) => { stateRef.current = next; setState(next); };
        const onQuestion = (payload: PointsQuestionPayload) => {
            setActive(payload);
            setLastResult(null);
            startCountdown(payload.durationMs);
        };
        const onResult = (result: PointsQuestionResult) => {
            setLastResult(result);
            setActive(null);
            stopCountdown();
        };
        const onFinished = ({ ranking: r }: { ranking: PointsRanking[] }) => {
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

        socket.on(POINTS_EVENTS.state, onState);
        socket.on(POINTS_EVENTS.question, onQuestion);
        socket.on(POINTS_EVENTS.result, onResult);
        socket.on(POINTS_EVENTS.finished, onFinished);
        socket.on(POINTS_EVENTS.error, onError);

        return () => {
            socket.off(POINTS_EVENTS.state, onState);
            socket.off(POINTS_EVENTS.question, onQuestion);
            socket.off(POINTS_EVENTS.result, onResult);
            socket.off(POINTS_EVENTS.finished, onFinished);
            socket.off(POINTS_EVENTS.error, onError);
            if (countdownTimer.current) clearInterval(countdownTimer.current);
        };
    }, [socket]);

    const hostAdvance = () => {
        socket.emit(POINTS_ACTIONS.hostAdvance);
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
                        <GameWaiting username={username} title="La partie va commencer" hint="Les questions sont tirées au sort, sois rapide !" />
                    </div>
                )}
            </div>
        );
    }

    const hasAnswered = state.answeredNames.includes(username);
    const finished = state.phase === "finished";
    const points = (n: number) => (n > 0 ? `+${n} pts` : n < 0 ? `${n} pts` : undefined);

    const nextLabel = isPresentator
        ? "Lance la question suivante quand tu es prêt"
        : withPresentator
            ? "Le présentateur prépare la suite"
            : "Question suivante";

    return (
        <div className="gBoard">
            <GameHud
                mode="Points"
                title="Points"
                subtitle={finished ? "Partie terminée" : `Question ${state.index + 1} / ${state.total}`}
                progress={{ index: finished ? state.total : state.index, total: state.total }}
                countdown={countdown}
                countdownSound={!hasAnswered && !isPresentator}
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
                            {active?.difficultyScoring && active.question && (
                                <span className="gChip" style={{ backgroundColor: levelColor(active.question.level) }}>
                                    Niveau {active.question.level ?? 1} · {pointsForLevel(active.question.level)} pt{pointsForLevel(active.question.level) > 1 ? "s" : ""}
                                </span>
                            )}
                            {/* Après l'envoi, la carte reste affichée (réponse verrouillée) jusqu'au résultat. */}
                            {active?.question && (
                                <GameQuestionAnswer
                                    question={active.question}
                                    socket={socket}
                                    room_id=""
                                    username={username}
                                    canAnswer={!hasAnswered}
                                    answerEvent={POINTS_ACTIONS.answer}
                                />
                            )}
                            {active && hasAnswered && (
                                <p className="gLockedNote" role="status">
                                    Réponse verrouillée · <AnsweredCount names={state.answeredNames} />
                                </p>
                            )}
                            {!active && (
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
                                badge: points(a.pointsEarned),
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
                    username={username}
                    entries={[...state.players].sort((a, b) => b.score - a.score).map((p) => ({ name: p.name, value: p.score }))}
                />
            </div>

            {ranking && <FinalRanking ranking={ranking} currentUsername={username} />}
        </div>
    );
}
