import { useEffect, useMemo, useRef, useState } from "react";
import { Socket } from "socket.io-client";
import {
    GRID_ACTIONS,
    GRID_EVENTS,
    NEUTRAL_COLOR,
    type GridCellResult,
    type GridRanking,
    type GridState,
} from "shared-types";
import FinalRanking from "../FinalRanking/FinalRanking";
import GameQuestionAnswer from "../GameQuestionAnswer/GameQuestionAnswer";
import RefereeOverrideButton, { isRefereeEligible } from "../Referee/RefereeOverrideButton";
import { formatGivenAnswer } from "../List/formatGivenAnswer";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { LiveScoreboard } from "../GameUI/LiveScoreboard";
import { ResultReveal } from "../GameUI/ResultReveal";
import { PlayerTag } from "../GameUI/gamePlayers";
import CheckRounded from "@mui/icons-material/CheckRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import "./GridBoard.css";

interface ActiveQuestion {
    index: number;
    player: string;
    themeTitle: string | null;
    color: string;
    durationMs: number;
    question?: any;
}

/**
 * Plateau du mode Grid.
 *
 * Le composant n'a aucune vérité de jeu : il affiche ce que le serveur envoie.
 * Les couleurs des cases fermées ne sont tout simplement pas dans le state
 * reçu hors phase de mémorisation, donc rien à cacher côté client.
 */
const NUMBERS_DELAY_MS = 10_000;

