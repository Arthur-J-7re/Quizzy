import { describe, it, expect, vi } from "vitest";
import { buildTagThemes, generateAutoEmission, type AutoEmissionDeps, type PoolQuestion } from "./autoEmission";
import type { Step } from "../../shared-types/emission";
import type { AutoFillRequest } from "../../shared-types/autoFill";

const step = (over: Partial<Step>): Step => ({
    name: "Étape",
    mode: "LIST",
    quizz: "",
    inputCount: 2,
    outputCount: 1,
    resetPoint: false,
    last: false,
    played: false,
    ...over,
});

const FILTER = { wantedTags: [], excludedTags: [] };

/** `drawQuestions` sur un tableau d'ids en mémoire, `themePool` réglable appel par appel. */
function fakeDeps(over: Partial<AutoEmissionDeps> & { ids?: number[]; pool?: PoolQuestion[] } = {}) {
    const ids = over.ids ?? Array.from({ length: 200 }, (_, i) => 1000 + i);
    const drawQuestions = vi.fn(async (req: AutoFillRequest) =>
        ids.filter((id) => !req.excludedIds.includes(id)).slice(0, req.count));
    const deps: AutoEmissionDeps = {
        drawQuestions,
        themePool: vi.fn(async () => over.pool ?? []),
        tagNames: async (tagIds) => new Map(tagIds.map((t) => [t, `Tag ${t}`])),
        countMatching: vi.fn(async () => 10_000),
        random: () => 0.42,
        ...over,
    };
    return { deps, drawQuestions };
}

/** n tags, chacun avec `per` questions propres. */
const pool = (tags: number, per: number): PoolQuestion[] =>
    Array.from({ length: tags * per }, (_, i) => ({ question_id: i + 1, tags: [Math.floor(i / per) + 1] }));

