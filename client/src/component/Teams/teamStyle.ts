import type { CSSProperties } from "react";
import { teamPaletteOf, type TeamPattern } from "shared-types";

// Motif clair posé sur la couleur : distingue les équipes sans compter sur la couleur seule.
const LIGHT = "rgba(255, 255, 255, 0.45)";
const PATTERNS: Record<TeamPattern, string> = {
    solid: "none",
    stripes: `repeating-linear-gradient(45deg, ${LIGHT} 0 3px, transparent 3px 8px)`,
    dots: `radial-gradient(circle, ${LIGHT} 1.6px, transparent 2px) 0 0 / 7px 7px`,
    checks: `conic-gradient(${LIGHT} 25%, transparent 0 50%, ${LIGHT} 0 75%, transparent 0) 0 0 / 10px 10px`,
    waves: `radial-gradient(circle at 50% 100%, transparent 3px, ${LIGHT} 3.5px 5px, transparent 5.5px) 0 0 / 10px 6px`,
    cross: `repeating-linear-gradient(45deg, ${LIGHT} 0 2px, transparent 2px 7px), repeating-linear-gradient(-45deg, ${LIGHT} 0 2px, transparent 2px 7px)`,
    diagonal: `repeating-linear-gradient(-45deg, ${LIGHT} 0 5px, transparent 5px 12px)`,
    grid: `repeating-linear-gradient(0deg, ${LIGHT} 0 2px, transparent 2px 8px), repeating-linear-gradient(90deg, ${LIGHT} 0 2px, transparent 2px 8px)`,
    zigzag: `linear-gradient(135deg, ${LIGHT} 25%, transparent 25%) -4px 0 / 8px 8px, linear-gradient(225deg, ${LIGHT} 25%, transparent 25%) -4px 0 / 8px 8px`,
    rings: `radial-gradient(circle, transparent 2px, ${LIGHT} 2.5px 4px, transparent 4.5px) 0 0 / 12px 12px`,
};

/** Fond d'une pastille d'équipe : sa couleur et son motif. */
export function teamSwatch(color: string): CSSProperties {
    return patternSwatch(color, teamPaletteOf(color)?.pattern ?? "solid");
}

/** Fond d'une couleur avec un motif donné (palette Conquête : ses 4 dernières couleurs ne sont pas des couleurs d'équipe). */
export function patternSwatch(color: string, pattern: TeamPattern): CSSProperties {
    return { background: pattern === "solid" ? color : `${PATTERNS[pattern]}, ${color}` };
}

/** Texte lisible sur la couleur d'équipe (le jaune est trop clair pour du blanc). */
export function teamInk(color: string): string {
    return color === "#eab308" ? "#422006" : "#ffffff";
}
