import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { AnimatedNumber } from "../../fx/AnimatedNumber";
import { PlayerTag } from "./gamePlayers";
import "./GameUI.css";

export interface ScoreEntry {
    name: string;
    /** Nombre (animé) ou contenu libre (vies, statut…). */
    value: number | ReactNode;
    /** Joueur grisé (éliminé, hors jeu…). */
    dim?: boolean;
    /** Mis en avant (joueur actif, qui a la main…). */
    highlight?: boolean;
    /** Couleur du joueur (anneau autour de l'avatar). */
    color?: string;
}

/**
 * Classement en direct : les lignes glissent quand l'ordre change, les
 * scores numériques défilent, médaille de couleur pour le trio de tête.
 * L'ordre est celui des `entries` (au plateau de trier).
 */
export function LiveScoreboard({
    title = "Classement",
    entries,
    username,
    suffix = " pts",
    numbered = true,
}: {
    title?: ReactNode;
    entries: ScoreEntry[];
    username: string;
    suffix?: string;
    numbered?: boolean;
}) {
    return (
        <aside className="gScoreboard">
            <h3>{title}</h3>
            <ol>
                {entries.map((e, i) => (
                    <motion.li
                        layout
                        transition={{ type: "spring", stiffness: 500, damping: 38 }}
                        key={e.name}
                        className={`gScoreRow${e.name === username ? " me" : ""}${e.dim ? " dim" : ""}${e.highlight ? " highlight" : ""}`}
                    >
                        {numbered && <span className={`gScoreRank r${i + 1}`}>{i + 1}</span>}
                        <PlayerTag name={e.name} size={28} you={e.name === username} ring={e.color} />
                        <span className="gScoreValue">
                            {typeof e.value === "number" ? <AnimatedNumber value={e.value} from={e.value} suffix={suffix} /> : e.value}
                        </span>
                    </motion.li>
                ))}
            </ol>
        </aside>
    );
}
