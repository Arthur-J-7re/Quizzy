import { useEffect, useRef, useState } from "react";
import { Button } from "@mui/material";
import type { Socket } from "socket.io-client";
import {
    PHARE_OUEST_ACTIONS,
    PHARE_OUEST_EVENTS,
    type PhareOuestAction,
    type PhareOuestEnd as PhareOuestEndData,
    type PhareOuestPlayer,
    type PhareOuestQuestionPayload,
    type PhareOuestResult,
    type PhareOuestState,
    type Question,
} from "shared-types";
import AnswerCard from "../GameQuestionAnswer/AnswerCard";
import { GameHud } from "../GameUI/GameHud";
import { GameWaiting } from "../GameUI/GameWaiting";
import { correctAnswerText } from "../GameUI/correctAnswer";
import { useGamePlayers } from "../GameUI/gamePlayers";
import { useHotkey } from "../../fx/hooks";
import { play } from "../../fx/sound";
import { reducedMotion } from "../../fx/celebrate";
import { PhareOuestCircle, type PhareOuestReveal } from "./PhareOuestCircle";
import { endTitle } from "./phareOuestText";
import "./PhareOuest.css";

const POINT: PhareOuestAction = { kind: "point" };
/** Mise en scène de la résolution (~3 s) : anneaux, puis un tir à la fois, puis vies et points. */
const RINGS_AT_MS = 400;
const FIRST_SHOT_AT_MS = 1000;
const SHOT_EVERY_MS = 450;

/**
 * Plateau de Phare Ouest : la question à gauche, à droite un petit cercle des
 * joueurs pour viser (clic sur un adversaire = tirer, sur soi = se protéger).
 * La réponse et l'action partent ensemble ; une sélection non envoyée part
 * seule à la fin du chrono.
 */
