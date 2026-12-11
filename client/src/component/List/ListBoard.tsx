import { useEffect, useRef, useState } from "react";
import { AnsweredCount } from "../GameUI/gamePlayers";
import { useHotkey } from "../../fx/hooks";
import { Socket } from "socket.io-client";
import {
    LIST_ACTIONS,
    LIST_EVENTS,
    SHOW_ACTIONS,
    type ListQuestionPayload,
    type ListQuestionResult,
    type ListRanking,
    type ListState,
    type ShowView,
} from "shared-types";
import FinalRanking from "../FinalRanking/FinalRanking";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import { formatGivenAnswer } from "./formatGivenAnswer";
import RefereeOverrideButton, { isRefereeEligible } from "../Referee/RefereeOverrideButton";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { HostBar } from "../GameUI/HostBar";
import { ResultReveal } from "../GameUI/ResultReveal";
import { AnswerReveal, hasAnswerReveal } from "../GameUI/AnswerReveal";
import "./ListBoard.css";

/**
 * Plateau du mode LIST (quizz classique) : contrairement à Grid/Pick & Ban,
 * la même question est envoyée à tout le monde en même temps, chacun répond
 * de son côté. Le composant n'a aucune vérité de jeu : tout vient du serveur.
 */
export default function ListBoard({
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
    const [state, setState] = useState<ListState | null>(null);
    const [active, setActive] = useState<ListQuestionPayload | null>(null);
    const [lastResult, setLastResult] = useState<ListQuestionResult | null>(null);
    const [ranking, setRanking] = useState<ListRanking[] | null>(null);
    const [error, setError] = useState("");
    const [countdown, setCountdown] = useState<number | null>(null);

    const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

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
        const onState = (next: ListState) => setState(next);
        const onQuestion = (payload: ListQuestionPayload) => {
            setActive(payload);
            setLastResult(null);
            startCountdown(payload.durationMs);
        };
        const onResult = (result: ListQuestionResult) => {
            setLastResult(result);
            setActive(null);
            stopCountdown();
        };
        const onFinished = ({ ranking: r }: { ranking: ListRanking[] }) => {
            setRanking(r);
            setActive(null);
            stopCountdown();
        };
        const onError = ({ message }: { message: string }) => {
            setError(message);
            setTimeout(() => setError(""), 4000);
        };

        socket.on(LIST_EVENTS.state, onState);
        socket.on(LIST_EVENTS.question, onQuestion);
        socket.on(LIST_EVENTS.result, onResult);
        socket.on(LIST_EVENTS.finished, onFinished);
        socket.on(LIST_EVENTS.error, onError);

        return () => {
            socket.off(LIST_EVENTS.state, onState);
            socket.off(LIST_EVENTS.question, onQuestion);
            socket.off(LIST_EVENTS.result, onResult);
            socket.off(LIST_EVENTS.finished, onFinished);
            socket.off(LIST_EVENTS.error, onError);
            if (countdownTimer.current) clearInterval(countdownTimer.current);
        };
    }, [socket]);

    const hostAdvance = () => {
        socket.emit(LIST_ACTIONS.hostAdvance);
    };
    const setShowView = (view: ShowView) => {
        socket.emit(SHOW_ACTIONS.setView, { view });
    };

    // Présentateur : Espace ou → pour enchaîner sans viser le bouton.
    useHotkey([" ", "ArrowRight"], (e) => {
        e.preventDefault();
        hostAdvance();
    }, { enabled: isPresentator && state?.phase === "reveal" });

    if (!state) {
        return (
            <div className="gBoard">
                <div className="gStage">
                    <GameWaiting username={username} title="La partie va commencer" hint="Prépare-toi, la première question arrive." />
                </div>
            </div>
        );
    }

    const hasAnswered = state.answeredNames.includes(username);
    const finished = state.phase === "finished";

    const nextLabel = isPresentator
        ? "Lance la question suivante quand tu es prêt"
        : withPresentator
            ? "Le présentateur prépare la suite"
            : "Question suivante";

    return (
        <div className="gBoard">
            <GameHud
                mode="List"
                title="Quizz"
                subtitle={finished ? "Partie terminée" : `Question ${state.index + 1} / ${state.total}`}
                progress={{ index: finished ? state.total : state.index, total: state.total }}
                countdown={countdown}
                countdownSound={!hasAnswered && !isPresentator}
            />

            {error && <div className="gError">{error}</div>}

            {isPresentator && (
                <HostBar onShowView={setShowView}>
                    {state.phase === "reveal" ? (
                        <>
                            <button type="button" className="primary fxPulse" onClick={() => hostAdvance()}>
                                Question suivante ▶ <kbd className="fxKbd">Espace</kbd>
                            </button>
                            {lastResult?.nextQuestionTitle && (
                                <span className="gHostNext">Suivante : « {lastResult.nextQuestionTitle} »</span>
                            )}
                        </>
                    ) : (
                        <span className="gHostNext">Les joueurs répondent…</span>
                    )}
                </HostBar>
            )}

            {/* Pas de scoreboard en direct pour ce mode (QCM à la volée) : les
                scores restent secrets jusqu'au récap affiché entre chaque
                étape (cf. Room.renderStepBanner), pour garder un peu de
                suspense pendant les questions. */}
            {!finished && !lastResult && (
                <div className="gStage">
                    {/* Après l'envoi, la carte reste affichée (réponse verrouillée) jusqu'au résultat. */}
                    {active?.question && (
                        <GameQuestionAnswer
                            question={active.question}
                            socket={socket}
                            room_id=""
                            username={username}
                            canAnswer={!hasAnswered}
                            answerEvent={LIST_ACTIONS.answer}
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
                        badge: a.correct && a.pointsEarned ? `+${a.pointsEarned} pts` : undefined,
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

            {ranking && <FinalRanking ranking={ranking} currentUsername={username} />}
        </div>
    );
}
