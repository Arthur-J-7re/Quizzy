import type { CSSProperties, ReactNode } from "react";
import type { Question } from "shared-types";
import CheckRounded from "@mui/icons-material/CheckRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import RemoveRounded from "@mui/icons-material/RemoveRounded";
import { PlayerTag } from "./gamePlayers";
import { correctAnswerText } from "./correctAnswer";
import "./GameUI.css";

export interface RevealRow {
    player: string;
    /** Réponse donnée, déjà mise en forme ("" = pas de réponse). */
    given: string;
    correct: boolean;
    /** Pastille à droite (« +3 pts », « −1 vie »…). */
    badge?: ReactNode;
    /** Action à droite (correction d'arbitre…). */
    action?: ReactNode;
}

/**
 * Révélation d'une question : intitulé, bonne réponse mise en avant, puis
 * chaque joueur avec sa réponse, en cascade (les bonnes réponses d'abord,
 * puis les erreurs, puis les absences).
 */
export function ResultReveal({
    question,
    rows,
    username,
    title,
}: {
    question?: Question | null;
    rows: RevealRow[];
    username: string;
    title?: ReactNode;
}) {
    const answer = correctAnswerText(question);
    const rank = (r: RevealRow) => (r.correct ? 0 : r.given ? 1 : 2);
    const sorted = [...rows].sort((a, b) => rank(a) - rank(b));
    const goodCount = rows.filter((r) => r.correct).length;

    return (
        <section className="gReveal">
            <header className="gRevealHead">
                <span className="gRevealKicker">
                    {goodCount === 0 ? "Personne n'a trouvé !" : `${goodCount} bonne${goodCount > 1 ? "s" : ""} réponse${goodCount > 1 ? "s" : ""}`}
                </span>
                <h3>{title ?? question?.title}</h3>
                {answer && (
                    <span className="gRevealAnswer">
                        <CheckRounded fontSize="small" /> {answer}
                    </span>
                )}
            </header>
            <ul className="gRevealList fxStagger">
                {sorted.map((r, i) => {
                    const state = r.correct ? "ok" : r.given ? "ko" : "none";
                    return (
                        <li key={r.player} className={`gRevealRow ${state}${r.player === username ? " me" : ""}`} style={{ "--i": i } as CSSProperties}>
                            <span className="gRevealIcon" aria-hidden>
                                {state === "ok" ? <CheckRounded fontSize="inherit" /> : state === "ko" ? <CloseRounded fontSize="inherit" /> : <RemoveRounded fontSize="inherit" />}
                            </span>
                            <PlayerTag name={r.player} size={30} you={r.player === username} />
                            <span className="gRevealGiven">{r.given || "Pas de réponse"}</span>
                            {r.badge && <span className="gRevealBadge">{r.badge}</span>}
                            {r.action}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
