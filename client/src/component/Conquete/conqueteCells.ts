import type { CSSProperties } from "react";
import { CONQUETE_PALETTE, type ConqueteCell } from "shared-types";
import { patternSwatch } from "../Teams/teamStyle";

/** Style d'une case à la couleur (et au motif, pour les daltoniens) de son propriétaire. */
export function ownerSwatch(colors: Record<string, number>, owner: string): CSSProperties {
    const entry = CONQUETE_PALETTE[colors[owner] ?? 0] ?? CONQUETE_PALETTE[0];
    return patternSwatch(entry.color, entry.pattern);
}

export const isFree = (cell: ConqueteCell | undefined) => Boolean(cell && cell.owner === null && !cell.gray);
