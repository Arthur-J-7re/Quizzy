import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { play } from "./sound";
import { vibrate } from "./celebrate";
import "./fx.css";

const R = 9;
const C = 2 * Math.PI * R;

/**
 * Compte à rebours partagé par tous les plateaux : anneau de progression,
 * chiffre qui « tombe » à chaque seconde, passage à l'orange puis au rouge
 * pulsant, tic-tac sonore sur les dernières secondes et buzzer à zéro.
 *
 * Le total n'est pas transmis par les plateaux : on le déduit de la plus
 * grande valeur vue depuis le dernier « rechargement » (le compteur qui
 * remonte = nouvelle question/phase).
 */
export function CountdownBadge({
    seconds,
    className,
    urgentAt = 5,
    sound = true,
}: {
    seconds: number | null;
    className?: string;
    urgentAt?: number;
    sound?: boolean;
}) {
    const total = useRef(0);
    const prev = useRef<number | null>(null);

    if (seconds !== null && (prev.current === null || seconds > prev.current)) {
        total.current = Math.max(seconds, 1);
    }

    useEffect(() => {
        const before = prev.current;
        prev.current = seconds;
        if (!sound || seconds === null || before === null || seconds >= before) return;
        if (seconds === 0 && before === 1) {
            play("timeUp");
            vibrate(200);
        } else if (seconds > 0 && seconds <= urgentAt) {
            play("tickUrgent");
            if (seconds <= 3) vibrate(30);
        } else if (seconds > 0 && seconds <= urgentAt * 2) {
            play("tick");
        }
    }, [seconds, sound, urgentAt]);

    if (seconds === null || seconds <= 0) return null;

    const level = seconds <= urgentAt ? "urgent" : seconds <= urgentAt * 2 ? "warn" : "ok";
    const ratio = total.current ? seconds / total.current : 1;

    return (
        <span className={`fxCountdown fxCountdown-${level}${className ? " " + className : ""}`} aria-live="off" aria-label={`${seconds} secondes restantes`}>
            <svg className="fxCountdownRing" viewBox="0 0 24 24" aria-hidden>
                <circle cx="12" cy="12" r={R} className="fxCountdownTrack" />
                <circle
                    cx="12"
                    cy="12"
                    r={R}
                    className="fxCountdownArc"
                    strokeDasharray={C}
                    strokeDashoffset={C * (1 - ratio)}
                />
            </svg>
            <span className="fxCountdownDigits">
                <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                        key={seconds}
                        initial={{ y: -14, opacity: 0, scale: 1.4 }}
                        animate={{ y: 0, opacity: 1, scale: 1 }}
                        exit={{ y: 12, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 500, damping: 28 }}
                    >
                        {seconds}
                    </motion.span>
                </AnimatePresence>
                <span className="fxCountdownUnit">s</span>
            </span>
        </span>
    );
}
