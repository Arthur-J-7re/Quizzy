import { useEffect, useRef, useState } from "react";
import { animate } from "framer-motion";
import { reducedMotion } from "./celebrate";

/**
 * Nombre qui défile de son ancienne valeur vers la nouvelle (scores,
 * points gagnés). Au premier rendu, part de `from` (0 par défaut) pour
 * l'effet « compteur qui grimpe ».
 */
export function AnimatedNumber({
    value,
    from = 0,
    duration = 0.8,
    delay = 0,
    className,
    prefix = "",
    suffix = "",
}: {
    value: number;
    from?: number;
    duration?: number;
    delay?: number;
    className?: string;
    prefix?: string;
    suffix?: string;
}) {
    const [display, setDisplay] = useState(reducedMotion() ? value : from);
    const current = useRef(display);
    const [bump, setBump] = useState(0);

    useEffect(() => {
        if (reducedMotion()) {
            setDisplay(value);
            current.current = value;
            return;
        }
        const controls = animate(current.current, value, {
            duration,
            delay,
            ease: [0.16, 1, 0.3, 1],
            onUpdate: (v) => {
                current.current = v;
                setDisplay(v);
            },
            onComplete: () => setBump((b) => b + 1),
        });
        return () => controls.stop();
    }, [value, duration, delay]);

    return (
        <span key={bump} className={`fxNumber${bump ? " fxNumberBump" : ""}${className ? " " + className : ""}`}>
            {prefix}
            {Math.round(display)}
            {suffix}
        </span>
    );
}
