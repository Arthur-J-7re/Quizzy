import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import "./FinalRanking.css";

import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
import FastForwardRounded from "@mui/icons-material/FastForwardRounded";
import { AnimatedNumber } from "../../fx/AnimatedNumber";
import { play } from "../../fx/sound";
import { burst, cannons, fireworks, reducedMotion, vibrate } from "../../fx/celebrate";
import { useHotkey } from "../../fx/hooks";
import { Avatar } from "../Avatar/Avatar";
import { useGamePlayers } from "../GameUI/gamePlayers";

export interface FinalRankingEntry {
    rank: number;
    name: string;
    score: number;
    color?: string;
}

/** Or, argent, bronze. */
const MEDAL_COLORS = ["#eab308", "#94a3b8", "#b45309"];

/**
 * Étapes de la cérémonie :
 * - `intro` : « Les résultats sont tombés… » sur une montée sonore ;
 * - `rest` : les places 4+ se dévoilent du dernier au 4ᵉ ;
 * - `third` : roulement de tambour, puis la 3ᵉ marche ;
 * - `finale` : les deux finalistes face à face, le projecteur hésite entre
 *   eux (cœur qui bat, roulement qui accélère)… ;
 * - `done` : coup de cymbale, le vainqueur monte sur la 1ʳᵉ marche, confettis.
 */
type Phase = "intro" | "rest" | "third" | "finale" | "done";

const ordinal = (n: number) => (n === 1 ? "1ʳᵉ" : `${n}ᵉ`);

