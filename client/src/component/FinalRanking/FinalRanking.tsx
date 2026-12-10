import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import "./FinalRanking.css";

import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
import FastForwardRounded from "@mui/icons-material/FastForwardRounded";
import MeetingRoomRounded from "@mui/icons-material/MeetingRoomRounded";
import { AnimatedNumber } from "../../fx/AnimatedNumber";
import { play } from "../../fx/sound";
import { setCeremonyActive } from "../Achievements/achievementStore";
import { burst, cannons, fireworks, reducedMotion, vibrate } from "../../fx/celebrate";
import { useHotkey } from "../../fx/hooks";
import { PlayerAvatar } from "../GameUI/gamePlayers";

export interface FinalRankingEntry {
    rank: number;
    name: string;
    score: number;
    color?: string;
}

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

// ---------------------------------------------------------------- podium SVG

/** Repère du dessin (viewBox) : les positions HTML superposées en découlent. */
const VB_W = 600;
const VB_H = 380;
const FLOOR = 342;
/** Profondeur apparente du dessus des marches. */
const DEPTH = 26;

interface Block {
    rank: number;
    x0: number;
    x1: number;
    top: number;
    /** Côtés dont le dessus fuit vers le fond (perspective vers le centre). */
    slant: "left" | "right" | "both";
}

const LAYOUTS: Record<number, Block[]> = {
    1: [{ rank: 1, x0: 210, x1: 390, top: 170, slant: "both" }],
    2: [
        { rank: 2, x0: 120, x1: 300, top: 222, slant: "left" },
        { rank: 1, x0: 300, x1: 480, top: 170, slant: "right" },
    ],
    3: [
        { rank: 2, x0: 30, x1: 210, top: 222, slant: "left" },
        { rank: 1, x0: 210, x1: 390, top: 170, slant: "both" },
        { rank: 3, x0: 390, x1: 570, top: 262, slant: "right" },
    ],
};

/** Or, argent, bronze : face avant (dégradé), dessus, chiffre gravé. */
const METAL: Record<number, { from: string; to: string; top: string; edge: string; ink: string }> = {
    1: { from: "#fde047", to: "#ca8a04", top: "#fef9c3", edge: "#facc15", ink: "#713f12" },
    2: { from: "#e2e8f0", to: "#94a3b8", top: "#f8fafc", edge: "#cbd5e1", ink: "#334155" },
    3: { from: "#fdba74", to: "#c2410c", top: "#ffedd5", edge: "#fb923c", ink: "#7c2d12" },
};