export default function PhareOuestBoard({ socket, username }: { socket: Socket; username: string }) {
    const [state, setState] = useState<PhareOuestState | null>(null);
    const [active, setActive] = useState<PhareOuestQuestionPayload | null>(null);
    const [result, setResult] = useState<PhareOuestResult | null>(null);
    const [before, setBefore] = useState<PhareOuestPlayer[]>([]);
    const [error, setError] = useState("");
    const [countdown, setCountdown] = useState<number | null>(null);
    const [action, setAction] = useState<PhareOuestAction>(POINT);
    const [stage, setStage] = useState({ rings: false, shots: 0, final: false });

    const draft = useRef<string | number>("");
    const sent = useRef(false);
    const actionRef = useRef<PhareOuestAction>(POINT);
    const playersRef = useRef<PhareOuestPlayer[]>([]);
    const timer = useRef<ReturnType<typeof setInterval> | null>(null);
    const stageTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

    const stopCountdown = () => {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setCountdown(null);
    };

    const submit = (value: string | number) => {
        if (sent.current || value === "") return;
        sent.current = true;
        socket.emit(PHARE_OUEST_ACTIONS.answer, { answer: value, action: actionRef.current });
    };

    useEffect(() => {
        const clearStages = () => {
            stageTimers.current.forEach(clearTimeout);
            stageTimers.current = [];
        };
        const onState = (next: PhareOuestState) => {
            playersRef.current = next.players;
            setState(next);
        };
        const onQuestion = (payload: PhareOuestQuestionPayload) => {
            clearStages();
            setActive(payload);
            setResult(null);
            setAction(POINT);
            actionRef.current = POINT;
            draft.current = "";
            sent.current = false;
            const endsAt = Date.now() + payload.durationMs;
            if (timer.current) clearInterval(timer.current);
            setCountdown(Math.ceil(payload.durationMs / 1000));
            timer.current = setInterval(() => {
                const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
                setCountdown(left);
                if (left === 0) {
                    if (timer.current) clearInterval(timer.current);
                    timer.current = null;
                    // Oubli de valider : la sélection en cours part avec l'action choisie.
                    submit(draft.current);
                }
            }, 250);
        };
        const onResult = (r: PhareOuestResult) => {
            stopCountdown();
            clearStages();
            setBefore(playersRef.current);
            setResult(r);
            setActive(null);
            const shots = r.events.filter((e) => e.type === "shot");
            if (reducedMotion()) {
                setStage({ rings: true, shots: shots.length, final: true });
                return;
            }
            setStage({ rings: false, shots: 0, final: false });
            const at = (ms: number, fn: () => void) => stageTimers.current.push(setTimeout(fn, ms));
            at(RINGS_AT_MS, () => setStage((s) => ({ ...s, rings: true })));
            shots.forEach((shot, i) => at(FIRST_SHOT_AT_MS + i * SHOT_EVERY_MS, () => {
                play(shot.type === "shot" && shot.blocked ? "ricochet" : "bang");
                setStage((s) => ({ ...s, shots: i + 1 }));
            }));
            at(FIRST_SHOT_AT_MS + shots.length * SHOT_EVERY_MS + 300, () => setStage((s) => ({ ...s, final: true })));
        };
        const onFinished = () => stopCountdown();
        const onError = ({ message }: { message: string }) => setError(message);

        socket.on(PHARE_OUEST_EVENTS.state, onState);
        socket.on(PHARE_OUEST_EVENTS.question, onQuestion);
        socket.on(PHARE_OUEST_EVENTS.result, onResult);
        socket.on(PHARE_OUEST_EVENTS.finished, onFinished);
        socket.on(PHARE_OUEST_EVENTS.error, onError);
        return () => {
            socket.off(PHARE_OUEST_EVENTS.state, onState);
            socket.off(PHARE_OUEST_EVENTS.question, onQuestion);
            socket.off(PHARE_OUEST_EVENTS.result, onResult);
            socket.off(PHARE_OUEST_EVENTS.finished, onFinished);
            socket.off(PHARE_OUEST_EVENTS.error, onError);
            if (timer.current) clearInterval(timer.current);
            clearStages();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [socket]);

    const self = state?.players.find((p) => p.name === username);
    const canPlay = Boolean(active && self?.alive && !state?.answeredNames.includes(username));

    const chooseAction = (next: PhareOuestAction) => {
        if (!canPlay) return;
        actionRef.current = next;
        setAction(next);
        play("select");
    };
    const aimAt = (name: string) => chooseAction(name === username ? { kind: "protect" } : { kind: "shoot", target: name });

    useHotkey("p", (e) => {
        e.preventDefault();
        chooseAction(POINT);
    }, { enabled: canPlay });

    if (!state) {
        return (
            <div className="gBoard">
                {error ? <div className="gError">{error}</div> : (
                    <div className="gStage"><GameWaiting username={username} title="Dégainez !" hint="Prends le point, tire ou protège-toi." /></div>
                )}
            </div>
        );
    }

    const alive = state.players.filter((p) => p.alive).length;
    const actionLabel = action.kind === "point" ? "Tu prends le point"
        : action.kind === "protect" ? "Tu te protèges"
            : `Tu tires sur ${action.target}`;

    const reveal: PhareOuestReveal | undefined = result ? {
        events: result.events,
        correct: new Set(result.answers.filter((a) => a.correct).map((a) => a.player)),
        ringsShown: stage.rings,
        shotsShown: stage.shots,
        final: stage.final,
    } : undefined;

    return (
        <div className="gBoard poBoard">
            <GameHud
                mode="PhareOuest"
                title="Phare Ouest"
                subtitle={state.phase === "finished" ? "Partie terminée" : `Question ${state.index + 1}`}
                countdown={countdown}
                countdownSound={canPlay}
                right={<span className="gChip">♥ {alive} en vie · {state.settings.target} pts pour gagner</span>}
            />
            {error && <div className="gError">{error}</div>}

            {result ? (
                <div className="gStage poReveal">
                    <PhareOuestCircle
                        players={stage.final ? result.players : before}
                        me={username}
                        large
                        reveal={reveal}
                        center={<>
                            <small>Bonne réponse</small>
                            <strong>{correctAnswerText(result.question)}</strong>
                            {stage.final && result.end && <EndLine end={result.end} />}
                        </>}
                    />
                </div>
            ) : active && self?.alive ? (
                <div className="poQuestion">
                    <div className="gStage poAnswer">
                        <AnswerCard
                            key={active.question.question_id}
                            title={active.question.title}
                            options={qcmOptions(active.question)}
                            freeText={active.question.mode !== "QCM"}
                            canAnswer={canPlay}
                            onSelect={(v) => { draft.current = v; }}
                            onSubmit={submit}
                        />
                        {!canPlay && <p className="gLockedNote" role="status">Réponse verrouillée · {actionLabel.toLowerCase()}</p>}
                    </div>
                    <div className="gStage poAim">
                        <p className="poAimHint">{canPlay ? "Clique un adversaire pour tirer, toi pour te protéger." : "Action verrouillée"}</p>
                        <PhareOuestCircle players={state.players} me={username} aim={action} onAim={canPlay ? aimAt : undefined} />
                        <p className={`poAction ${action.kind}`}>{actionLabel}</p>
                        <Button variant="outlined" className="poPointButton" disabled={!canPlay || action.kind === "point"} onClick={() => chooseAction(POINT)}>
                            Prendre le point <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">P</kbd></span>
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="gStage">
                    {self && !self.alive
                        ? <GameWaiting username={username} tone="danger" title="Tu es tombé·e" hint="Tu suis la fin de la partie en spectateur." />
                        : <GameWaiting username={username} title="La prochaine question arrive…" />}
                </div>
            )}
        </div>
    );
}

/** Ordre d'affichage posé par le serveur, comme QcmAnswer ; undefined pour une réponse libre. */
function qcmOptions(question: Question) {
    if (question.mode !== "QCM") return undefined;
    return (question.choiceOrder ?? [1, 2, 3, 4]).map((idx) => ({ key: idx, label: question.choices[`ans${idx}` as keyof typeof question.choices] }));
}

function EndLine({ end }: { end: PhareOuestEndData }) {
    const { displayName } = useGamePlayers();
    return <em className="poEndLine">{endTitle(end, displayName)}</em>;
}
