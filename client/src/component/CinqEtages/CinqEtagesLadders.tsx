import type { CSSProperties } from "react";
import { CINQ_ETAGES_RUNGS } from "shared-types";
import { PlayerAvatar } from "../GameUI/gamePlayers";
import { themeLabel } from "./cinqEtagesText";

/** Couleur des barreaux, un thème après l'autre (bleu ciel = couleur du mode). */
const THEME_COLORS = ["#0ea5e9", "#f97316", "#22c55e", "#ec4899", "#a855f7", "#eab308"];

/**
 * Hauteur d'une échelle (px) et centre de chaque barreau, du 1 point (en bas)
 * au 5 points (en haut). À 5 thèmes ou plus, deux rangées : échelles resserrées
 * pour que tout tienne au-dessus de l'arène sur un écran de 900 px.
 */
const GEOMETRY = {
    normal: { h: 250, ys: [218, 174, 130, 86, 42] },
    compact: { h: 200, ys: [174, 139, 104, 69, 34] },
};

/** Inclinaison stable d'un barreau (style dessiné), dérivée de sa position. */
const tilt = (theme: number, rung: number) => ((theme * 7 + rung * 13) % 9) - 4;

export interface LadderClimber {
    name: string;
    theme: number;
    rung: number;
    /** "climb" : monte jusqu'au barreau ; "jump" : bonne réponse ; "slide" : redescend. */
    move: "climb" | "jump" | "slide";
}

export function CinqEtagesLadders({
    themes,
    current,
    selectable,
    focusTheme,
    onPick,
    climber,
}: {
    themes: { title: string; played: boolean[] }[];
    current: { theme: number; rung: number } | null;
    selectable: boolean;
    focusTheme?: number;
    onPick?: (theme: number, rung: number) => void;
    climber?: LadderClimber | null;
}) {
    const compact = themes.length >= 5;
    const { h: LADDER_H, ys: RUNG_Y } = compact ? GEOMETRY.compact : GEOMETRY.normal;
    return (
        <div
            className={`ceLadders${compact ? " twoRows" : ""}`}
            style={{ "--ce-h": `${LADDER_H}px`, "--ce-cols": Math.ceil(themes.length / 2) } as CSSProperties}
        >
            {themes.map((theme, t) => {
                const color = THEME_COLORS[t % THEME_COLORS.length];
                const here = climber?.theme === t ? climber : null;
                const y = here ? (here.move === "slide" ? LADDER_H - 16 : RUNG_Y[here.rung]) : LADDER_H - 16;
                return (
                    <div key={t} className={`ceLadder${focusTheme === t && selectable ? " focus" : ""}`} style={{ "--ce-color": color } as CSSProperties}>
                        <div className="ceThemeName">{themeLabel(theme.title)}</div>
                        <div className="ceLadderBody">
                            <svg className="ceRails" viewBox={`0 0 130 ${LADDER_H}`} preserveAspectRatio="none" aria-hidden>
                                <path d={`M28,${LADDER_H} L33,6 M102,${LADDER_H} L97,6`} stroke="#a16207" strokeWidth="8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                                <path d={`M28,${LADDER_H} L33,6 M102,${LADDER_H} L97,6`} stroke="#1f2937" strokeWidth="2.5" fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                            </svg>
                            {Array.from({ length: CINQ_ETAGES_RUNGS }, (_, r) => {
                                const played = theme.played[r];
                                const active = current?.theme === t && current.rung === r;
                                return (
                                    <button
                                        key={r}
                                        type="button"
                                        data-sfx="off"
                                        className={`ceRung${played ? " played" : ""}${active ? " active" : ""}`}
                                        style={{ top: RUNG_Y[r] - 13, transform: `rotate(${tilt(t, r)}deg)` }}
                                        disabled={!selectable || played}
                                        onClick={() => onPick?.(t, r)}
                                        aria-label={`${themeLabel(theme.title)}, ${r + 1} point${r ? "s" : ""}${played ? " (déjà joué)" : ""}`}
                                    >
                                        {r + 1}
                                    </button>
                                );
                            })}
                            {here && (
                                // Seul transform est animé (cf. CLAUDE.md) : l'avatar part du pied de l'échelle.
                                <span
                                    key={`${here.name}-${here.theme}-${here.rung}`}
                                    className={`ceClimber ${here.move}`}
                                    style={{ "--ce-y": `${y - 20}px` } as CSSProperties}
                                >
                                    <PlayerAvatar name={here.name} size={40} />
                                </span>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