function PodiumDrawing({ blocks, revealed }: { blocks: Block[]; revealed: (rank: number) => boolean }) {
    const k = 12;
    return (
        <svg className="frPodiumSvg" viewBox={`0 0 ${VB_W} ${VB_H}`} aria-hidden>
            <defs>
                {blocks.map((b) => (
                    <linearGradient key={b.rank} id={`frFront${b.rank}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor={METAL[b.rank].from} />
                        <stop offset="1" stopColor={METAL[b.rank].to} />
                    </linearGradient>
                ))}
                {/* Arrondi des arêtes verticales : bords plus sombres, centre éclairé. */}
                <linearGradient id="frShade" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#000" stopOpacity="0.16" />
                    <stop offset="0.18" stopColor="#000" stopOpacity="0" />
                    <stop offset="0.5" stopColor="#fff" stopOpacity="0.14" />
                    <stop offset="0.82" stopColor="#000" stopOpacity="0" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.18" />
                </linearGradient>
                <radialGradient id="frGlow" cx="0.5" cy="1" r="0.7">
                    <stop offset="0" stopColor="#facc15" stopOpacity="0.45" />
                    <stop offset="1" stopColor="#facc15" stopOpacity="0" />
                </radialGradient>
            </defs>

            {/* Halo derrière la 1ʳᵉ marche, une fois le vainqueur connu. */}
            {blocks.filter((b) => b.rank === 1).map((b) => (
                <ellipse
                    key="glow"
                    className={`frGlow${revealed(1) ? " on" : ""}`}
                    cx={(b.x0 + b.x1) / 2}
                    cy={b.top - DEPTH}
                    rx="190"
                    ry="150"
                    fill="url(#frGlow)"
                />
            ))}

            {/* Ombre au sol et socle commun. */}
            <ellipse cx={VB_W / 2} cy={FLOOR + 26} rx="300" ry="12" fill="#000" opacity="0.08" />
            <polygon
                points={`14,${FLOOR} ${VB_W - 14},${FLOOR} ${VB_W - 4},${FLOOR + 10} 4,${FLOOR + 10}`}
                fill="#d4d4d8"
            />
            <rect x="4" y={FLOOR + 10} width={VB_W - 8} height="12" rx="3" fill="#a1a1aa" />

            {blocks.map((b, i) => {
                const m = METAL[b.rank];
                const kl = b.slant === "left" || b.slant === "both" ? k : 0;
                const kr = b.slant === "right" || b.slant === "both" ? k : 0;
                const h = FLOOR - b.top;
                const shown = revealed(b.rank);
                return (
                    <g
                        key={b.rank}
                        className={`frBlock frBlock${b.rank}${shown ? " shown" : ""}`}
                        style={{ "--i": i } as CSSProperties}
                    >
                        {/* Dessus (vu légèrement d'en haut). */}
                        <polygon
                            points={`${b.x0},${b.top} ${b.x1},${b.top} ${b.x1 - kr},${b.top - DEPTH} ${b.x0 + kl},${b.top - DEPTH}`}
                            fill={m.top}
                        />
                        {/* Face avant. */}
                        <rect x={b.x0} y={b.top} width={b.x1 - b.x0} height={h} fill={`url(#frFront${b.rank})`} />
                        <rect x={b.x0} y={b.top} width={b.x1 - b.x0} height={h} fill="url(#frShade)" />
                        {/* Arête éclairée sous le dessus, plinthe sombre en bas. */}
                        <rect x={b.x0} y={b.top} width={b.x1 - b.x0} height="6" fill={m.edge} />
                        <rect x={b.x0} y={b.top + 6} width={b.x1 - b.x0} height="3" fill="#fff" opacity="0.35" />
                        <rect x={b.x0} y={FLOOR - 12} width={b.x1 - b.x0} height="12" fill="#000" opacity="0.12" />
                        {/* Séparation nette entre deux marches voisines. */}
                        <line x1={b.x0} y1={b.top} x2={b.x0} y2={FLOOR} stroke="#000" strokeOpacity="0.12" />
                        {/* Chiffre gravé : ombre claire décalée + chiffre foncé. */}
                        <text
                            className="frBlockNumber"
                            x={(b.x0 + b.x1) / 2 + 1.5}
                            y={FLOOR - 14 + 1.5}
                            fill="#fff"
                            opacity="0.45"
                            fontSize={Math.min(64, h * 0.38)}
                        >
                            {b.rank}
                        </text>
                        <text
                            className="frBlockNumber"
                            x={(b.x0 + b.x1) / 2}
                            y={FLOOR - 14}
                            fill={m.ink}
                            opacity="0.55"
                            fontSize={Math.min(64, h * 0.38)}
                        >
                            {b.rank}
                        </text>
                        {/* Voile tant que la place n'est pas révélée. */}
                        <rect className="frBlockVeil" x={b.x0} y={b.top - DEPTH} width={b.x1 - b.x0} height={h + DEPTH} fill="#27272a" />
                    </g>
                );
            })}
        </svg>
    );
}

/** Largeur rendue du podium : la taille des avatars posés dessus en dépend. */
function useWidth<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    const [width, setWidth] = useState(VB_W);
    useEffect(() => {
        const el = ref.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return [ref, width] as const;
}

// ---------------------------------------------------------------- composant

/**
 * Classement final partagé par tous les modes de jeu (Points/List/BR/Timer/
 * Grid/PickBan/Duel/9 points/Joker) et par la fin d'émission. `renderScore`/
 * `renderBadge` permettent aux modes dont le score n'est pas un nombre de
 * points classique (BR, Duel) de personnaliser l'affichage.
 *
 * Mise en scène façon remise de prix (~10 s) sur un vrai podium dessiné en
 * SVG (marches en perspective, chiffres gravés) : les avatars se posent sur
 * les marches à mesure qu'elles sont révélées. Passable avec « Passer » ou
 * `Espace`/`Entrée` ; sans `celebrate`, ou si l'utilisateur préfère réduire
 * les animations, le classement s'affiche directement. Animations limitées à
 * transform/opacity (pas de flou ni de filtre animé : ça saccadait).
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
    onContinue,
    continueLabel = "Revenir au salon",
    subtitle,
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
    /** Bouton affiché une fois la cérémonie finie (aussi sur `Entrée`). */
    onContinue?: () => void;
    continueLabel?: string;
    /** Ligne sous le titre (ex. « Victoire par abandon » d'un duel). */
    subtitle?: ReactNode;
}) {
    const sorted = useMemo(() => [...ranking].sort((a, b) => a.rank - b.rank), [ranking]);
    const [first, second, third] = sorted;
    const rest = sorted.slice(3);
    const total = sorted.length;
    const me = sorted.find((e) => currentUsername && e.name === currentUsername);
    const isMe = (e?: FinalRankingEntry) => Boolean(e && currentUsername && e.name === currentUsername);
    const byRank: Record<number, FinalRankingEntry | undefined> = { 1: first, 2: second, 3: third };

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
    const [podiumRef, podiumWidth] = useWidth<HTMLDivElement>();

    const finalCelebration = () => {
        if (celebrated.current || !celebrate) return;
        celebrated.current = true;
        const myRank = me?.rank;
        if (myRank === 1) {
            play("victory");
            vibrate([60, 40, 60, 40, 200]);
            fireworks(2600);
        } else if (myRank && myRank <= 3) {
            play("fanfare");
            vibrate([40, 30, 80]);
            cannons(1200);
        } else {
            play("fanfare");
            burst({ x: 0.5, y: 0.35 }, 1);
        }
    };

    // Pas d'annonce de succès pendant la mise en scène (« Passer » la fait aussi passer à « done »).
    // Sans cleanup sur [phase] : il rouvrirait la file entre deux phases.
    useEffect(() => setCeremonyActive(phase !== "done"), [phase]);
    useEffect(() => () => setCeremonyActive(false), []);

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
                setCaption("Sur la troisième marche…");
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
    // Entrée maintenue après « Passer » : la répétition ne doit pas enchaîner sur la sortie.
    useHotkey("Enter", (e) => {
        if (e.repeat) return;
        e.preventDefault();
        onContinue?.();
    }, { enabled: phase === "done" && Boolean(onContinue) });

    const score = (entry: FinalRankingEntry, delay = 0) =>
        renderScore ? renderScore(entry) : <AnimatedNumber value={entry.score} suffix=" pts" duration={1} delay={delay} />;

    const done = phase === "done";
    const podiumRevealed = (rank: number) => (rank === 3 ? thirdShown : done);
    const blocks = LAYOUTS[Math.min(total, 3)] ?? [];
    const scale = podiumWidth / VB_W;

    /** Joueur posé sur sa marche (avatar au-dessus, plaque nominative sur la face avant). */
    const standing = (b: Block) => {
        const entry = byRank[b.rank];
        if (!entry) return null;
        const shown = podiumRevealed(b.rank);
        const you = isMe(entry);
        const cx = ((b.x0 + b.x1) / 2 / VB_W) * 100;
        const size = Math.max(38, Math.round((b.rank === 1 ? 96 : 72) * scale));
        // Les pieds de l'avatar touchent le milieu du dessus de la marche.
        const feet = ((VB_H - (b.top - DEPTH / 2)) / VB_H) * 100;
        const plateTop = ((b.top + 10) / VB_H) * 100;
        return (
            <div key={b.rank} className={`frSlot frSlot${b.rank}${you && shown ? " you" : ""}`}>
                <div className="frStand" style={{ left: `${cx}%`, bottom: `${feet}%` }}>
                    <AnimatePresence mode="wait">
                        {shown ? (
                            <motion.div
                                key="who"
                                className="frStandWho"
                                initial={{ opacity: 0, y: -60, scale: 0.7 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                transition={{ type: "spring", stiffness: 420, damping: b.rank === 1 ? 13 : 18 }}
                            >
                                {b.rank === 1 && (
                                    <motion.span
                                        className="frCrown"
                                        initial={{ y: -30, opacity: 0, rotate: -25 }}
                                        animate={{ y: 0, opacity: 1, rotate: -8 }}
                                        transition={{ type: "spring", stiffness: 500, damping: 12, delay: 0.35 }}
                                    >
                                        <EmojiEventsRounded fontSize="inherit" />
                                    </motion.span>
                                )}
                                <PlayerAvatar name={entry.name} size={size} ring={entry.color} />
                                <span className="frStandShadow" aria-hidden />
                            </motion.div>
                        ) : (
                            <motion.span
                                key="mystery"
                                className={`frMysteryAvatar${phase === "third" && b.rank === 3 ? " pulsing" : ""}`}
                                style={{ width: size, height: size, fontSize: size * 0.45 }}
                                exit={{ opacity: 0, scale: 0.5 }}
                            >
                                ?
                            </motion.span>
                        )}
                    </AnimatePresence>
                </div>
                <div className="frPlate" style={{ left: `${cx}%`, top: `${plateTop}%`, width: `${((b.x1 - b.x0 - 18) / VB_W) * 100}%` }}>
                    {shown ? (
                        <>
                            <span className="frPlateName">
                                {getDisplayName(entry.name)}
                                {you && <span className="finalRankingYouPill">Toi</span>}
                            </span>
                            <span className="frPlateScore">{score(entry, 0.2)}</span>
                            {renderBadge?.(entry)}
                        </>
                    ) : (
                        <span className="frPlateName frMysteryText">? ? ?</span>
                    )}
                </div>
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
                        <PlayerAvatar name={entry.name} size={34} ring={entry.color} />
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
        <div className={`finalRanking frPhase-${phase}${className ? " " + className : ""}`}>
            {!done && (
                <button type="button" className="frSkip" onClick={reveal} data-sfx="off">
                    Passer <FastForwardRounded fontSize="small" /> <kbd className="fxKbd">Espace</kbd>
                </button>
            )}

            <h2 className="finalRankingTitle">{title}</h2>
            {subtitle && <p className="finalRankingSubtitle">{subtitle}</p>}

            <div className="frCaptionSlot" aria-live="polite">
                <AnimatePresence mode="wait">
                    {caption && (
                        <motion.p
                            key={caption}
                            className="frCaption"
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={{ duration: 0.3 }}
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
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 1.05 }}
                        transition={{ duration: 0.3 }}
                    >
                        {/* Ordre d'affichage fixe (alphabétique) pour ne rien trahir. */}
                        {[first, second]
                            .map((entry, idx) => ({ entry, idx }))
                            .sort((a, b) => a.entry.name.localeCompare(b.entry.name))
                            .map(({ entry, idx }) => (
                                <div key={entry.name} className={`frFinalist${spot === idx ? " lit" : ""}`}>
                                    <PlayerAvatar name={entry.name} size={96} ring={entry.color} />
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

            {blocks.length > 0 && (
                <div className="frPodium" ref={podiumRef} style={{ "--s": scale } as CSSProperties}>
                    <PodiumDrawing blocks={blocks} revealed={podiumRevealed} />
                    {blocks.map(standing)}
                </div>
            )}

            {done && photoFinish && gap !== null && (
                <motion.p
                    className="frPhotoFinish"
                    initial={{ scale: 0, rotate: -10 }}
                    animate={{ scale: 1, rotate: -3 }}
                    transition={{ type: "spring", stiffness: 500, damping: 14, delay: 0.8 }}
                >
                    {gap === 0 ? "Ex æquo au score !" : `Victoire à ${gap} pt${gap > 1 ? "s" : ""} près !`}
                </motion.p>
            )}

            {rest.length > 0 && <ol className="finalRankingList">{rest.map((e, i) => renderRow(e, restRevealed(i)))}</ol>}

            <AnimatePresence>
                {done && me && (
                    <motion.p
                        className={`frYou${me.rank === 1 ? " gold" : me.rank <= 3 ? " podium" : ""}`}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35, delay: 0.8 }}
                    >
                        {myLine()}
                    </motion.p>
                )}
            </AnimatePresence>

            {done && onContinue && (
                <motion.div
                    className="frActions"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: cinematic ? 1.4 : 0 }}
                >
                    <button type="button" className="frContinue" onClick={onContinue}>
                        <MeetingRoomRounded fontSize="small" /> {continueLabel}
                        <kbd className="fxKbd">Entrée</kbd>
                    </button>
                </motion.div>
            )}
        </div>
    );
}
