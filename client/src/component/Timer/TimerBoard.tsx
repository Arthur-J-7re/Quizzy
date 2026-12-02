import { useEffect, useRef, useState } from "react";
import { Socket } from "socket.io-client";
import {
    TIMER_ACTIONS,
    TIMER_EVENTS,
    type TimerAnswerResult,
    type TimerHostQuestionPayload,
    type TimerHostVerdict,
    type TimerQuestionPayload,
    type TimerRanking,
    type TimerState,
    type TimerTurnResult,
    type TimerTurnStartPayload,
} from "shared-types";
import FinalRanking from "../FinalRanking/FinalRanking";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import TimerHostView from "./TimerHostView";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { PlayerTag } from "../GameUI/gamePlayers";
import "./TimerBoard.css";

/**
 * Plateau du mode Timer : chacun son tour, un décompte personnel tourne
 * pendant le passage du joueur actif. Le composant n'a aucune vérité de jeu :
 * seul le joueur actif reçoit la question, les autres attendent leur tour.
 *
 * `isPresentator`/`withPresentator` : quizz "avec présentateur" — le
 * présentateur (non-joueur) reçoit la question complète et juge lui-même
 * chaque réponse (cf. TimerHostView), au lieu d'une validation automatique.
 */
export default function TimerBoard({
    socket,
    username,
    isPresentator = false,
    withPresentator = false,
}: {
    socket: Socket;
    username: string;
    isPresentator?: boolean;
    withPresentator?: boolean;
}) {
    const [state, setState] = useState<TimerState | null>(null);
    const [turnInfo, setTurnInfo] = useState<TimerTurnStartPayload | null>(null);
    const [activeQuestion, setActiveQuestion] = useState<TimerQuestionPayload | null>(null);
    const [hostQuestion, setHostQuestion] = useState<TimerHostQuestionPayload | null>(null);
    const [lastResult, setLastResult] = useState<TimerAnswerResult | null>(null);
    const [turnResult, setTurnResult] = useState<TimerTurnResult | null>(null);
    const [ranking, setRanking] = useState<TimerRanking[] | null>(null);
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
        const onState = (next: TimerState) => setState(next);
        const onTurnStart = (payload: TimerTurnStartPayload) => {
            setTurnInfo(payload);
            setTurnResult(null);
            setLastResult(null);
            setActiveQuestion(null);
            setHostQuestion(null);
            startCountdown(payload.durationMs);
        };
        const onQuestion = (payload: TimerQuestionPayload) => {
            setActiveQuestion(payload);
            // Sans ça, le résultat (✓/✗) de la question précédente du même
            // tour restait affiché sous la nouvelle question.
            setLastResult(null);
        };
        const onHostQuestion = (payload: TimerHostQuestionPayload) => {
            setHostQuestion(payload);
        };
        const onResult = (result: TimerAnswerResult) => {
            setLastResult(result);
            setHostQuestion(null);
        };
        const onTurnEnd = (result: TimerTurnResult) => {
            setTurnResult(result);
            setActiveQuestion(null);
            setHostQuestion(null);
            stopCountdown();
        };
        const onFinished = ({ ranking: r }: { ranking: TimerRanking[] }) => {
            setRanking(r);
            setActiveQuestion(null);
            setHostQuestion(null);
            stopCountdown();
        };
        const onError = ({ message }: { message: string }) => {
            setError(message);
            setTimeout(() => setError(""), 4000);
        };

        socket.on(TIMER_EVENTS.state, onState);
        socket.on(TIMER_EVENTS.turnStart, onTurnStart);
        socket.on(TIMER_EVENTS.question, onQuestion);
        socket.on(TIMER_EVENTS.hostQuestion, onHostQuestion);
        socket.on(TIMER_EVENTS.result, onResult);
        socket.on(TIMER_EVENTS.turnEnd, onTurnEnd);
        socket.on(TIMER_EVENTS.finished, onFinished);
        socket.on(TIMER_EVENTS.error, onError);

        return () => {
            socket.off(TIMER_EVENTS.state, onState);
            socket.off(TIMER_EVENTS.turnStart, onTurnStart);
            socket.off(TIMER_EVENTS.question, onQuestion);
            socket.off(TIMER_EVENTS.hostQuestion, onHostQuestion);
            socket.off(TIMER_EVENTS.result, onResult);
            socket.off(TIMER_EVENTS.turnEnd, onTurnEnd);
            socket.off(TIMER_EVENTS.finished, onFinished);
            socket.off(TIMER_EVENTS.error, onError);
            if (countdownTimer.current) clearInterval(countdownTimer.current);
        };
    }, [socket]);

    const judge = (verdict: TimerHostVerdict) => {
        socket.emit(TIMER_ACTIONS.hostJudge, { verdict });
    };

    const claimTurn = () => {
        socket.emit(TIMER_ACTIONS.claimTurn);
    };

    if (!state) {
        return (
            <div className="gBoard">
                <div className="gStage">
                    <GameWaiting username={username} title="Le chrono va démarrer" hint="Enchaîne un maximum de bonnes réponses pendant ton tour." />
                </div>
            </div>
        );
    }

    const myTurn = state.currentPlayer === username;
    const awaitingDuoChoice = state.phase === "awaitingDuoChoice";
    const canClaimTurn = awaitingDuoChoice && (state.awaitingDuoMembers?.includes(username) ?? false);
    // Quizz "4 à la suite" uniquement : phase de choix de thème avant les tours.
    const isThemeChoice = state.phase === "themeChoice" && Boolean(state.themeChoice);
    const isMyThemeChoice = isThemeChoice && state.themeChoice?.picker === username;

    const pickTheme = (theme_id: number) => {
        socket.emit(TIMER_ACTIONS.pickTheme, { theme_id });
    };

    const phaseLabel = state.phase === "finished"
        ? "Partie terminée"
        : isThemeChoice
            ? (isMyThemeChoice ? "À toi de choisir ton thème !" : `${state.themeChoice?.picker} choisit son thème…`)
            : awaitingDuoChoice
                ? (canClaimTurn ? "À ton duo : qui commence ?" : "Un duo choisit qui commence…")
                : myTurn
                    ? "À toi de jouer !"
                    : state.currentPlayer
                        ? `Au tour de ${state.currentPlayer}`
                        : "En attente…";

    return (
        <div className="gBoard">
            <GameHud
                mode="Timer"
                title="Timer"
                subtitle={phaseLabel}
                countdown={countdown}
                countdownSound={myTurn}
                right={turnInfo && state.phase === "turn" ? (
                    <>
                        <span className="timerThemeBadge">{turnInfo.themeTitle}</span>
                        <span key={state.currentTurnCorrectCount} className="timerCorrectCount">
                            {state.currentTurnCorrectCount} ✓
                        </span>
                    </>
                ) : undefined}
            />

            {error && <div className="gError">{error}</div>}

            {state.phase === "turn" && state.currentPlayer && (
                <div className={`gTurn${myTurn ? " mine" : ""}`}>
                    <PlayerTag name={state.currentPlayer} size={44} you={myTurn} />
                    <strong>{myTurn ? "C'est ton tour, enchaîne !" : "est au chrono"}</strong>
                </div>
            )}

            {/* Pas de scoreboard en direct pour ce mode : les scores restent
                secrets jusqu'au récap affiché entre chaque étape (cf.
                Room.renderStepBanner). */}
            <div className="timerBoardLayout">
                <div className="gStage">
                    {awaitingDuoChoice && (
                        canClaimTurn ? (
                            <div className="timerDuoChoice">
                                <p>C'est le tour de votre duo. Qui répond en premier ?</p>
                                <button type="button" className="timerClaimButton" onClick={() => claimTurn()}>
                                    Je commence
                                </button>
                            </div>
                        ) : (
                            <GameWaiting compact title={`${state.awaitingDuoMembers?.join(" ou ")} décide qui commence`} />
                        )
                    )}
                    {isThemeChoice && (
                        isMyThemeChoice ? (
                            <div className="timerDuoChoice">
                                <p>Choisissez votre thème parmi les {state.themeChoice?.options.length} restants :</p>
                                <div className="timerThemeChoiceOptions">
                                    {state.themeChoice?.options.map((opt) => (
                                        <button
                                            key={opt.theme_id}
                                            type="button"
                                            className="timerClaimButton"
                                            onClick={() => pickTheme(opt.theme_id)}
                                        >
                                            {opt.title ?? "Thème mystère"}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <GameWaiting
                                compact
                                username={state.themeChoice?.picker ?? ""}
                                title={`${state.themeChoice?.picker} choisit son thème`}
                                hint={`${state.themeChoice?.options.length} thèmes restants`}
                            />
                        )
                    )}
                    {isPresentator && state.phase === "turn" && (
                        <TimerHostView
                            player={state.currentPlayer ?? ""}
                            question={hostQuestion?.question}
                            givenAnswer={hostQuestion?.givenAnswer}
                            onJudge={judge}
                        />
                    )}
                    {!isPresentator && myTurn && activeQuestion?.question && (
                        <>
                            <GameQuestionAnswer
                                question={activeQuestion.question}
                                socket={socket}
                                room_id=""
                                username={username}
                                canAnswer={true}
                                answerEvent={TIMER_ACTIONS.answer}
                            />
                            {withPresentator && (
                                <p className="timerWaiting">Répondez à voix haute, le présentateur valide.</p>
                            )}
                        </>
                    )}
                    {!isPresentator && !myTurn && state.phase === "turn" && (
                        activeQuestion?.question ? (
                            <GameQuestionAnswer
                                question={activeQuestion.question}
                                socket={socket}
                                room_id=""
                                username={username}
                                canAnswer={false}
                            />
                        ) : (
                            <GameWaiting
                                compact
                                username={state.currentPlayer ?? ""}
                                title={`${state.currentPlayer} répond`}
                                hint="Les questions de son thème défilent…"
                            />
                        )
                    )}
                    {!isPresentator && lastResult && (
                        <div className={`timerLastResult ${lastResult.correct ? "ok" : "ko"}`}>
                            {lastResult.correct ? `✓ +${lastResult.pointsEarned} pts` : "✗"}
                        </div>
                    )}
                </div>
            </div>

            {turnResult && (
                <div className="timerTurnRecap">
                    <PlayerTag name={turnResult.player} size={44} you={turnResult.player === username} />
                    <span className="timerTurnScore">
                        <strong>{turnResult.correctCount}</strong> / {turnResult.questionsAnswered} bonne{turnResult.correctCount > 1 ? "s" : ""} réponse{turnResult.correctCount > 1 ? "s" : ""}
                    </span>
                    <span className="timerTurnPoints">+{turnResult.pointsEarned} pts</span>
                </div>
            )}

            {ranking && <FinalRanking ranking={ranking} currentUsername={username} />}
        </div>
    );
}
