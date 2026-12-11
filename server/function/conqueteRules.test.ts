import { describe, expect, it } from "vitest";
import {
    applyAnswer, colorIndexOf, conqueteRanking, countByOwner, dccForcedType, freeIndexes, neighbors, randomFree,
} from "./conqueteRules";
import {
    CONQUETE_PALETTE, conqueteCellLabel, conqueteQuizzError, nextEmptyCell, sanitizeConqueteSettings,
} from "../../shared-types/conquete";
import { TEAM_COLORS } from "../../shared-types/teams";

const empty = (n: number) => Array.from({ length: n }, () => ({ owner: null as string | null, gray: false }));
const sorted = (a: number[]) => [...a].sort((x, y) => x - y);

describe("conqueteRules", () => {
    it("liste les voisines dans la grille, sans bouclage", () => {
        expect(sorted(neighbors(0, 5))).toEqual([1, 5]);
        expect(sorted(neighbors(4, 5))).toEqual([3, 9]);
        expect(sorted(neighbors(12, 5))).toEqual([7, 11, 13, 17]);
        expect(neighbors(5, 5)).not.toContain(4);
        expect(sorted(neighbors(63, 8))).toEqual([55, 62]);
    });

    it("colorie la case et ses voisines, même prises ou grises, sans toucher l'entrée", () => {
        const cells = empty(25);
        cells[7].owner = "b";
        cells[13].gray = true;
        const copy = JSON.parse(JSON.stringify(cells));
        const { cells: next, painted } = applyAnswer(cells, 12, 5, "a", true);
        for (const i of [7, 11, 12, 13, 17]) expect(next[i]).toEqual({ owner: "a", gray: false });
        expect(sorted(painted)).toEqual([7, 11, 12, 13, 17]);
        expect(cells).toEqual(copy);
    });

    it("grise seulement la case choisie sur une mauvaise réponse", () => {
        const { cells, painted } = applyAnswer(empty(25), 12, 5, "a", false);
        expect(cells.flatMap((c, i) => (c.gray ? [i] : []))).toEqual([12]);
        expect(painted).toEqual([]);
    });

    it("ne tire que parmi les cases libres", () => {
        const cells = empty(4);
        cells[0].owner = "a";
        cells[1].gray = true;
        expect(freeIndexes(cells)).toEqual([2, 3]);
        expect(randomFree(cells, () => 0)).toBe(2);
        expect(randomFree(cells, () => 0.99)).toBe(3);
        cells[2].owner = "a";
        cells[3].gray = true;
        expect(randomFree(cells, () => 0)).toBeNull();
        expect(countByOwner(cells)).toEqual({ a: 2 });
    });

    it("classe par cases, puis bonnes réponses, puis rang partagé", () => {
        const r = conqueteRanking(["a", "b", "c"], { a: 5, b: 5, c: 2 }, { a: 3, b: 2, c: 1 });
        expect(r.map((x) => [x.name, x.rank])).toEqual([["a", 1], ["b", 2], ["c", 3]]);
        const t = conqueteRanking(["a", "b", "c"], { a: 5, b: 5, c: 2 }, { a: 2, b: 2, c: 1 });
        expect(t.map((x) => x.rank)).toEqual([1, 1, 3]);
        expect(t[0].score).toBe(5);
    });

    it("donne à une équipe la couleur de son id, aux joueurs celle de leur rang", () => {
        expect(colorIndexOf("team-bleu", 0)).toBe(1);
        expect(colorIndexOf("alice", 7)).toBe(7);
        expect(colorIndexOf("team-inconnu", 2)).toBe(2);
    });

    it("borne les réglages et force le type de question", () => {
        expect(sanitizeConqueteSettings({ size: 12, answerMs: "x", dcc: "DUO" })).toEqual({ size: 8, answerMs: 20000, dcc: "CARRE" });
        expect(dccForcedType("CARRE")).toBe("QCM");
        expect(dccForcedType("CASH")).toBe("CASH");
    });

    it("refuse un quizz mal formé", () => {
        const cells = (n: number, hint = "indice") => Array.from({ length: n }, (_, i) => ({ question: i + 1, hint }));
        expect(conqueteQuizzError(4, [])).toBe("La grille fait de 5×5 à 8×8.");
        const bad = "Chaque case doit avoir une question et un indice.";
        expect(conqueteQuizzError(5, cells(24))).toBe(bad);
        expect(conqueteQuizzError(5, cells(25, "  "))).toBe(bad);
        expect(conqueteQuizzError(5, cells(25, "x".repeat(41)))).toBe(bad);
        expect(conqueteQuizzError(5, cells(25))).toBeNull();
    });

    it("garde les 6 couleurs d'équipe en tête d'une palette de 10 couleurs distinctes", () => {
        expect(CONQUETE_PALETTE).toHaveLength(10);
        expect(CONQUETE_PALETTE.slice(0, 6).map((c) => c.color)).toEqual(TEAM_COLORS.map((c) => c.color));
        expect(new Set(CONQUETE_PALETTE.map((c) => c.color)).size).toBe(10);
    });
});

describe("éditeur Conquête : coordonnées et série", () => {
    it("nomme les cases façon échecs, A1 en haut à gauche", () => {
        expect(conqueteCellLabel(0, 5)).toBe("A1");
        expect(conqueteCellLabel(7, 5)).toBe("C2");
        expect(conqueteCellLabel(63, 8)).toBe("H8");
    });

    it("trouve la case vide suivante, en reprenant au début", () => {
        const c = (q: (number | null)[]) => q.map((question) => ({ question }));
        expect(nextEmptyCell(c([1, null, 2, null]), 1)).toBe(3);
        expect(nextEmptyCell(c([null, 1, 2, 3]), 2)).toBe(0);
        expect(nextEmptyCell(c([1, 2, 3, 4]), 0)).toBeNull();
    });
});
