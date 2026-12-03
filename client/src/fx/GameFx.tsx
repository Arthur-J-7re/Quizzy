import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Socket } from "socket.io-client";
import {
    BR_EVENTS,
    DUEL_EVENTS,
    GRID_EVENTS,
    JOKER_EVENTS,
    LIST_EVENTS,
    NINE_POINTS_EVENTS,
    PICKBAN_EVENTS,
    POINTS_EVENTS,
    TIMER_EVENTS,
} from "shared-types";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import CancelRounded from "@mui/icons-material/CancelRounded";
import HeartBrokenRounded from "@mui/icons-material/HeartBrokenRounded";
import LocalFireDepartmentRounded from "@mui/icons-material/LocalFireDepartmentRounded";
import HourglassBottomRounded from "@mui/icons-material/HourglassBottomRounded";
import { play } from "./sound";
import { shake, vibrate } from "./celebrate";
import { AnimatedNumber } from "./AnimatedNumber";
import { onOutcomes, type Verdict } from "./outcomes";
import { BodyPortal } from "./BodyPortal";
import "./fx.css";

interface Feedback {
    id: number;
    verdict: Verdict;
    points?: number;
    detail?: string;
    streak: number;
    /** Tours rapides (Timer) : retour plus court et plus discret. */
    compact?: boolean;
}

const LABELS: Record<Verdict, string> = {
    correct: "Bonne réponse !",
    wrong: "Raté !",
    late: "Trop tard…",
    eliminated: "Éliminé !",
    survived: "Toujours en vie !",
};

const STREAK_LABELS = ["", "", "Série x2", "Série x3 !", "En feu x4 !", "Inarrêtable x5 !", "Légendaire !"];

/**
 * Couche d'effets du jeu, montée une seule fois par salon : elle écoute les
 * événements de résultat de TOUS les modes (List, Points, BR, Grid, Pick &
 * Ban, Timer, Duel, 9 points, Joker) et transforme ceux qui concernent le
 * joueur en retour immédiat — son, vibration, flash de bord
 * d'écran, bandeau « +N pts » et compteur de série. Purement décoratif : aucun
 * état de jeu ne transite par ici, les plateaux restent la seule vérité.
 *
 * `aliases` : noms sous lesquels le serveur peut désigner ce joueur (son
 * pseudo, et l'id de son équipe en mode duo).
 */
