import type { ReactNode } from "react";
import type { PhareOuestAction, PhareOuestPlayer, PhareOuestRoundEvent } from "shared-types";
import { PlayerAvatar, useGamePlayers } from "../GameUI/gamePlayers";

const PO_COLORS = { point: "#22c55e", protect: "#3b82f6", hit: "#ef4444", idle: "#a1a1aa" } as const;

/** Où en est la mise en scène de la résolution : anneaux posés, nombre de tirs affichés, vies et points finaux. */
export interface PhareOuestReveal {
    events: PhareOuestRoundEvent[];
    correct: Set<string>;
    ringsShown: boolean;
    shotsShown: number;
    final: boolean;
}

/** Le joueur courant en bas, les autres répartis sur le cercle dans l'ordre du salon. */
function seatOrder(players: PhareOuestPlayer[], me: string): PhareOuestPlayer[] {
    const i = players.findIndex((p) => p.name === me);
    return i < 0 ? players : [...players.slice(i), ...players.slice(0, i)];
}

const RADIUS = 38;
const position = (index: number, count: number) => {
    const angle = Math.PI / 2 + (2 * Math.PI * index) / count;
    return { x: 50 + RADIUS * Math.cos(angle), y: 50 + RADIUS * Math.sin(angle) };
};

/** Raccourcit un trait pour qu'il s'arrête au bord de l'avatar plutôt qu'en son centre. */
function trimmed(a: { x: number; y: number }, b: { x: number; y: number }, margin: number) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const k = margin / len;
    return { x1: a.x + dx * k, y1: a.y + dy * k, x2: b.x - dx * k, y2: b.y - dy * k };
}

export function PhareOuestCircle({
    players,
    me,
    large = false,
    aim,
    onAim,
    reveal,
    center,
}: {
    players: PhareOuestPlayer[];
    me: string;
    large?: boolean;
    /** Visée en cours (écran de question). */
    aim?: PhareOuestAction;
    onAim?: (name: string) => void;
    reveal?: PhareOuestReveal;
    center?: ReactNode;
}) {
    const { displayName } = useGamePlayers();
    const seats = seatOrder(players, me);
    const pos = new Map(seats.map((p, i) => [p.name, position(i, seats.length)]));
    const margin = large ? 9 : 11;

    const shots = (reveal?.events ?? []).filter((e): e is Extract<PhareOuestRoundEvent, { type: "shot" }> => e.type === "shot");
    const visibleShots = reveal ? shots.slice(0, reveal.shotsShown) : [];

    const ringOf = (p: PhareOuestPlayer): { color?: string; mark?: string; dim: boolean } => {
        if (!reveal) {
            if (aim?.kind === "protect" && p.name === me) return { color: PO_COLORS.protect, dim: !p.alive };
            if (aim?.kind === "shoot" && aim.target === p.name) return { color: PO_COLORS.hit, mark: "🎯", dim: false };
            return { dim: !p.alive };
        }
        const hitNow = visibleShots.some((s) => s.target === p.name && !s.blocked);
        if (hitNow) return { color: PO_COLORS.hit, dim: false };
        if (!reveal.ringsShown) return { dim: !p.alive };
        const own = reveal.events.find((e) => (e.type === "point" || e.type === "protect") && e.player === p.name);
        if (own?.type === "point") return { color: PO_COLORS.point, dim: false };
        if (own?.type === "protect") return { color: PO_COLORS.protect, mark: "🛡", dim: false };
        if (shots.some((s) => s.shooter === p.name)) return { color: PO_COLORS.idle, mark: "🎯", dim: false };
        if (p.alive && !reveal.correct.has(p.name)) return { mark: "✗", dim: true };
        return { dim: !p.alive };
    };

    return (
        <div className={`poCircle${large ? " large" : ""}`}>
            <svg className="poLines" viewBox="0 0 100 100" aria-hidden>
                <defs>
                    <marker id="poArrowRed" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                        <path d="M0,0 L10,5 L0,10 z" fill={PO_COLORS.hit} />
                    </marker>
                    <marker id="poArrowBlue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                        <path d="M0,0 L10,5 L0,10 z" fill={PO_COLORS.protect} />
                    </marker>
                </defs>
                {aim?.kind === "shoot" && pos.has(aim.target) && pos.has(me) && (
                    <line {...trimmed(pos.get(me)!, pos.get(aim.target)!, margin)} className="poAimLine" />
                )}
                {visibleShots.map((s, i) => pos.has(s.shooter) && pos.has(s.target) && (
                    <line
                        key={`${s.shooter}-${i}`}
                        {...trimmed(pos.get(s.shooter)!, pos.get(s.target)!, margin)}
                        className={`poShotLine${s.blocked ? " blocked" : ""}`}
                        markerEnd={`url(#${s.blocked ? "poArrowBlue" : "poArrowRed"})`}
                    />
                ))}
            </svg>
            {center && <div className="poCenter">{center}</div>}
            {seats.map((p) => {
                const at = pos.get(p.name)!;
                const ring = ringOf(p);
                const clickable = Boolean(onAim) && p.alive;
                const lifeLost = reveal?.final && reveal.events.some((e) => e.type === "lifeLost" && e.player === p.name);
                return (
                    <button
                        key={p.name}
                        type="button"
                        className={`poSeat${ring.dim ? " dim" : ""}${clickable ? " clickable" : ""}${p.name === me ? " me" : ""}`}
                        style={{ left: `${at.x}%`, top: `${at.y}%` }}
                        disabled={!clickable}
                        onClick={() => onAim?.(p.name)}
                        aria-label={p.name === me ? "Me protéger" : `Tirer sur ${displayName(p.name)}`}
                        data-sfx="off"
                    >
                        <span className={`poAvatar${lifeLost ? " poHurt" : ""}`}>
                            <PlayerAvatar name={p.name} size={large ? 64 : 40} ring={ring.color} />
                            {ring.mark && <span className="poMark" aria-hidden>{ring.mark}</span>}
                        </span>
                        <span className="poName">{p.name === me ? "Toi" : displayName(p.name)}</span>
                        <span className="poStats">
                            <span className="poHearts" aria-label={`${p.lives} vie${p.lives > 1 ? "s" : ""}`}>{"♥".repeat(p.lives) || "—"}</span>
                            <span className="poPoints">{p.points} pt{p.points > 1 ? "s" : ""}</span>
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