/**
 * Classement final partagé par tous les modes de jeu (Points/List/BR/Timer/
 * Grid/PickBan/Duel/9 points/Joker) et par la fin d'émission. `renderScore`/
 * `renderBadge` permettent aux modes dont le score n'est pas un nombre de
 * points classique (BR, Duel) de personnaliser l'affichage.
 *
 * Mise en scène façon remise de prix TV (~10 s), passable avec le bouton
 * « Passer » ou `Espace`/`Entrée`. Sans `celebrate`, ou si l'utilisateur
 * préfère réduire les animations, le classement s'affiche directement.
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
    /** Sons, confettis et mise en scène (désactivable pour un affichage secondaire). */
    celebrate?: boolean;
}) {
    const { avatars } = useGamePlayers();
    const sorted = useMemo(() => [...ranking].sort((a, b) => a.rank - b.rank), [ranking]);
    const [first, second, third] = sorted;
    const rest = sorted.slice(3);
    const total = sorted.length;
    const me = sorted.find((e) => currentUsername && e.name === currentUsername);
    const isMe = (e?: FinalRankingEntry) => Boolean(e && currentUsername && e.name === currentUsername);

    // Écart serré en tête : on le souligne (seulement pour un vrai score en points).
    const gap = first && second ? first.score - second.score : null;
    const photoFinish = !renderScore && gap !== null && gap >= 0 && gap <= Math.max(1, Math.abs(first.score) * 0.1);

    const cinematic = celebrate && total >= 2 && !reducedMotion();
    const [phase, setPhase] = useState<Phase>(cinematic ? "intro" : "done");
    const [restShown, setRestShown] = useState(cinematic ? 0 : rest.length);
    const [thirdShown, setThirdShown] = useState(!cinematic);
    const [spot, setSpot] = useState(0);
    const [caption, setCaption] = useState("");
    const timers = useRef<number[]>([]);
    const celebrated = useRef(false);

    const finalCelebration = () => {
        if (celebrated.current || !celebrate) return;
        celebrated.current = true;
        const myRank = me?.rank;
        if (myRank === 1) {
            play("victory");
            vibrate([60, 40, 60, 40, 200]);
            fireworks(3200);
        } else if (myRank && myRank <= 3) {
            play("fanfare");
            vibrate([40, 30, 80]);
            cannons(1600);
        } else {
            play("fanfare");
            burst({ x: 0.5, y: 0.35 }, 1.3);
            window.setTimeout(() => burst({ x: 0.3, y: 0.4 }, 0.8), 250);
            window.setTimeout(() => burst({ x: 0.7, y: 0.4 }, 0.8), 450);
        }
    };

    const clearTimers = () => {
        timers.current.forEach((t) => window.clearTimeout(t));
        timers.current = [];
    };

    const reveal = () => {
        clearTimers();
        setRestShown(rest.length);
        setThirdShown(true);
        setSpot(0);
        setCaption("");
        setPhase("done");
        if (cinematic) play("crash");
        finalCelebration();
    };

    useEffect(() => {
        if (!cinematic) {
            const t = window.setTimeout(finalCelebration, 300);
            return () => window.clearTimeout(t);
        }
        const at = (s: number, fn: () => void) => timers.current.push(window.setTimeout(fn, s * 1000));
        let t = 0;

        at(0, () => {
            setCaption("Les résultats sont tombés…");
            play("riser", { duration: 1.4 });
        });
        t = 1.7;

        if (rest.length) {
            const step = Math.min(0.6, 3.2 / rest.length);
            at(t, () => {
                setPhase("rest");
                setCaption(rest.length > 1 ? "Ils ont tout donné…" : "Au pied du podium…");
            });
            rest.forEach((_, i) =>
                at(t + 0.3 + i * step, () => {
                    setRestShown(i + 1);
                    play("pop", { pitch: 0.7 + (i / Math.max(rest.length, 1)) * 0.5, volume: 0.7 });
                })
            );
            t += 0.3 + rest.length * step + 0.7;
        }

        if (third) {
            at(t, () => {
                setPhase("third");
                setCaption("Sur la troisième marche du podium…");
                play("drumroll", { duration: 1.5 });
            });
            at(t + 1.6, () => {
                setThirdShown(true);
                play("impact");
                if (isMe(third)) vibrate([40, 30, 60]);
            });
            t += 2.7;
        }

        // Finale : le projecteur hésite entre les deux premiers, de plus en plus vite.
        const finale = t;
        at(finale, () => {
            setPhase("finale");
            setCaption(photoFinish ? "C'est très, très serré…" : "Et la victoire revient à…");
        });
        [0.2, 1.0, 1.7, 2.3, 2.8, 3.2, 3.5].forEach((d) => at(finale + d, () => play("heartbeat", { volume: 0.9 })));
        at(finale + 0.9, () => play("drumroll", { duration: 2.9 }));
        let s = finale + 0.4;
        let d = 0.55;
        let k = 1;
        while (s < finale + 3.6) {
            const idx = k % 2;
            at(s, () => {
                setSpot(idx);
                play("tick", { volume: 0.6 });
            });
            s += d;
            d = Math.max(0.11, d * 0.84);
            k++;
        }
        at(finale + 3.75, () => setSpot(0));
        at(finale + 4.1, reveal);

        return clearTimers;
        // Une seule cérémonie par affichage du classement.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useHotkey([" ", "Enter"], (e) => {
        e.preventDefault();
        reveal();
    }, { enabled: phase !== "done" });

    const score = (entry: FinalRankingEntry, delay = 0) =>
        renderScore ? renderScore(entry) : <AnimatedNumber value={entry.score} suffix=" pts" duration={1} delay={delay} />;

    const done = phase === "done";
    const podiumRevealed = (rank: number) => (rank === 3 ? thirdShown : done);

    const podiumStep = (entry: FinalRankingEntry | undefined, rank: number) => {
        if (!entry) return null;
        const shown = podiumRevealed(rank);
        const you = isMe(entry);
        return (
            <div
                key={rank}
                className={`finalRankingPodiumStep finalRankingPodiumStep${rank}${you && shown ? " finalRankingPodiumStepYou" : ""}${shown ? " revealed" : " hidden"}`}
            >
                <AnimatePresence mode="wait">
                    {shown ? (
                        <motion.div
                            key="who"
                            className="frWho"
                            initial={{ opacity: 0, y: 30, scale: 0.6 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{ type: "spring", stiffness: rank === 1 ? 240 : 340, damping: rank === 1 ? 11 : 18 }}
                        >
                            <motion.span
                                className="finalRankingPodiumMedal"
                                initial={{ rotate: -40, scale: 0 }}
                                animate={{ rotate: 0, scale: 1 }}
                                transition={{ type: "spring", stiffness: 500, damping: 12, delay: 0.25 }}
                            >
                                <EmojiEventsRounded fontSize="inherit" style={{ color: MEDAL_COLORS[rank - 1] }} />
                            </motion.span>
                            <Avatar
                                config={avatars[entry.name]}
                                name={getDisplayName(entry.name)}
                                size={rank === 1 ? 92 : 66}
                                ring={entry.color ?? (rank === 1 ? "#facc15" : undefined)}
                                bounce
                            />
                            <span className="finalRankingPodiumName">
                                {getDisplayName(entry.name)}
                                {you && <span className="finalRankingYouPill">Toi</span>}
                            </span>
                            {renderBadge?.(entry)}
                            <span className="finalRankingPodiumScore">{score(entry, 0.2)}</span>
                            {rank === 1 && photoFinish && gap !== null && (
                                <motion.span
                                    className="frPhotoFinish"
                                    initial={{ scale: 0, rotate: -12 }}
                                    animate={{ scale: 1, rotate: -4 }}
                                    transition={{ type: "spring", stiffness: 500, damping: 14, delay: 0.9 }}
                                >
                                    {gap === 0 ? "Ex æquo au score !" : `À ${gap} pt${gap > 1 ? "s" : ""} près !`}
                                </motion.span>
                            )}
                        </motion.div>
                    ) : (
                        <motion.div key="mystery" className="frWho frMystery" exit={{ opacity: 0, scale: 0.6 }}>
                            <span className={`frMysteryAvatar${phase === "third" && rank === 3 ? " pulsing" : ""}`} style={{ width: rank === 1 ? 92 : 66, height: rank === 1 ? 92 : 66 }}>
                                ?
                            </span>
                            <span className="finalRankingPodiumName">???</span>
                        </motion.div>
                    )}
                </AnimatePresence>
                <span className="finalRankingPlinth" aria-hidden>
                    {rank}
                </span>
            </div>
        );
    };

    // Les lignes du reste se dévoilent du bas vers le haut.
    const restRevealed = (i: number) => i >= rest.length - restShown;

    const renderRow = (entry: FinalRankingEntry, shown: boolean) => {
        const you = isMe(entry);
        return (
            <li
                key={entry.name}
                className={`finalRankingRow${you && shown ? " finalRankingRowYou" : ""}${shown ? " revealed" : " hidden"}`}
            >
                <span className="finalRankingRank">{entry.rank}</span>
                {shown ? (
                    <>
                        <Avatar config={avatars[entry.name]} name={getDisplayName(entry.name)} size={34} ring={entry.color} />
                        <span className="finalRankingName">{getDisplayName(entry.name)}</span>
                        {you && <span className="finalRankingYouPill">Toi</span>}
                        {renderBadge?.(entry)}
                        <span className="finalRankingScore">{score(entry, 0.1)}</span>
                    </>
                ) : (
                    <>
                        <span className="frMysteryAvatar small">?</span>
                        <span className="finalRankingName frMysteryText">• • •</span>
                    </>
                )}
            </li>
        );
    };

    const myLine = () => {
        if (!me) return null;
        if (me.rank === 1) return <><strong>Victoire !</strong> Personne n'a pu t'arrêter.</>;
        if (me.rank <= 3) return <><strong>Sur le podium !</strong> {ordinal(me.rank)} place sur {total}.</>;
        const podiumScore = third?.score;
        const behind = !renderScore && podiumScore !== undefined ? podiumScore - me.score : null;
        return (
            <>
                Tu termines <strong>{ordinal(me.rank)}</strong> sur {total}
                {behind !== null && behind > 0 ? <> · à {behind} pt{behind > 1 ? "s" : ""} du podium</> : null}.
            </>
        );
    };

    return (
        <div className={`finalRanking frStage frPhase-${phase}${className ? " " + className : ""}`}>
            <span className="frBeam frBeamLeft" aria-hidden />
            <span className="frBeam frBeamRight" aria-hidden />

            {!done && (
                <button type="button" className="frSkip" onClick={reveal} data-sfx="off">
                    Passer <FastForwardRounded fontSize="small" /> <kbd className="fxKbd">Espace</kbd>
                </button>
            )}

            <motion.h2
                className="finalRankingTitle"
                initial={{ opacity: 0, y: -12, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 400, damping: 20 }}
            >
                {title}
            </motion.h2>

            <div className="frCaptionSlot" aria-live="polite">
                <AnimatePresence mode="wait">
                    {caption && (
                        <motion.p
                            key={caption}
                            className="frCaption"
                            initial={{ opacity: 0, y: 10, letterSpacing: "0.3em" }}
                            animate={{ opacity: 1, y: 0, letterSpacing: "0.02em" }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={{ duration: 0.45 }}
                        >
                            {caption}
                        </motion.p>
                    )}
                </AnimatePresence>
            </div>

            <AnimatePresence>
                {phase === "finale" && first && second && (
                    <motion.div
                        className="frFinale"
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 1.2 }}
                        transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    >
                        {/* Ordre d'affichage fixe (alphabétique) pour ne rien trahir. */}
                        {[first, second]
                            .map((entry, idx) => ({ entry, idx }))
                            .sort((a, b) => a.entry.name.localeCompare(b.entry.name))
                            .map(({ entry, idx }) => (
                                <div key={entry.name} className={`frFinalist${spot === idx ? " lit" : ""}`}>
                                    <Avatar config={avatars[entry.name]} name={getDisplayName(entry.name)} size={104} ring={entry.color} />
                                    <span className="frFinalistName">
                                        {getDisplayName(entry.name)}
                                        {isMe(entry) && <span className="finalRankingYouPill">Toi</span>}
                                    </span>
                                </div>
                            ))}
                        <span className="frFinaleVs" aria-hidden>?</span>
                    </motion.div>
                )}
            </AnimatePresence>

            {total >= 3 ? (
                <div className="finalRankingPodium">
                    {podiumStep(second, 2)}
                    {podiumStep(first, 1)}
                    {podiumStep(third, 3)}
                </div>
            ) : total === 2 ? (
                <div className="finalRankingPodium duo">
                    {podiumStep(second, 2)}
                    {podiumStep(first, 1)}
                </div>
            ) : null}

            {rest.length > 0 && <ol className="finalRankingList">{rest.map((e, i) => renderRow(e, restRevealed(i)))}</ol>}
            {total === 1 && first && (
                <ol className="finalRankingList">{renderRow(first, true)}</ol>
            )}

            <AnimatePresence>
                {done && me && (
                    <motion.p
                        className={`frYou${me.rank === 1 ? " gold" : me.rank <= 3 ? " podium" : ""}`}
                        initial={{ opacity: 0, y: 16, scale: 0.9 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ type: "spring", stiffness: 380, damping: 18, delay: 0.8 }}
                    >
                        {myLine()}
                    </motion.p>
                )}
            </AnimatePresence>
        </div>
    );
}