export function GameFx({ socket, aliases }: { socket: Socket | null; aliases: (string | null | undefined)[] }) {
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    const [flash, setFlash] = useState<{ id: number; tone: "good" | "bad" | "go" } | null>(null);
    const [splash, setSplash] = useState<{ id: number; text: string } | null>(null);
    const streak = useRef(0);
    const seq = useRef(0);
    const hideTimer = useRef<number | undefined>(undefined);

    const me = useRef<Set<string>>(new Set());
    me.current = new Set(aliases.filter((a): a is string => Boolean(a)));
    const isMe = (name: string | null | undefined) => Boolean(name && me.current.has(name));

    useEffect(() => {
        if (!socket) return;

        const show = (verdict: Verdict, opts: { points?: number; detail?: string; compact?: boolean } = {}) => {
            const id = ++seq.current;
            if (verdict === "correct" || verdict === "survived") streak.current += 1;
            else streak.current = 0;
            const s = streak.current;
            const pitch = 1 + Math.min(Math.max(s - 1, 0), 6) * 0.06;

            if (verdict === "correct" || verdict === "survived") {
                play("correct", { pitch });
                if (s >= 2) window.setTimeout(() => play("streak", { pitch }), 260);
                // Pas de confettis à chaque bonne réponse (retour jugé trop
                // chargé) : ils sont réservés au classement final.
                vibrate([20, 40, 30]);
                setFlash({ id, tone: "good" });
            } else if (verdict === "eliminated") {
                play("eliminated");
                vibrate([120, 60, 200]);
                shake();
                setFlash({ id, tone: "bad" });
            } else {
                play("wrong");
                vibrate(160);
                if (!opts.compact) shake();
                setFlash({ id, tone: "bad" });
            }

            setFeedback({ id, verdict, streak: s, ...opts });
            window.clearTimeout(hideTimer.current);
            hideTimer.current = window.setTimeout(() => setFeedback(null), opts.compact ? 900 : 2000);
        };

        const onQuestion = () => play("whoosh");
        const onTimerQuestion = () => play("pop");

        // Seul le résultat du joueur courant (ou de son équipe) déclenche un
        // retour ici ; ceux des autres sont joués par l'arène (PlayersArena).
        const offOutcomes = onOutcomes(socket, (outcomes) => {
            const mine = outcomes.find((o) => isMe(o.player));
            if (mine) show(mine.verdict, { points: mine.points, detail: mine.detail, compact: mine.compact });
        });

        const onStart = () => {
            const id = ++seq.current;
            play("go");
            setSplash({ id, text: "C'est parti !" });
            setFlash({ id, tone: "go" });
            window.setTimeout(() => setSplash((cur) => (cur?.id === id ? null : cur)), 1400);
        };

        const bindings: [string, (...args: never[]) => void][] = [
            [LIST_EVENTS.question, onQuestion],
            [POINTS_EVENTS.question, onQuestion],
            [BR_EVENTS.question, onQuestion],
            [GRID_EVENTS.question, onQuestion],
            [PICKBAN_EVENTS.question, onQuestion],
            [DUEL_EVENTS.question, onQuestion],
            [NINE_POINTS_EVENTS.question, onQuestion],
            [JOKER_EVENTS.question, onQuestion],
            [TIMER_EVENTS.question, onTimerQuestion],
            ["Starting game", onStart],
        ];
        bindings.forEach(([ev, fn]) => socket.on(ev, fn as (...args: unknown[]) => void));
        return () => {
            bindings.forEach(([ev, fn]) => socket.off(ev, fn as (...args: unknown[]) => void));
            offOutcomes();
            window.clearTimeout(hideTimer.current);
        };
        // isMe lit une ref : pas besoin de se réabonner quand les alias changent.
    }, [socket]);

    const good = feedback?.verdict === "correct" || feedback?.verdict === "survived";

    return (
        <BodyPortal>
        <div className="fxLayer" aria-live="polite">
            <AnimatePresence>
                {flash && (
                    <motion.div
                        key={flash.id}
                        className={`fxEdgeFlash fxEdgeFlash-${flash.tone}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: [0, 1, 0] }}
                        transition={{ duration: 0.8, times: [0, 0.2, 1] }}
                        onAnimationComplete={() => setFlash((cur) => (cur?.id === flash.id ? null : cur))}
                    />
                )}
            </AnimatePresence>

            <AnimatePresence>
                {splash && (
                    <motion.div
                        key={splash.id}
                        className="fxSplash"
                        initial={{ scale: 0.3, opacity: 0, rotate: -8 }}
                        animate={{ scale: 1, opacity: 1, rotate: 0 }}
                        exit={{ scale: 1.6, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 380, damping: 18 }}
                    >
                        {splash.text}
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {feedback && (
                    <motion.div
                        key={feedback.id}
                        className={`fxToast fxToast-${good ? "good" : "bad"}${feedback.compact ? " fxToastCompact" : ""}`}
                        initial={{ y: -40, scale: 0.6, opacity: 0 }}
                        animate={{ y: 0, scale: 1, opacity: 1 }}
                        exit={{ y: -20, scale: 0.9, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 520, damping: 22 }}
                    >
                        <span className="fxToastIcon">
                            {feedback.verdict === "eliminated" ? (
                                <HeartBrokenRounded fontSize="inherit" />
                            ) : feedback.verdict === "late" ? (
                                <HourglassBottomRounded fontSize="inherit" />
                            ) : good ? (
                                <CheckCircleRounded fontSize="inherit" />
                            ) : (
                                <CancelRounded fontSize="inherit" />
                            )}
                        </span>
                        <span className="fxToastText">
                            <span className="fxToastLabel">{LABELS[feedback.verdict]}</span>
                            {feedback.detail && <span className="fxToastDetail">{feedback.detail}</span>}
                        </span>
                        {typeof feedback.points === "number" && feedback.points !== 0 && (
                            <AnimatedNumber
                                className="fxToastPoints"
                                value={feedback.points}
                                prefix={feedback.points > 0 ? "+" : ""}
                                duration={0.6}
                                delay={0.1}
                            />
                        )}
                        {good && feedback.streak >= 2 && (
                            <motion.span
                                className="fxStreak"
                                initial={{ scale: 0, rotate: -20 }}
                                animate={{ scale: 1, rotate: 0 }}
                                transition={{ type: "spring", stiffness: 600, damping: 15, delay: 0.25 }}
                            >
                                <LocalFireDepartmentRounded fontSize="inherit" />
                                {STREAK_LABELS[Math.min(feedback.streak, STREAK_LABELS.length - 1)]}
                            </motion.span>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
        </BodyPortal>
    );
}
