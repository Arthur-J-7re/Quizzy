import { describe, expect, it } from "vitest";
import { drawCinqEtagesBoard, type CinqEtagesCandidate } from "./cinqEtagesBoard";

/** Un tag avec une question par niveau de 1 à 10 (ids `base + niveau`). */
const fullTag = (tagId: number, base: number): CinqEtagesCandidate => ({
    tagId,
    title: `Tag ${tagId}`,
    questions: Array.from({ length: 10 }, (_, i) => ({ question_id: base + i + 1, level: i + 1 })),
});

const levelOf = (candidates: CinqEtagesCandidate[], id: number) =>
    candidates.flatMap((c) => c.questions).find((q) => q.question_id === id)!.level;

/** Générateur déterministe pour des tirages reproductibles. */
const seeded = () => {
    let x = 42;
    return () => ((x = (x * 16807) % 2147483647) / 2147483647);
};

describe("drawCinqEtagesBoard", () => {
    it("tire le nombre de thèmes demandé, 5 questions chacun, par niveau croissant", async () => {
        const candidates = [1, 2, 3, 4, 5, 6].map((t) => fullTag(t, t * 100));
        const res = await drawCinqEtagesBoard({ themes: 4 }, { candidates: async () => candidates, random: seeded() });
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.themes).toHaveLength(4);
        for (const theme of res.themes) {
            expect(theme.questions).toHaveLength(5);
            const levels = theme.questions.map((id) => levelOf(candidates, id));
            expect([...levels].sort((a, b) => a - b)).toEqual(levels);
            expect(theme.title).toMatch(/^Tag /);
        }
    });

    it("comble une tranche vide avec la question au niveau le plus proche", async () => {
        const tag: CinqEtagesCandidate = {
            tagId: 1, title: "Cinéma",
            questions: [1, 3, 5, 7, 8].map((level) => ({ question_id: level, level })),
        };
        const res = await drawCinqEtagesBoard({ themes: 1 }, { candidates: async () => [tag], random: seeded() });
        expect(res).toEqual({ ok: true, themes: [{ title: "Cinéma", questions: [1, 3, 5, 7, 8] }] });
    });

    it("ne met jamais deux fois la même question sur le plateau", async () => {
        // Les deux tags partagent leurs 5 premières questions : le second doit s'en passer.
        const shared = [1, 2, 3, 4, 5].map((level) => ({ question_id: level, level: level * 2 }));
        const a: CinqEtagesCandidate = { tagId: 1, title: "A", questions: shared };
        const b: CinqEtagesCandidate = { tagId: 2, title: "B", questions: [...shared, ...[6, 7, 8, 9, 10].map((id) => ({ question_id: id, level: id }))] };
        const res = await drawCinqEtagesBoard({ themes: 2 }, { candidates: async () => [a, b], random: seeded() });
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const ids = res.themes.flatMap((t) => t.questions);
        expect(new Set(ids).size).toBe(10);
    });

    it("refuse quand il n'y a pas assez de thèmes", async () => {
        const res = await drawCinqEtagesBoard({ themes: 4 }, { candidates: async () => [fullTag(1, 0), fullTag(2, 100)] });
        expect(res).toEqual({ ok: false, error: "Pas assez de thèmes pour ce plateau." });
    });
});