describe("buildTagThemes", () => {
    it("un thème par tag, tags différents", () => {
        const taken = new Set<number>();
        const themes = buildTagThemes(pool(2, 3), taken, 2, 3, () => 0.3);
        expect(themes).toHaveLength(2);
        expect(new Set(themes.map((t) => t.tagId)).size).toBe(2);
        expect(themes.every((t) => t.questions.length === 3)).toBe(true);
        expect([...taken].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it("une question à deux tags ne sert qu'une fois", () => {
        const p: PoolQuestion[] = [
            { question_id: 1, tags: [1] }, { question_id: 2, tags: [1] }, { question_id: 3, tags: [1, 2] },
            { question_id: 4, tags: [2] }, { question_id: 5, tags: [2] },
        ];
        const themes = buildTagThemes(p, new Set(), 2, 3, () => 0.5);
        expect(themes).toHaveLength(1);
    });

    it("ignore les questions déjà prises", () => {
        expect(buildTagThemes(pool(1, 3), new Set([2]), 1, 3, () => 0.5)).toEqual([]);
    });
});

describe("generateAutoEmission", () => {
    it("aucune question en double dans toute l'émission", async () => {
        const { deps } = fakeDeps({ pool: pool(4, 3).map((q) => ({ ...q, question_id: 1000 + q.question_id })) });
        const steps = [
            step({ name: "Liste", autoCount: 3 }),
            step({ name: "Grid", mode: "GRID", gridWidth: 2, gridHeight: 2, gridCellsPerTheme: 1, autoThemeCount: 2 }),
        ];
        const res = await generateAutoEmission(steps, FILTER, deps);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const [list, grid] = res.quizzes;
        const all = [...list.questions, ...grid.themes.flatMap((t: any) => t.questions), ...grid.neutralQuestions];
        expect(all).toHaveLength(3 + 2 + 2);
        expect(new Set(all).size).toBe(all.length);
        expect(grid.themes[0].title).toMatch(/^Tag /);
    });

    it("faisabilité : échec immédiat, sans tirage", async () => {
        const { deps, drawQuestions } = fakeDeps({ countMatching: async () => 10 });
        const res = await generateAutoEmission([step({ autoCount: 15 })], FILTER, deps);
        expect(res).toEqual({ ok: false, error: "« 10 questions correspondent à ces tags, l'émission en demande 15. »" });
        expect(drawQuestions).not.toHaveBeenCalled();
    });

    it("recommence tant que le tirage échoue, au plus 5 fois", async () => {
        let calls = 0;
        const okPool = pool(4, 15);
        const { deps } = fakeDeps({ themePool: vi.fn(async () => (++calls <= 2 ? [] : okPool)) });
        const fourInARow = step({ name: "4 à la suite", mode: "TIMER", fourInARowStep: true });
        expect((await generateAutoEmission([fourInARow], FILTER, deps)).ok).toBe(true);

        const { deps: never } = fakeDeps();
        const res = await generateAutoEmission([fourInARow], FILTER, never);
        expect(res).toEqual({ ok: false, error: "Pas assez de questions pour « 4 à la suite » : 0 thèmes sur 4 avec ces tags." });
        expect(never.themePool).toHaveBeenCalledTimes(5);
    });

    it("4 à la suite : 4 thèmes dont 1 mystère", async () => {
        const { deps } = fakeDeps({ pool: pool(5, 15) });
        const res = await generateAutoEmission([step({ mode: "TIMER", fourInARowStep: true })], FILTER, deps);
        if (!res.ok) throw new Error(res.error);
        const quizz = res.quizzes[0];
        expect(quizz.mode).toBe("FOUR_IN_A_ROW");
        expect(quizz.themes).toHaveLength(4);
        expect(quizz.themes.map((t: any) => t.theme_id)).toContain(quizz.mysteryThemeId);
    });

    it("Grid sans case neutre : aucun tirage neutre", async () => {
        const { deps, drawQuestions } = fakeDeps({ pool: pool(4, 4) });
        const res = await generateAutoEmission(
            [step({ mode: "GRID", gridCellsPerTheme: 4, autoThemeCount: 4 })], FILTER, deps);
        if (!res.ok) throw new Error(res.error);
        expect(res.quizzes[0].neutralQuestions).toEqual([]);
        expect(drawQuestions).not.toHaveBeenCalled();
    });

    it("réglages incohérents : refus avant tout comptage", async () => {
        const { deps } = fakeDeps();
        const res = await generateAutoEmission([step({ name: "Grid", mode: "GRID", autoThemeCount: 6 })], FILTER, deps);
        expect(res).toEqual({ ok: false, error: "« Grid » : 6 thèmes × 3 cases = 18 cases, mais la grille n'en compte que 16." });
        expect(deps.countMatching).not.toHaveBeenCalled();
    });

    it("formation d'équipes : pas de quizz", async () => {
        const { deps } = fakeDeps();
        const res = await generateAutoEmission([step({ mode: "TEAM_FORMATION" }), step({ autoCount: 2 })], FILTER, deps);
        if (!res.ok) throw new Error(res.error);
        expect(res.quizzes[0]).toBeNull();
        expect(res.quizzes[1]).toEqual({ mode: "LIST", questions: [1000, 1001], forcedType: "ALL", scoring: { correctPoints: 1, wrongPoints: 0 } });
    });

    it("9 points : profil NINE_POINTS en niveaux mélangés", async () => {
        const { deps, drawQuestions } = fakeDeps();
        await generateAutoEmission([step({ ninePointsStep: true })], { wantedTags: ["HISTOIRE"], excludedTags: [] }, deps);
        expect(drawQuestions).toHaveBeenCalledWith(expect.objectContaining({
            profile: "NINE_POINTS", level: "mixed", count: 30, wantedTags: ["HISTOIRE"],
        }));
    });

    it("étape à questions incomplète : message « questions »", async () => {
        const { deps } = fakeDeps({ ids: [1, 2], countMatching: async () => 100 });
        const res = await generateAutoEmission([step({ name: "Liste", autoCount: 5 })], FILTER, deps);
        expect(res).toEqual({ ok: false, error: "Pas assez de questions pour « Liste » : 2 questions sur 5 avec ces tags." });
    });
});
