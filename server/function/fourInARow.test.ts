import { describe, expect, it } from "vitest";
import { fourInARowQuizzError } from "../../shared-types/fourInARow";

const theme = (id: number, n: number) => ({ theme_id: id, title: `Thème ${id}`, questions: Array.from({ length: n }, (_, i) => i) });

describe("fourInARowQuizzError", () => {
    it("accepte 4 thèmes de 12 questions avec un mystère", () => {
        expect(fourInARowQuizzError([theme(1, 12), theme(2, 12), theme(3, 15), theme(4, 12)], 3)).toBeNull();
    });
    it("exige exactement 4 thèmes", () => {
        expect(fourInARowQuizzError([theme(1, 12), theme(2, 12), theme(3, 12)], 1)).toContain("4 thèmes");
    });
    it("exige 12 questions par thème", () => {
        const err = fourInARowQuizzError([theme(1, 12), theme(2, 11), theme(3, 12), theme(4, 12)], 1);
        expect(err).toContain("Thème 2");
        expect(err).toContain("12");
    });
    it("exige un mystère parmi les thèmes", () => {
        expect(fourInARowQuizzError([theme(1, 12), theme(2, 12), theme(3, 12), theme(4, 12)], 9)).toContain("mystère");
        expect(fourInARowQuizzError([theme(1, 12), theme(2, 12), theme(3, 12), theme(4, 12)], null)).toContain("mystère");
    });
});
