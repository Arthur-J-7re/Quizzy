import { describe, it, expect } from "vitest";
import { attemptPoints, questionPoints } from "./challengeScoring";

const all = (n: number, correct: boolean, remainingMs: number) =>
    Array.from({ length: n }, () => ({ correct, remainingMs, durationMs: 20000 }));

describe("barème des défis", () => {
    it("sans-faute instantané : 1000", () => {
        expect(attemptPoints(10, all(10, true, 20000))).toBe(1000);
    });

    it("sans-faute à la dernière seconde : 800", () => {
        expect(attemptPoints(10, all(10, true, 0))).toBe(800);
    });

    it("mélange : juste à mi-temps, faux, juste instantané, absent", () => {
        expect(attemptPoints(4, [
            { correct: true, remainingMs: 10000, durationMs: 20000 },
            { correct: false, remainingMs: 15000, durationMs: 20000 },
            { correct: true, remainingMs: 20000, durationMs: 20000 },
            { correct: false, remainingMs: 0, durationMs: 20000 },
        ])).toBe(475);
    });

    it("marge réseau : bonus nul, pas de points négatifs", () => {
        expect(questionPoints(10, true, -500, 20000)).toBe(80);
        expect(questionPoints(10, false, 20000, 20000)).toBe(0);
    });

    it("la longueur du défi ne change pas le maximum", () => {
        expect(attemptPoints(40, all(40, true, 20000))).toBe(1000);
    });
});
