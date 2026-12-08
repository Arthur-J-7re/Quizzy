import { TEAM_COLORS } from "../../shared-types/teams";
import type { ConqueteDcc } from "../../shared-types/conquete";

type CellState = { owner: string | null; gray: boolean };

/** Voisines haut, bas, gauche, droite, dans la grille (pas de bouclage de ligne). */
export function neighbors(index: number, size: number): number[] {
    const row = Math.floor(index / size);
    const col = index % size;
    const out: number[] = [];
    if (row > 0) out.push(index - size);
    if (row < size - 1) out.push(index + size);
    if (col > 0) out.push(index - 1);
    if (col < size - 1) out.push(index + 1);
    return out;
}

export const isFree = (cell: CellState): boolean => cell.owner === null && !cell.gray;

export const freeIndexes = (cells: CellState[]): number[] =>
    cells.flatMap((c, i) => (isFree(c) ? [i] : []));

/** Bonne réponse : la case et ses voisines passent à l'acteur, même déjà prises ou grises. Mauvaise : la case grise. */
export function applyAnswer<T extends CellState>(
    cells: T[], index: number, size: number, actor: string, correct: boolean,
): { cells: T[]; painted: number[] } {
    const next = cells.map((c) => ({ ...c }));
    if (!correct) {
        next[index].gray = true;
        return { cells: next, painted: [] };
    }
    const painted = [index, ...neighbors(index, size)];
    for (const i of painted) {
        next[i].owner = actor;
        next[i].gray = false;
    }
    return { cells: next, painted };
}

/** Case libre tirée avec `random` ; null s'il n'en reste aucune. */
export function randomFree(cells: CellState[], random: () => number): number | null {
    const free = freeIndexes(cells);
    return free.length ? free[Math.min(Math.floor(random() * free.length), free.length - 1)] : null;
}

export function countByOwner(cells: CellState[]): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const c of cells) if (c.owner) counts[c.owner] = (counts[c.owner] ?? 0) + 1;
    return counts;
}

/** `team-<clé>` garde la couleur de son équipe ; sinon l'ordre de jeu décide. */
export function colorIndexOf(actor: string, orderIndex: number): number {
    const i = TEAM_COLORS.findIndex((c) => `team-${c.key}` === actor);
    return i >= 0 ? i : orderIndex;
}

/** Cases, puis bonnes réponses ; à égalité parfaite, même rang (1, 1, 3). */
export function conqueteRanking(
    order: string[], counts: Record<string, number>, correct: Record<string, number>,
): { rank: number; name: string; score: number }[] {
    const key = (n: string) => [counts[n] ?? 0, correct[n] ?? 0];
    const sorted = [...order].sort((a, b) => key(b)[0] - key(a)[0] || key(b)[1] - key(a)[1]);
    return sorted.map((name, i) => {
        const first = sorted.findIndex((o) => key(o)[0] === key(name)[0] && key(o)[1] === key(name)[1]);
        return { rank: first + 1, name, score: counts[name] ?? 0 };
    });
}

export const dccForcedType = (dcc: ConqueteDcc): "QCM" | "CASH" => (dcc === "CASH" ? "CASH" : "QCM");
