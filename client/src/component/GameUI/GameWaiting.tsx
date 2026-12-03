import type { ReactNode } from "react";
import { PlayerAvatar } from "./gamePlayers";
import "./GameUI.css";

/**
 * État d'attente animé (avant le lancement, entre deux questions, réponse
 * envoyée…) : l'avatar du joueur qui patiente, un titre et des points qui
 * sautillent. `tone` : couleur de l'encadré (succès = réponse verrouillée).
 */
export function GameWaiting({
    username,
    title,
    hint,
    tone = "neutral",
    compact = false,
    children,
}: {
    username?: string;
    title: ReactNode;
    hint?: ReactNode;
    tone?: "neutral" | "success" | "danger";
    compact?: boolean;
    children?: ReactNode;
}) {
    return (
        <div className={`gWaiting gWaiting-${tone}${compact ? " compact" : ""}`} role="status">
            {username !== undefined && (
                <PlayerAvatar name={username} size={compact ? 56 : 84} bounce />
            )}
            <div className="gWaitingText">
                <strong>
                    {title}
                    <span className="gDots" aria-hidden><i /><i /><i /></span>
                </strong>
                {hint && <span>{hint}</span>}
            </div>
            {children}
        </div>
    );
}
