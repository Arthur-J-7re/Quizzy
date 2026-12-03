import { Fragment, useEffect, useState } from "react";
import { Socket } from "socket.io-client";
import {
    DUEL_ACTIONS,
    DUEL_EVENTS,
    type DuelAnswerResult,
    type DuelHostQuestionPayload,
    type DuelQuestionPayload,
    type DuelRanking,
    type DuelState,
} from "shared-types";
import FinalRanking from "../FinalRanking/FinalRanking";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import FaceAFaceBoard from "./FaceAFaceBoard";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { useGamePlayers } from "../GameUI/gamePlayers";
import { Avatar } from "../Avatar/Avatar";
import "./DuelBoard.css";

import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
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
 * Variante "Face à Face" (FaceAFaceDuelGame, `state.faceAFace` présent) :
 * déléguée à FaceAFaceBoard, qui partage les écouteurs posés ici.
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
    const { avatars } = useGamePlayers();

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

    if (!state) {
        return (
            <div className="gBoard">
                <div className="gStage">
                    <GameWaiting username={username} title="Le duel va commencer" hint="Bonne réponse : la main passe à l'adversaire. Ne laisse pas filer ta pendule !" />
                </div>
            </div>
        );
    }

    if (state.faceAFace) {
        return (
            <FaceAFaceBoard
                socket={socket}
                username={username}
                state={state}
                hostQuestion={hostQuestion}
                lastResult={lastResult}
                ranking={ranking}
                error={error}
                isPresentator={isPresentator}
                withPresentator={withPresentator}
            />
        );
    }

    const myTurn = state.activePlayer === username;
    const finished = state.phase === "finished";

    return (
        <div className="gBoard">
            <GameHud
                mode="Duel"
                title="Duel"
                subtitle={finished
                    ? "Duel terminé"
                    : myTurn
                        ? "À toi de répondre !"
                        : state.activePlayer
                            ? `${state.activePlayer} répond…`
                            : "En attente…"}
                progress={state.questionsTotal > 0 ? { index: finished ? state.questionsTotal : state.questionIndex, total: state.questionsTotal } : undefined}
            />

            {error && <div className="gError">{error}</div>}

            <div className="duelArena">
                {state.players.map((p, i) => (
                    <Fragment key={p.name}>
                        {i === 1 && <span className="duelVs" aria-hidden>VS</span>}
                        <div
                            className={[
                                "duelFighter",
                                p.name === state.activePlayer ? "active" : "",
                                p.remainingMs <= 10000 ? "low" : "",
                                p.name === username ? "me" : "",
                            ].filter(Boolean).join(" ")}
                        >
                            <Avatar config={avatars[p.name]} name={p.name} size={84} bounce={p.name === state.activePlayer} />
                            <span className="duelFighterName">
                                {p.name}{p.name === username && <span className="gYou">Toi</span>}
                            </span>
                            <span className="duelClockTime">{formatMs(p.remainingMs)}</span>
                            {p.name === state.activePlayer && !finished && <span className="duelHand">A la main</span>}
                        </div>
                    </Fragment>
                ))}
            </div>

            <div className="gStage">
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
                    <GameWaiting compact username={state.activePlayer ?? ""} title={`${state.activePlayer} répond`} hint="Sa pendule tourne…" />
                )}
                {lastResult && (
                    <div className={`duelLastResult ${lastResult.correct ? "ok" : "ko"}`}>
                        {lastResult.player}{lastResult.player === username ? " (vous)" : ""}{" "}
                        {lastResult.correct
                            ? "a la bonne réponse : la main passe à l'adversaire"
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
                    renderBadge={(r) => (r.score > 0 ? <EmojiEventsRounded fontSize="small" style={{ color: "#eab308" }} /> : null)}
                />
            )}
        </div>
    );
}
