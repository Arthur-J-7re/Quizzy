import { useEffect, useState } from "react";
import { Socket } from "socket.io-client";
import {
    DUEL_ACTIONS,
    DUEL_EVENTS,
    type DuelAnswerResult,
    type DuelHostQuestionPayload,
    type DuelHostVerdict,
    type DuelQuestionPayload,
    type DuelRanking,
    type DuelState,
} from "shared-types";
import FinalRanking from "../FinalRanking/FinalRanking";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import AnswerCard from "../GameQuestionAnswer/AnswerCard";
import DuelHostView from "./DuelHostView";
import "./DuelBoard.css";

const formatMs = (ms: number) => {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
};

/**
 * Plateau du mode Duel (façon Face à Face) : chrono individuel par joueur,
 * décompté seulement pendant son tour. Le serveur diffuse l'état à chaque
 * tick (~250ms pendant qu'un chrono tourne) : contrairement à Timer/List/
 * Pick & Ban, le client n'a pas besoin d'interpoler localement entre deux
 * synchronisations, `remainingMs` est affiché tel quel.
 *
 * Variante "Face à Face" (FaceAFaceDuelGame) : `activeQuestion.question` est
 * alors absent, remplacé par `clue`/`clueIndex`/`cluesTotal` (indice révélé
 * un par un). `isPresentator`/`withPresentator` : mêmes conventions que
 * TimerBoard — en mode hébergé, seul le présentateur voit le texte de
 * l'indice (cf. DuelHostView) et juge lui-même la réponse.
 */