export default function GridBoard({
    socket,
    username,
    isReferee = false,
    numbersDelayMs = NUMBERS_DELAY_MS,
}: {
    socket: Socket;
    username: string;
    isReferee?: boolean;
    /** Délai d'affichage des numéros (0 dans l'aperçu de l'éditeur). */
    numbersDelayMs?: number;
}) {
    const [state, setState] = useState<GridState | null>(null);
    const [active, setActive] = useState<ActiveQuestion | null>(null);
    const [lastResult, setLastResult] = useState<GridCellResult | null>(null);
    const [ranking, setRanking] = useState<GridRanking[] | null>(null);
    const [error, setError] = useState("");
    const [countdown, setCountdown] = useState<number | null>(null);
    const [showNumbers, setShowNumbers] = useState(false);

    const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

    /** Lance un décompte visuel local (le serveur reste l'arbitre du temps). */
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

    // Numéros affichés 10 s après la disparition des couleurs : de quoi
    // laisser jouer la mémoire, puis nommer une case à l'oral (« la 12 »).
    const memorizing = !state || state.phase === "memorize";
    useEffect(() => {
        setShowNumbers(false);
        if (memorizing) return;
        const t = setTimeout(() => setShowNumbers(true), numbersDelayMs);
        return () => clearTimeout(t);
    }, [memorizing, numbersDelayMs]);

    useEffect(() => {
        const onState = (next: GridState) => {
            setState(next);
            if (next.phase !== "answering") setActive(null);
        };
        const onMemorize = ({ durationMs, state: next }: { durationMs: number; state: GridState }) => {
            setState(next);
            setRanking(null);
            setLastResult(null);
            startCountdown(durationMs);
        };
        const onTurn = () => setLastResult(null);
        const onQuestion = (payload: ActiveQuestion) => {
            // Deux émissions arrivent : une pour tout le salon (sans la
            // question) et une pour le joueur actif (avec). On garde celle qui
            // porte le plus d'information.
            setActive((prev) =>
                prev && prev.index === payload.index && prev.question && !payload.question
                    ? prev
                    : payload
            );
            startCountdown(payload.durationMs);
        };
        const onResult = (result: GridCellResult) => {
            setLastResult(result);
            setActive(null);
            stopCountdown();
        };
        const onFinished = ({ ranking: r }: { ranking: GridRanking[] }) => {
            setRanking(r);
            setActive(null);
            stopCountdown();
        };
        const onError = ({ message }: { message: string }) => {
            setError(message);
            setTimeout(() => setError(""), 4000);
        };

        socket.on(GRID_EVENTS.state, onState);
        socket.on(GRID_EVENTS.memorize, onMemorize);
        socket.on(GRID_EVENTS.turn, onTurn);
        socket.on(GRID_EVENTS.question, onQuestion);
        socket.on(GRID_EVENTS.result, onResult);
        socket.on(GRID_EVENTS.finished, onFinished);
        socket.on(GRID_EVENTS.error, onError);

        return () => {
            socket.off(GRID_EVENTS.state, onState);
            socket.off(GRID_EVENTS.memorize, onMemorize);
            socket.off(GRID_EVENTS.turn, onTurn);
            socket.off(GRID_EVENTS.question, onQuestion);
            socket.off(GRID_EVENTS.result, onResult);
            socket.off(GRID_EVENTS.finished, onFinished);
            socket.off(GRID_EVENTS.error, onError);
            if (countdownTimer.current) clearInterval(countdownTimer.current);
        };
    }, [socket]);

    const myTurn = state?.currentPlayer === username;
    const me = useMemo(
        () => state?.players.find((p) => p.name === username) ?? null,
        [state, username]
    );

    const pick = (index: number) => {
        if (!myTurn || state?.phase !== "playing") return;
        socket.emit(GRID_ACTIONS.pick, { index });
    };

    if (!state) {
        return (
            <div className="gBoard">
                <div className="gStage">
                    <GameWaiting username={username} title="La grille se prépare" hint="Tu auras quelques secondes pour mémoriser les couleurs." />
                </div>
            </div>
        );
    }

    const taken = state.cells.filter((c) => c.taken).length;
    const finished = state.phase === "finished";
    const colorOf = (name: string | null | undefined) => state.players.find((p) => p.name === name)?.color;

    const phaseLabel = () => {
        switch (state.phase) {
            case "memorize":
                return "Mémorise les couleurs !";
            case "playing":
                return myTurn ? "À toi de jouer" : `Au tour de ${state.currentPlayer}`;
            case "answering":
                return active?.player === username ? "Réponds !" : `${active?.player} répond…`;
            case "finished":
                return "Partie terminée";
            default:
                return "";
        }
    };

    // Bandeau central : qui a la main, en grand.
    const turnBanner = () => {
        if (state.phase === "memorize") {
            return (
                <div className="gTurn memorize">
                    <strong>Mémorise la grille !</strong>
                    <span>Repère où se cachent les cases de ton thème avant qu'elles ne disparaissent.</span>
                </div>
            );
        }
        if (state.phase === "playing" && state.currentPlayer) {
            return (
                <div className={`gTurn${myTurn ? " mine" : ""}`}>
                    <PlayerTag name={state.currentPlayer} size={44} ring={colorOf(state.currentPlayer)} you={myTurn} />
                    <strong>{myTurn ? "À toi de jouer : choisis une case !" : "choisit une case…"}</strong>
                </div>
            );
        }
        return null;
    };

    return (
        <div className="gBoard">
            <GameHud
                mode="Grid"
                title="Grid mémoire"
                subtitle={phaseLabel()}
                progress={{ index: taken, total: state.cells.length }}
                countdown={countdown}
                countdownSound={state.phase === "memorize" || (state.phase === "answering" ? active?.player === username : myTurn)}
                right={me && (
                    <span className="gridThemeBadge" style={{ backgroundColor: me.color }} title="Ton thème">
                        {me.themeTitle}
                    </span>
                )}
            />

            {error && <div className="gError">{error}</div>}

            <div className="gLayout withSide">
                <div className="gMainColumn">
                    {turnBanner()}

                    <div
                        className={`gridBoard ${state.phase === "memorize" ? "memorizing" : ""}`}
                        style={{ gridTemplateColumns: `repeat(${state.width}, minmax(0, 1fr))`, ["--g-cols" as string]: state.width, ["--g-rows" as string]: state.height }}
                    >
                        {state.cells.map((cell) => {
                            const revealed = cell.color !== undefined;
                            const isActive = active?.index === cell.index;
                            const classes = [
                                "gridCell",
                                revealed ? "revealed" : "",
                                cell.taken ? "taken" : "",
                                isActive ? "active" : "",
                                myTurn && !cell.taken && state.phase === "playing" ? "pickable" : "",
                                cell.success === true ? "correct" : "",
                                cell.success === false ? "wrong" : "",
                            ].filter(Boolean).join(" ");

                            return (
                                <button
                                    key={cell.index}
                                    type="button"
                                    className={classes}
                                    style={revealed ? { backgroundColor: cell.color ?? NEUTRAL_COLOR } : undefined}
                                    disabled={cell.taken || !myTurn || state.phase !== "playing"}
                                    onClick={() => pick(cell.index)}
                                    title={cell.themeTitle ?? undefined}
                                    data-sfx="off"
                                >
                                    {cell.taken ? (
                                        <span className="gridCellMark">
                                            {cell.success ? <CheckRounded fontSize="inherit" /> : <CloseRounded fontSize="inherit" />}
                                        </span>
                                    ) : (
                                        <span className={`gridCellIndex${showNumbers ? " shown" : ""}`}>{cell.index + 1}</span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* La question n'est envoyée qu'au joueur actif : les autres voient l'attente. */}
                    {active?.question && active.player === username && (
                        <div className="gStage">
                            {active.themeTitle && (
                                <span className="gChip" style={{ backgroundColor: active.color }}>{active.themeTitle}</span>
                            )}
                            <GameQuestionAnswer
                                question={active.question}
                                socket={socket}
                                room_id=""
                                username={username}
                                canAnswer={true}
                                answerEvent={GRID_ACTIONS.answer}
                            />
                        </div>
                    )}

                    {active && !active.question && active.player !== username && (
                        <div className="gStage">
                            <GameWaiting
                                username={active.player}
                                compact
                                title={`${active.player} répond`}
                                hint={active.themeTitle ? <>Thème « {active.themeTitle} »</> : "Question générique"}
                            />
                        </div>
                    )}

                    {lastResult && !finished && (
                        <ResultReveal
                            question={lastResult.question}
                            username={username}
                            rows={[{
                                player: lastResult.player,
                                given: lastResult.question ? formatGivenAnswer(lastResult.question, lastResult.givenAnswer) : "",
                                correct: lastResult.correct,
                                badge: lastResult.correct && lastResult.pointsEarned ? `+${lastResult.pointsEarned} pts` : undefined,
                                action: (
                                    <RefereeOverrideButton
                                        socket={socket}
                                        isReferee={isReferee}
                                        eligible={isRefereeEligible(lastResult.question?.mode, lastResult.givenAnswer)}
                                        playerName={lastResult.player}
                                        currentCorrect={lastResult.correct}
                                    />
                                ),
                            }]}
                        />
                    )}
                </div>

                <LiveScoreboard
                    title="Scores"
                    username={username}
                    entries={[...state.players]
                        .sort((a, b) => b.score - a.score)
                        .map((p) => ({ name: p.name, value: p.score, color: p.color, highlight: p.name === state.currentPlayer }))}
                />
            </div>

            {ranking && <FinalRanking ranking={ranking} currentUsername={username} />}
        </div>
    );
}
