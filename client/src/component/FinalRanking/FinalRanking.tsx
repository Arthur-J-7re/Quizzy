import { useEffect, type CSSProperties, type ReactNode } from "react";
import { motion } from "framer-motion";
import "./FinalRanking.css";

import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
import { AnimatedNumber } from "../../fx/AnimatedNumber";
import { play } from "../../fx/sound";
import { burst, cannons, fireworks, vibrate } from "../../fx/celebrate";

export interface FinalRankingEntry {
    rank: number;
    name: string;
    score: number;
    color?: string;
}

/** Or, argent, bronze. */
const MEDAL_COLORS = ["#eab308", "#94a3b8", "#b45309"];

/** Ordre de révélation du podium : 3e, puis 2e, puis le vainqueur (en secondes). */
const REVEAL_DELAY: Record<number, number> = { 3: 0.35, 2: 1.0, 1: 1.8 };
const PODIUM_DONE = 2.4;

/**
 * Classement final partagé par tous les modes de jeu (Points/List/BR/Timer/
 * Grid/PickBan/Duel) : podium pour le trio de tête, liste compacte pour le
 * reste. `renderScore`/`renderBadge` permettent aux modes dont le score n'est
 * pas un nombre de points classique (ex: BR n'a qu'un indicateur de survie,
 * Duel qu'un statut victoire/défaite) de personnaliser l'affichage sans
 * dupliquer la mise en page.
 *
 * Mise en scène : le podium se dévoile du 3e au 1er, les scores défilent,
 * puis fanfare + confettis (feu d'artifice si le joueur courant gagne).
 */
export default function FinalRanking({
    ranking,
    title = "Classement final",
    currentUsername,
    getDisplayName = (name: string) => name,
    renderScore,
    renderBadge,
    className,
    celebrate = true,
}: {
    ranking: FinalRankingEntry[];
    title?: string;
    currentUsername?: string;
    getDisplayName?: (name: string) => string;
    renderScore?: (entry: FinalRankingEntry) => ReactNode;
    renderBadge?: (entry: FinalRankingEntry) => ReactNode;
    className?: string;
    /** Sons et confettis (désactivable pour un affichage secondaire). */
    celebrate?: boolean;
}) {
    const podium = ranking.length >= 3 ? ranking.slice(0, 3) : [];
    const rest = ranking.slice(podium.length);
    const podiumByPosition = [podium[1], podium[0], podium[2]];
    const myRank = ranking.find((e) => currentUsername && e.name === currentUsername)?.rank;

    const score = (entry: FinalRankingEntry, delay = 0) =>
        renderScore ? renderScore(entry) : <AnimatedNumber value={entry.score} suffix=" pts" duration={1} delay={delay} />;

    useEffect(() => {
        if (!celebrate) return;
        const timers: number[] = [];
        const at = (s: number, fn: () => void) => timers.push(window.setTimeout(fn, s * 1000));
        const winnerAt = podium.length ? REVEAL_DELAY[1] : 0.3;

        if (podium.length) {
            at(REVEAL_DELAY[3], () => play("pop"));
            at(REVEAL_DELAY[2], () => play("pop", { pitch: 1.25 }));
        }
        at(winnerAt, () => {
            if (myRank === 1) {
                play("victory");
                vibrate([60, 40, 60, 40, 200]);
                fireworks();
            } else if (myRank && myRank <= 3) {
                play("fanfare");
                vibrate([40, 30, 80]);
                cannons(1400);
            } else {
                play("fanfare");
                burst({ x: 0.5, y: 0.4 }, 1);
            }
        });
        return () => timers.forEach((t) => window.clearTimeout(t));
        // Une seule célébration par affichage du classement.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const renderRow = (entry: FinalRankingEntry, i: number) => {
        const isYou = !!currentUsername && entry.name === currentUsername;
        return (
            <li
                key={entry.name}
                className={isYou ? "finalRankingRow finalRankingRowYou" : "finalRankingRow"}
                style={{ "--i": i } as CSSProperties}
            >
                <span className="finalRankingRank">{entry.rank}</span>
                {entry.color && <span className="finalRankingDot" style={{ backgroundColor: entry.color }} />}
                <span className="finalRankingName">{getDisplayName(entry.name)}</span>
                {isYou && <span className="finalRankingYouPill">Vous</span>}
                {renderBadge?.(entry)}
                <span className="finalRankingScore">{score(entry, podium.length ? PODIUM_DONE : 0.2)}</span>
            </li>
        );
    };

    return (
        <div className={className ? `finalRanking ${className}` : "finalRanking"}>
            <motion.h2
                className="finalRankingTitle"
                initial={{ opacity: 0, y: -12, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 400, damping: 20 }}
            >
                {title}
            </motion.h2>

            {podium.length > 0 && (
                <div className="finalRankingPodium">
                    {podiumByPosition.map((entry) =>
                        entry ? (
                            <motion.div
                                key={entry.name}
                                className={`finalRankingPodiumStep finalRankingPodiumStep${entry.rank}${
                                    currentUsername && entry.name === currentUsername ? " finalRankingPodiumStepYou" : ""
                                }`}
                                initial={{ opacity: 0, y: 40, scale: 0.85 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                transition={{
                                    type: "spring",
                                    stiffness: entry.rank === 1 ? 260 : 340,
                                    damping: entry.rank === 1 ? 12 : 20,
                                    delay: REVEAL_DELAY[entry.rank] ?? 0,
                                }}
                            >
                                <motion.span
                                    className="finalRankingPodiumMedal"
                                    initial={{ rotate: -30, scale: 0 }}
                                    animate={{ rotate: 0, scale: 1 }}
                                    transition={{ type: "spring", stiffness: 500, damping: 12, delay: (REVEAL_DELAY[entry.rank] ?? 0) + 0.2 }}
                                >
                                    <EmojiEventsRounded fontSize="inherit" style={{ color: MEDAL_COLORS[entry.rank - 1] }} />
                                </motion.span>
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
                                <span className="finalRankingPodiumScore">{score(entry, (REVEAL_DELAY[entry.rank] ?? 0) + 0.2)}</span>
                                <span className="finalRankingPlinth" aria-hidden>
                                    {entry.rank}
                                </span>
                            </motion.div>
                        ) : null
                    )}
                </div>
            )}

            {rest.length > 0 && (
                <ol className="finalRankingList fxStagger" style={{ "--stagger-base": `${PODIUM_DONE}s` } as CSSProperties}>
                    {rest.map(renderRow)}
                </ol>
            )}
            {podium.length === 0 && <ol className="finalRankingList fxStagger">{ranking.map(renderRow)}</ol>}
        </div>
    );
}
