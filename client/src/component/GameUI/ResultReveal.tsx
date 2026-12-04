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

type RowState = "ok" | "ko" | "none";
const stateOf = (r: RevealRow): RowState => (r.correct ? "ok" : r.given ? "ko" : "none");

const STATE_ICON: Record<RowState, ReactNode> = {
    ok: <CheckRounded fontSize="inherit" />,
    ko: <CloseRounded fontSize="inherit" />,
    none: <RemoveRounded fontSize="inherit" />,
};

const MINE_LABEL: Record<RowState, string> = {
    ok: "Bien joué !",
    ko: "Raté…",
    none: "Pas de réponse",
};

/**
 * Révélation d'une question, en un seul bloc :
 * 1. l'intitulé ;
 * 2. la bonne réponse, en grand ;
 * 3. le verdict du joueur courant (sa réponse, ses points) ;
 * 4. les autres joueurs, justes d'abord, puis faux, puis absents ;
 * 5. `next` : l'attente de la question suivante, intégrée en pied de carte
 *    (avant, un second bloc « Question suivante » doublonnait celui-ci).
 *
 * `showQuestion={false}` : la question est déjà remontrée au-dessus, cases
 * colorées (AnswerReveal) ; on n'en répète ni l'intitulé ni la bonne réponse.
 */
export function ResultReveal({
    question,
    rows,
    username,
    title,
    next,
    showQuestion = true,
}: {
    question?: Question | null;
    rows: RevealRow[];
    username: string;
    title?: ReactNode;
    /** Texte d'attente de la suite (« Question suivante », « Le présentateur prépare la suite »…). */
    next?: ReactNode;
    showQuestion?: boolean;
}) {
    const answer = showQuestion ? correctAnswerText(question) : "";
    const mine = rows.find((r) => r.player === username);
    const mineState = mine ? stateOf(mine) : null;
    const rank = (r: RevealRow) => ({ ok: 0, ko: 1, none: 2 })[stateOf(r)];
    const others = rows.filter((r) => r !== mine).sort((a, b) => rank(a) - rank(b));
    const goodCount = rows.filter((r) => r.correct).length;

    return (
        <section className={`gReveal${mineState ? ` mine-${mineState}` : ""}`}>
            <header className="gRevealHead">
                <span className="gRevealKicker">
                    {rows.length === 1
                        ? rows[0].correct ? "Bonne réponse" : "Mauvaise réponse"
                        : goodCount === 0
                            ? "Personne n'a trouvé !"
                            : `${goodCount} bonne${goodCount > 1 ? "s" : ""} réponse${goodCount > 1 ? "s" : ""} sur ${rows.length}`}
                </span>
                {showQuestion && <h3>{title ?? question?.title}</h3>}
            </header>

            {answer && (
                <div className="gRevealHero">
                    <span className="gRevealHeroLabel">La bonne réponse</span>
                    <strong className="gRevealHeroText">
                        <CheckRounded fontSize="inherit" /> {answer}
                    </strong>
                </div>
            )}

            {mine && mineState && (
                <div className={`gRevealMine ${mineState}`}>
                    <span className="gRevealMineIcon" aria-hidden>{STATE_ICON[mineState]}</span>
                    <span className="gRevealMineText">
                        <strong>{MINE_LABEL[mineState]}</strong>
                        {mineState === "ko" && showQuestion && <span>Tu as répondu « {mine.given} »</span>}
                    </span>
                    {mine.badge && <span className="gRevealBadge">{mine.badge}</span>}
                    {mine.action}
                </div>
            )}

            {others.length > 0 && (
                <ul className="gRevealList fxStagger">
                    {others.map((r, i) => {
                        const state = stateOf(r);
                        return (
                            <li key={r.player} className={`gRevealRow ${state}`} style={{ "--i": i } as CSSProperties}>
                                <span className="gRevealIcon" aria-hidden>{STATE_ICON[state]}</span>
                                <PlayerTag name={r.player} size={30} />
                                <span className="gRevealGiven">{r.given || "Pas de réponse"}</span>
                                {r.badge && <span className="gRevealBadge">{r.badge}</span>}
                                {r.action}
                            </li>
                        );
                    })}
                </ul>
            )}

            {next && (
                <footer className="gRevealNext" role="status">
                    <span className="gRevealNextBar" aria-hidden />
                    <span>
                        {next}
                        <span className="gDots" aria-hidden><i /><i /><i /></span>
                    </span>
                </footer>
            )}
        </section>
    );
}
