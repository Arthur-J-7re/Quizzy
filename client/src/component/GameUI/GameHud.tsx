import type { CSSProperties, ReactNode } from "react";
import { CountdownBadge } from "../../fx/CountdownBadge";
import { MODE_ART } from "./ModeArt";
import "./GameUI.css";

/**
 * Bandeau du haut de chaque plateau : illustration et nom du jeu, où l'on en
 * est (« Question 3 / 10 » + barre de progression) et compte à rebours.
 * `progress` absent : pas de barre (jeux sans nombre de manches fixe).
 */
export function GameHud({
    mode,
    title,
    subtitle,
    progress,
    countdown = null,
    countdownSound = true,
    right,
}: {
    mode: string;
    title: string;
    subtitle?: ReactNode;
    progress?: { index: number; total: number };
    countdown?: number | null;
    /**
     * Tic-tac et buzzer du chrono : seulement pour qui doit encore agir. Un
     * joueur qui a déjà répondu entendait sinon le buzzer « temps écoulé »
     * (le serveur attend la fin du temps avant le résultat), comme une faute.
     */
    countdownSound?: boolean;
    right?: ReactNode;
}) {
    const Art = MODE_ART[mode];
    const total = progress?.total ?? 0;
    const done = progress ? Math.min(progress.index, total) : 0;
    const segmented = total > 0 && total <= 20;

    return (
        <header className="gHud">
            <div className="gHudTitle">
                {Art && <span className="gHudArt"><Art /></span>}
                <div>
                    <strong>{title}</strong>
                    {subtitle && <span className="gHudSubtitle">{subtitle}</span>}
                </div>
            </div>

            {progress && total > 0 && (
                <div className="gHudProgress" aria-label={`Question ${Math.min(done + 1, total)} sur ${total}`}>
                    {segmented ? (
                        <div className="gHudSegments" style={{ "--n": total } as CSSProperties}>
                            {Array.from({ length: total }, (_, i) => (
                                <span key={i} className={i < done ? "done" : i === done ? "current" : ""} />
                            ))}
                        </div>
                    ) : (
                        <div className="gHudBar">
                            <span style={{ width: `${(done / total) * 100}%` }} />
                        </div>
                    )}
                </div>
            )}

            <div className="gHudRight">
                {right}
                <CountdownBadge seconds={countdown} className="gHudCountdown" sound={countdownSound} />
            </div>
        </header>
    );
}
