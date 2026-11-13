import { describe, it, expect } from "vitest";
import { ninePointsCompatibilityError } from "../../shared-types/ninePoints";

const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const modes = (n: number, mode = "FREE") => new Map(ids(n).map((id) => [id, mode]));

describe("ninePointsCompatibilityError", () => {
    it("accepte 30 questions FREE/DCC", () => {
        const m = modes(30);
        m.set(5, "DCC");
        expect(ninePointsCompatibilityError(ids(30), m)).toBeNull();
    });

    it("refuse moins de 30 questions", () => {
        expect(ninePointsCompatibilityError(ids(29), modes(29))).toBe(
            "Un quizz 9 points gagnants doit contenir au moins 30 questions."
        );
    });

    it("refuse une question QCM ou introuvable", () => {
        const m = modes(30);
        m.set(7, "QCM");
        expect(ninePointsCompatibilityError(ids(30), m)).toBe("La question 7 n'est pas une question à réponse libre.");
        m.set(7, "FREE");
        m.delete(8);
        expect(ninePointsCompatibilityError(ids(30), m)).toBe("La question 8 n'est pas une question à réponse libre.");
    });
});
