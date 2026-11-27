import { describe, it, expect } from "vitest";
import { pickThemes } from "./themeAutoFill";
import { normalizeThemeTags } from "../../shared-types/autoFill";

const theme = (theme_id: number, questions: number, tags: string[] = []) => ({
    theme_id,
    title: `Thème ${theme_id}`,
    questions: Array.from({ length: questions }, (_, i) => i + 1),
    tags,
});
const req = (over: any = {}) => ({ count: 5, wantedTags: [], excludedTags: [], minQuestions: 1, excludedIds: [], ...over });
const ids = (res: ReturnType<typeof pickThemes>) => res.themes.map((t) => t.theme_id).sort();

describe("normalizeThemeTags", () => {
    it("normalise, déduplique et limite à 5", () => {
        expect(normalizeThemeTags([" histoire ", "Histoire", "", "sport"])).toEqual(["HISTOIRE", "SPORT"]);
        expect(normalizeThemeTags(["a", "b", "c", "d", "e", "f", "g"])).toHaveLength(5);
    });
});

describe("pickThemes", () => {
    const pool = [theme(1, 3, ["Histoire"]), theme(2, 2, ["HISTOIRE", "SPORT"]), theme(3, 5, ["sport"]), theme(4, 4)];

    it("ne propose jamais un thème déjà sélectionné", () => {
        expect(ids(pickThemes(pool, req({ excludedIds: [1] }), () => 0))).toEqual([2, 3, 4]);
    });

    it("respecte le minimum de questions par thème", () => {
        expect(ids(pickThemes(pool, req({ minQuestions: 3 }), () => 0))).toEqual([1, 3, 4]);
    });

    it("filtre sur les tags voulus et exclus (noms canoniques)", () => {
        expect(ids(pickThemes(pool, req({ wantedTags: ["histoire"] }), () => 0))).toEqual([1, 2]);
        expect(ids(pickThemes(pool, req({ excludedTags: ["Sport"] }), () => 0))).toEqual([1, 4]);
    });

    it("compte les thèmes manquants", () => {
        const res = pickThemes(pool, req({ count: 5, wantedTags: ["histoire"] }), () => 0);
        expect(res.themes).toHaveLength(2);
        expect(res.missing).toBe(3);
    });
});
