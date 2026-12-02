import { useEffect, useRef, useState } from "react";
import { Socket } from "socket.io-client";
import {
    NINE_POINTS_ACTIONS,
    NINE_POINTS_EVENTS,
    NINE_POINTS_TARGET,
    type NinePointsHostVerdict,
    type NinePointsQuestionPayload,
    type NinePointsRanking,
    type NinePointsRevealPayload,
    type NinePointsState,
} from "shared-types";
import FinalRanking from "../FinalRanking/FinalRanking";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import { formatGivenAnswer } from "../List/formatGivenAnswer";
import NinePointsHostView from "./NinePointsHostView";
import { expectedAnswer } from "./expectedAnswer";
import { useHotkey } from "../../fx/hooks";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { PlayerTag } from "../GameUI/gamePlayers";
import "./NinePointsBoard.css";

/**
 * Plateau du round « Les 9 points gagnants » (cf. NinePointsGame côté
 * serveur) : buzzer, un seul joueur a la main. Aucune vérité de jeu ici,
 * tout vient du serveur — le bouton BUZZ envoie juste l'intention.
 */
export default function NinePointsBoard({
    socket,
    username,
    isPresentator = false,
    withPresentator = false,
    buffered,
}: {
    socket: Socket;
    username: string;
    isPresentator?: boolean;
    withPresentator?: boolean;
    /**
     * Derniers état/question reçus par Room.tsx avant le montage du plateau.
     * Une ref, pas une copie : un événement peut tomber entre le 1er rendu et
     * l'abonnement ci-dessous, on la relit donc une fois abonné.
     */
    buffered?: { current: { state: NinePointsState | null; question: NinePointsQuestionPayload | null } };
}) {
    const [state, setState] = useState<NinePointsState | null>(buffered?.current.state ?? null);
    const [active, setActive] = useState<NinePointsQuestionPayload | null>(buffered?.current.question ?? null);
    const [reveal, setReveal] = useState<NinePointsRevealPayload | null>(null);
    const [ranking, setRanking] = useState<NinePointsRanking[] | null>(null);
    const [error, setError] = useState("");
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
            countdownTimer.current = setInterval(() => {
                setCountdown(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
            }, 250);
        };

        const onState = (next: NinePointsState) => {
            setState(next);
            startCountdown(next.phase === "open" || next.phase === "answering" ? next.remainingMs : undefined);
        };
        const onQuestion = (payload: NinePointsQuestionPayload) => {
            setActive(payload);
            setReveal(null);
        };
        const onReveal = (payload: NinePointsRevealPayload) => setReveal(payload);
        const onFinished = ({ ranking: r }: { ranking: NinePointsRanking[] }) => {
            setRanking(r);
            setActive(null);
        };
        const onError = ({ message }: { message: string }) => {
            setError(message);
            setTimeout(() => setError(""), 4000);
        };

        socket.on(NINE_POINTS_EVENTS.state, onState);
        socket.on(NINE_POINTS_EVENTS.question, onQuestion);
        socket.on(NINE_POINTS_EVENTS.reveal, onReveal);
        socket.on(NINE_POINTS_EVENTS.finished, onFinished);
        socket.on(NINE_POINTS_EVENTS.error, onError);
        const late = buffered?.current;
        if (late?.state) setState((cur) => cur ?? late.state);
        if (late?.question) setActive((cur) => cur ?? late.question);
        return () => {
            socket.off(NINE_POINTS_EVENTS.state, onState);
            socket.off(NINE_POINTS_EVENTS.question, onQuestion);
            socket.off(NINE_POINTS_EVENTS.reveal, onReveal);
            socket.off(NINE_POINTS_EVENTS.finished, onFinished);
            socket.off(NINE_POINTS_EVENTS.error, onError);
            if (countdownTimer.current) clearInterval(countdownTimer.current);
        };
    }, [socket, buffered]);

    const me = state?.players.find((p) => p.name === username);
    const canBuzz = Boolean(
        state && me && !isPresentator && state.phase === "open" && me.qualifiedRank === null && !state.lockedOut.includes(username)
    );
    const buzz = () => {
        if (canBuzz) socket.emit(NINE_POINTS_ACTIONS.buzz);
    };

    // Barre d'espace = buzzer (sauf pendant la saisie d'une réponse).
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.code !== "Space" || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
            e.preventDefault();
            buzz();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    });

    // `target` : le serveur ignore le verdict si la main a changé entre-temps (clic tardif, double clic).
    const judge = (verdict: NinePointsHostVerdict) =>
        socket.emit(NINE_POINTS_ACTIONS.hostJudge, { verdict, target: state?.buzzer });

    // Buzzer au clavier : Espace ou B.
    useHotkey([" ", "b"], (e) => {
        e.preventDefault();
        buzz();
    }, { enabled: canBuzz && !isPresentator });

    if (!state) {
        return (
            <div className="gBoard">
                <div className="gStage">
                    <GameWaiting username={username} title="Les 9 points gagnants" hint="Buzze le premier, sois le premier à 9 points." />
                </div>
            </div>
        );
    }

    const hasHand = state.phase === "answering" && state.buzzer === username;
    // L'état rejoue la question (plateau monté après l'événement `question`) ;
    // le présentateur, lui, la reçoit complète via l'événement dédié.
    const question = state.question ?? active?.question;

    return (
        <div className="gBoard">
            <GameHud
                mode="NinePoints"
                title="9 points gagnants"
                subtitle={state.phase === "finished" ? "Manche terminée" : `Question ${state.index + 1} / ${state.total}`}
                progress={{ index: state.phase === "finished" ? state.total : state.index, total: state.total }}
                countdown={countdown}
                right={state.phase !== "finished" ? (
                    <span key={`${state.index}-${state.value}`} className="npValue">{state.value} pt{state.value > 1 ? "s" : ""}</span>
                ) : undefined}
            />

            {error && <div className="gError">{error}</div>}

            <ul className="npScores">
                {state.players.map((p) => (
                    <li
                        key={p.name}
                        className={[
                            "npScore",
                            p.qualifiedRank !== null ? "qualified" : "",
                            state.buzzer === p.name ? "hasHand" : "",
                            state.lockedOut.includes(p.name) ? "lockedOut" : "",
                        ].join(" ")}
                    >
                        <PlayerTag name={p.name} size={34} you={p.name === username} className="npName" />
                        <span className="npGauge" aria-label={`${p.score} points sur ${NINE_POINTS_TARGET}`}>
                            <span style={{ width: `${Math.min(100, (p.score / NINE_POINTS_TARGET) * 100)}%` }} />
                        </span>
                        <span className="npPoints">{p.score} / {NINE_POINTS_TARGET}</span>
                        {p.qualifiedRank !== null && <span className="npBadge">Qualifié n°{p.qualifiedRank}</span>}
                    </li>
                ))}
            </ul>

            {isPresentator ? (
                state.phase !== "finished" && (
                    <NinePointsHostView
                        question={question}
                        buzzer={state.buzzer}
                        canJudge={state.phase === "answering"}
                        onJudge={judge}
                    />
                )
            ) : (
                state.phase !== "finished" && (
                    <div className="gStage npPlayZone">
                        {question && !(hasHand && !withPresentator) && <h2 className="npQuestion">{question.title}</h2>}
                        {hasHand && !withPresentator && question ? (
                            <GameQuestionAnswer
                                question={question}
                                socket={socket}
                                room_id=""
                                username={username}
                                canAnswer={true}
                                answerEvent={NINE_POINTS_ACTIONS.answer}
                            />
                        ) : hasHand ? (
                            <p className="npInfo">À vous ! Répondez à voix haute.</p>
                        ) : state.phase === "answering" ? (
                            <GameWaiting compact username={state.buzzer ?? ""} title={`${state.buzzer} a buzzé`} hint="Il a la main, croise les doigts…" />
                        ) : (
                            <button type="button" className="npBuzzer" disabled={!canBuzz} onClick={buzz} data-sfx="off">
                                BUZZ
                                <kbd className="fxKbd npBuzzKey">Espace</kbd>
                            </button>
                        )}
                        {me?.qualifiedRank != null && <p className="npInfo">Vous êtes qualifié !</p>}
                        {state.lockedOut.includes(username) && state.phase === "open" && (
                            <p className="npInfo">Vous ne pouvez plus buzzer sur cette question.</p>
                        )}
                    </div>
                )
            )}

            {state.lastWrong && state.phase !== "reveal" && (
                <p className="npLastWrong">
                    {state.lastWrong.player === username ? "Vous vous êtes trompé" : `${state.lastWrong.player} s'est trompé`}
                    {question && state.lastWrong.given != null
                        ? ` : « ${formatGivenAnswer(question, state.lastWrong.given)} »`
                        : ""}
                </p>
            )}

            {reveal && state.phase === "reveal" && (
                <div className="gReveal npReveal">
                    <header className="gRevealHead">
                        <span className="gRevealKicker">{reveal.winner ? "Point marqué !" : "Personne n'a trouvé"}</span>
                        <h3>{reveal.question.title}</h3>
                        <span className="gRevealAnswer">{expectedAnswer(reveal.question)}</span>
                    </header>
                    {reveal.winner && (
                        <div className="npRevealWinner">
                            <PlayerTag name={reveal.winner} size={40} you={reveal.winner === username} />
                            <span className="npRevealPoints">+{reveal.points} pt{reveal.points > 1 ? "s" : ""}</span>
                        </div>
                    )}
                </div>
            )}

            {ranking && <FinalRanking ranking={ranking} currentUsername={username} />}
        </div>
    );
}
