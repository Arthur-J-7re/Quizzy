import type { ReactNode } from "react";
import "./FinalRanking.css";

import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
export interface FinalRankingEntry {
    rank: number;
    name: string;
    score: number;
    color?: string;
}

/** Or, argent, bronze. */
const MEDAL_COLORS = ["#eab308", "#94a3b8", "#b45309"];

/**
 * Classement final partagé par tous les modes de jeu (Points/List/BR/Timer/
 * Grid/PickBan/Duel) : podium pour le trio de tête, liste compacte pour le
 * reste. `renderScore`/`renderBadge` permettent aux modes dont le score n'est
 * pas un nombre de points classique (ex: BR n'a qu'un indicateur de survie,
 * Duel qu'un statut victoire/défaite) de personnaliser l'affichage sans
 * dupliquer la mise en page.
 */
export default function FinalRanking({
    ranking,
    title = "Classement final",
    currentUsername,
    getDisplayName = (name: string) => name,
    renderScore = (entry: FinalRankingEntry) => `${entry.score} pts`,
    renderBadge,
    className,
}: {
    ranking: FinalRankingEntry[];
    title?: string;
    currentUsername?: string;
    getDisplayName?: (name: string) => string;
    renderScore?: (entry: FinalRankingEntry) => ReactNode;
    renderBadge?: (entry: FinalRankingEntry) => ReactNode;
    className?: string;
}) {
    const podium = ranking.length >= 3 ? ranking.slice(0, 3) : [];
    const rest = ranking.slice(podium.length);
    const podiumByPosition = [podium[1], podium[0], podium[2]];

    const renderRow = (entry: FinalRankingEntry) => {
        const isYou = !!currentUsername && entry.name === currentUsername;
        return (
            <li key={entry.name} className={isYou ? "finalRankingRow finalRankingRowYou" : "finalRankingRow"}>
                <span className="finalRankingRank">{entry.rank}</span>
                {entry.color && <span className="finalRankingDot" style={{ backgroundColor: entry.color }} />}
                <span className="finalRankingName">{getDisplayName(entry.name)}</span>
                {isYou && <span className="finalRankingYouPill">Vous</span>}
                {renderBadge?.(entry)}
                <span className="finalRankingScore">{renderScore(entry)}</span>
            </li>
        );
    };

    return (
        <div className={className ? `finalRanking ${className}` : "finalRanking"}>
            <h2 className="finalRankingTitle">{title}</h2>

            {podium.length > 0 && (
                <div className="finalRankingPodium">
                    {podiumByPosition.map((entry) =>
                        entry ? (
                            <div
                                key={entry.name}
                                className={`finalRankingPodiumStep finalRankingPodiumStep${entry.rank}${
                                    currentUsername && entry.name === currentUsername ? " finalRankingPodiumStepYou" : ""
                                }`}
                            >
                                <span className="finalRankingPodiumMedal"><EmojiEventsRounded fontSize="inherit" style={{ color: MEDAL_COLORS[entry.rank - 1] }} /></span>
                                <span className="finalRankingPodiumName">
                                    {entry.color && (
                                        <span className="finalRankingDot" style={{ backgroundColor: entry.color }} />
                                    )}
                                    {getDisplayName(entry.name)}
                                    {currentUsername && entry.name === currentUsername && (
                                        <span className="finalRankingYouPill">Vous</span>
                                    )}
                                </span>
                                {renderBadge?.(entry)}
                                <span className="finalRankingPodiumScore">{renderScore(entry)}</span>
                            </div>
                        ) : null
                    )}
                </div>
            )}

            {rest.length > 0 && <ol className="finalRankingList">{rest.map(renderRow)}</ol>}
            {podium.length === 0 && <ol className="finalRankingList">{ranking.map(renderRow)}</ol>}
        </div>
    );
}
