import { describe, it, expect } from "vitest";
import { jokerCompatibilityError, nextChoiceCount, trimJokerDraw } from "../../shared-types/joker";

const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** n questions : les `choice` premières en QCM, le reste en FREE. */
const modes = (n: number, choice: number) => new Map(ids(n).map((id) => [id, id <= choice ? "QCM" : "FREE"]));

const COMPOSITION = "Un quizz Joker en folie doit avoir exactement 2/3 de questions à choix et 1/3 de réponses libres (nombre total multiple de 3).";

describe("jokerCompatibilityError", () => {
    it("refuse une question présente deux fois (ex. une DCC dans les deux colonnes)", () => {
        const qs = ids(15);
        qs[12] = 2;
        const m = modes(15, 10);
        m.set(2, "DCC");
        expect(jokerCompatibilityError(qs, m, 10)).toBe("La question 2 est présente plusieurs fois.");
    });

    it("accepte 10 questions à choix + 5 libres", () => {
        expect(jokerCompatibilityError(ids(15), modes(15, 10), 10)).toBeNull();
    });

    it("refuse moins de 15 questions", () => {
        expect(jokerCompatibilityError(ids(14), modes(14, 10), 10)).toBe("Un quizz Joker en folie doit contenir au moins 15 questions.");
    });

    it("refuse un total non multiple de 3 ou une proportion fausse", () => {
        expect(jokerCompatibilityError(ids(16), modes(16, 11), 11)).toBe(COMPOSITION);
        expect(jokerCompatibilityError(ids(15), modes(15, 9), 9)).toBe(COMPOSITION);
    });

    it("refuse une question non-choix dans la colonne à choix", () => {
        const m = modes(15, 10);
        m.set(3, "FREE");
        expect(jokerCompatibilityError(ids(15), m, 10)).toBe("La question 3 n'est pas une question à choix (QCM, DCC ou Intrus).");
        m.set(3, "VF");
        expect(jokerCompatibilityError(ids(15), m, 10)).toBe("La question 3 n'est pas une question à choix (QCM, DCC ou Intrus).");
    });

    it("refuse une question à choix dans la colonne libre", () => {
        const m = modes(15, 10);
        m.set(12, "QCM");
        expect(jokerCompatibilityError(ids(15), m, 10)).toBe("La question 12 n'est pas une question à réponse libre (libre ou DCC).");
    });

    it("accepte une DCC et une Intrus dans la colonne à choix, une DCC dans la colonne libre", () => {
        const m = modes(15, 10);
        m.set(2, "DCC");
        m.set(4, "INTRUS");
        m.set(13, "DCC");
        expect(jokerCompatibilityError(ids(15), m, 10)).toBeNull();
    });
});

describe("nextChoiceCount", () => {
    it("décrémente quand la question supprimée est dans la colonne à choix", () => {
        expect(nextChoiceCount([1, 2, 3, 4], 2, 1)).toBe(1);
    });

    it("ne change rien pour une question libre ou absente", () => {
        expect(nextChoiceCount([1, 2, 3, 4], 2, 4)).toBe(2);
        expect(nextChoiceCount([1, 2, 3, 4], 2, 9)).toBe(2);
    });
});

describe("trimJokerDraw", () => {
    it("garde la plus grande composition 2/3 - 1/3 possible", () => {
        expect(trimJokerDraw([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [20, 21, 22, 23, 24, 25])).toEqual({
            questions: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 21, 22, 23, 24],
            choiceCount: 10,
        });
        expect(trimJokerDraw([1, 2, 3, 4], [20, 21, 22, 23])).toEqual({ questions: [1, 2, 3, 4, 20, 21], choiceCount: 4 });
    });
});
