import { describe, expect, it } from "vitest";
import type { CinqEtagesCandidate } from "./cinqEtagesBoard";
import { drawConqueteBoard } from "./conqueteBoard";

const seeded = () => {
    let x = 7;
    return () => ((x = (x * 16807) % 2147483647) / 2147483647);
};

const tag = (tagId: number, ids: number[]): CinqEtagesCandidate => ({
    tagId, title: `Tag ${tagId}`, questions: ids.map((question_id) => ({ question_id, level: 1 })),
});
const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);

describe("drawConqueteBoard", () => {
    it("tire size² questions distinctes, indice = tag de la question", async () => {
        const candidates = [tag(1, range(1, 10)), tag(2, range(11, 10)), tag(3, range(21, 10))];
        const res = await drawConqueteBoard({ size: 5 }, { candidates: async () => candidates, random: seeded() });
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.cells).toHaveLength(25);
        expect(new Set(res.cells.map((c) => c.question)).size).toBe(25);
        for (const c of res.cells) {
            const owner = candidates.find((t) => t.questions.some((q) => q.question_id === c.question))!;
            expect(c.hint).toBe(owner.title);
        }
    });

    it("une question présente dans deux tags n'apparaît qu'une fois", async () => {
        const candidates = [tag(1, range(1, 25)), tag(2, range(1, 25))];
        const res = await drawConqueteBoard({ size: 5 }, { candidates: async () => candidates, random: seeded() });
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(new Set(res.cells.map((c) => c.question)).size).toBe(25);
    });

    it("refuse quand il manque des questions", async () => {
        const res = await drawConqueteBoard({ size: 5 }, { candidates: async () => [tag(1, range(1, 24))], random: seeded() });
        expect(res).toEqual({ ok: false, error: "Pas assez de questions pour cette grille." });
    });
});