export default function DuelBoard({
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
    const [state, setState] = useState<DuelState | null>(null);
    const [activeQuestion, setActiveQuestion] = useState<DuelQuestionPayload | null>(null);
    const [hostQuestion, setHostQuestion] = useState<DuelHostQuestionPayload | null>(null);
    const [lastResult, setLastResult] = useState<DuelAnswerResult | null>(null);
    const [ranking, setRanking] = useState<DuelRanking[] | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        const onState = (next: DuelState) => setState(next);
        const onQuestion = (payload: DuelQuestionPayload) => {
            setActiveQuestion(payload);
            setLastResult(null);
            setHostQuestion(null);
        };
        const onHostQuestion = (payload: DuelHostQuestionPayload) => {
            setHostQuestion(payload);
        };
        const onResult = (result: DuelAnswerResult) => {
            setLastResult(result);
            setActiveQuestion(null);
            setHostQuestion(null);
        };
        const onFinished = ({ ranking: r }: { ranking: DuelRanking[] }) => {
            setRanking(r);
            setActiveQuestion(null);
            setHostQuestion(null);
        };
        const onError = ({ message }: { message: string }) => {
            setError(message);
            setTimeout(() => setError(""), 4000);
        };

        socket.on(DUEL_EVENTS.state, onState);
        socket.on(DUEL_EVENTS.question, onQuestion);
        socket.on(DUEL_EVENTS.hostQuestion, onHostQuestion);
        socket.on(DUEL_EVENTS.result, onResult);
        socket.on(DUEL_EVENTS.finished, onFinished);
        socket.on(DUEL_EVENTS.error, onError);

        return () => {
            socket.off(DUEL_EVENTS.state, onState);
            socket.off(DUEL_EVENTS.question, onQuestion);
            socket.off(DUEL_EVENTS.hostQuestion, onHostQuestion);
            socket.off(DUEL_EVENTS.result, onResult);
            socket.off(DUEL_EVENTS.finished, onFinished);
            socket.off(DUEL_EVENTS.error, onError);
        };
    }, [socket]);

    const judge = (verdict: DuelHostVerdict) => {
        socket.emit(DUEL_ACTIONS.hostJudge, { verdict });
    };

    if (!state) {
        return <div className="duelBoardWaiting">En attente du lancement de la partie…</div>;
    }

    const myTurn = state.activePlayer === username;
    const isFaceAFace = state.cluesRevealed !== undefined || activeQuestion?.clueIndex !== undefined;

    return (
        <div className="duelBoardContainer">
            <header className="duelBoardHeader">
                <div className="duelPhase">
                    {state.phase === "finished"
                        ? "Duel terminé"
                        : myTurn
                            ? "À vous de répondre !"
                            : state.activePlayer
                                ? `${state.activePlayer} répond…`
                                : "En attente…"}
                </div>
                {state.phase !== "finished" && state.questionsTotal > 0 && (
                    <div className="duelProgress">
                        Question {state.questionIndex + 1} / {state.questionsTotal}
                    </div>
                )}
            </header>

            {error && <div className="duelBoardError">{error}</div>}

            <div className="duelClocks">
                {state.players.map((p) => (
                    <div
                        key={p.name}
                        className={[
                            "duelClock",
                            p.name === state.activePlayer ? "active" : "",
                            p.remainingMs <= 10000 ? "low" : "",
                        ].filter(Boolean).join(" ")}
                    >
                        <span className="duelClockName">
                            {p.name}{p.name === username ? " (vous)" : ""}
                        </span>
                        <span className="duelClockTime">{formatMs(p.remainingMs)}</span>
                    </div>
                ))}
            </div>

            <div className="duelQuestionZone">
                {isFaceAFace ? (
                    <>
                        {state.phase === "question" && activeQuestion && (
                            <p className="duelProgress">Indice {(activeQuestion.clueIndex ?? 0) + 1} / {activeQuestion.cluesTotal ?? 4}</p>
                        )}
                        {isPresentator ? (
                            <DuelHostView
                                player={state.activePlayer ?? ""}
                                clue={hostQuestion?.clue}
                                clueIndex={hostQuestion?.clueIndex}
                                cluesTotal={hostQuestion?.cluesTotal}
                                onJudge={judge}
                            />
                        ) : myTurn && activeQuestion?.clue !== undefined ? (
                            <>
                                <AnswerCard
                                    key={`${state.questionIndex}-${activeQuestion.clueIndex}`}
                                    title={activeQuestion.clue}
                                    freeText
                                    canAnswer={true}
                                    onSubmit={(value) => socket.emit(DUEL_ACTIONS.answer, { answer: value })}
                                />
                                {withPresentator && (
                                    <p className="duelWaiting">Répondez à voix haute, le présentateur valide.</p>
                                )}
                            </>
                        ) : (
                            state.phase === "question" && (
                                <>
                                    <p className="duelWaiting">
                                        {state.activePlayer} répond{withPresentator ? " — écoutez le présentateur" : "…"}
                                    </p>
                                    {!withPresentator && activeQuestion?.clue !== undefined && (
                                        <p className="duelClueSpectator">{activeQuestion.clue}</p>
                                    )}
                                </>
                            )
                        )}
                    </>
                ) : (
                    <>
                        {myTurn && activeQuestion?.question && (
                            <GameQuestionAnswer
                                question={activeQuestion.question}
                                socket={socket}
                                room_id=""
                                username={username}
                                canAnswer={true}
                                answerEvent={DUEL_ACTIONS.answer}
                            />
                        )}
                        {!myTurn && state.phase === "question" && (
                            <p className="duelWaiting">{state.activePlayer} répond…</p>
                        )}
                    </>
                )}
                {lastResult && (
                    <div className={`duelLastResult ${lastResult.correct ? "ok" : "ko"}`}>
                        {lastResult.player}{lastResult.player === username ? " (vous)" : ""}{" "}
                        {lastResult.correct
                            ? `a la bonne réponse${lastResult.points ? ` (+${lastResult.points} pts)` : ""} : la main passe à l'adversaire`
                            : isFaceAFace
                                ? "n'a pas trouvé après les 4 indices : garde la main"
                                : "se trompe : garde la main"}
                    </div>
                )}
            </div>

            {ranking && (
                <FinalRanking
                    ranking={ranking}
                    title="Résultat du duel"
                    currentUsername={username}
                    renderScore={() => ""}
                    renderBadge={(r) => (r.score > 0 ? "🏆" : null)}
                />
            )}
        </div>
    );
}
