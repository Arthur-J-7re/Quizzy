import { describe, it, expect } from "vitest";
import { computeStepCut } from "./stepCut";

const r = (name: string, score: number, rank?: number) => ({ name, score, rank });

describe("computeStepCut", () => {
    it("pas de coupe", () => {
        for (const n of [undefined, 3]) {
            const c = computeStepCut([r("a", 3), r("b", 2), r("c", 1)], {}, n, false);
            expect(c.eliminated).toEqual([]);
            expect(c.qualified).toEqual(["a", "b", "c"]);
            expect(c.tie).toBeNull();
        }
    });
    it("coupe nette", () => {
        const c = computeStepCut([r("a", 10), r("b", 8), r("c", 5)], {}, 2, false);
        expect(c.qualified).toEqual(["a", "b"]);
        expect(c.eliminated).toEqual(["c"]);
        expect(c.tie).toBeNull();
    });
    it("égalité à la coupe", () => {
        const c = computeStepCut([r("a", 10), r("b", 8), r("c", 8), r("d", 8), r("e", 2)], {}, 2, false);
        expect(c.tie).toEqual({ tied: ["b", "c", "d"], slots: 1 });
        expect(c.qualified).toEqual(["a", "b"]);
        expect(c.eliminated).toEqual(["c", "d", "e"]);
    });
    it("égalité hors coupe", () => {
        expect(computeStepCut([r("a", 8), r("b", 8), r("c", 5)], {}, 2, false).tie).toBeNull();
    });
    it("départage du mode", () => {
        const c = computeStepCut([r("a", 10, 1), r("b", 10, 2), r("c", 3, 3)], {}, 1, false);
        expect(c.tie).toBeNull();
        expect(c.qualified).toEqual(["a"]);
    });
    it("même rank : ex æquo", () => {
        const c = computeStepCut([r("a", 10, 1), r("b", 10, 1), r("c", 3, 3)], {}, 1, false);
        expect(c.tie).toEqual({ tied: ["a", "b"], slots: 1 });
    });
    it("bonus qui rapproche : tout le groupe", () => {
        const c = computeStepCut([r("a", 10, 1), r("b", 8, 2), r("c", 3, 3)], { b: 2 }, 1, false);
        expect(c.tie).toEqual({ tied: ["a", "b"], slots: 1 });
    });
    it("keepOrder", () => {
        const c = computeStepCut([r("a", 9), r("b", 11), r("c", 11)], {}, 1, true);
        expect(c.qualified).toEqual(["a"]);
        expect(c.tie).toBeNull();
    });
    it("malus sous la coupe", () => {
        const c = computeStepCut([r("a", 10), r("b", 8)], { a: -5 }, 1, false);
        expect(c.qualified).toEqual(["b"]);
    });
});
