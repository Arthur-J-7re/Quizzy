import type { CinqEtagesDcc } from "../../shared-types/cinqEtages";

/** Niveau 1-10 → barreau 0-4 (1-2 → 0, …, 9-10 → 4). */
export function rungForLevel(level: number): number {
    return Math.min(4, Math.max(0, Math.floor((Number(level) - 1) / 2)));
}

export function pointsFor(value: number, correct: boolean, penalty: boolean): number {
    if (correct) return value;
    return penalty ? -value : 0;
}

/** Choix par défaut d'un joueur qui n'a rien choisi : le barreau libre le plus bas. */
export function autoPick(played: boolean[][]): { theme: number; rung: number } | null {
    const rungs = Math.max(0, ...played.map((t) => t.length));
    for (let rung = 0; rung < rungs; rung++) {
        const theme = played.findIndex((t) => t[rung] === false);
        if (theme !== -1) return { theme, rung };
    }
    return null;
}

export function freeCells(played: boolean[][]): number {
    return played.reduce((n, t) => n + t.filter((p) => !p).length, 0);
}

/** Plus assez de barreaux pour un tour complet. */
export function isOver(played: boolean[][], orderLength: number): boolean {
    return freeCells(played) < orderLength;
}

/** Index du prochain joueur connecté après `lastIndex` (-1 au départ), en boucle ; null si personne. */
export function nextTurn(order: string[], lastIndex: number, isConnected: (name: string) => boolean): number | null {
    for (let step = 1; step <= order.length; step++) {
        const i = (lastIndex + step) % order.length;
        if (isConnected(order[i])) return i;
    }
    return null;
}

/** Type forcé passé au sanitizer : "QCM" sert un DCC en Carré, "CASH" en Cash. */
export function dccForcedType(dcc: CinqEtagesDcc, rung: number): "QCM" | "CASH" {
    if (dcc === "CARRE") return "QCM";
    if (dcc === "CASH") return "CASH";
    return rung <= 2 ? "QCM" : "CASH";
}
