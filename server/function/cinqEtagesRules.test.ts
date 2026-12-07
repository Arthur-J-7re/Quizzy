import { describe, expect, it } from "vitest";
import { autoPick, dccForcedType, freeCells, isOver, nextTurn, pointsFor, rungForLevel } from "./cinqEtagesRules";
import { cinqEtagesQuizzError, sanitizeCinqEtagesSettings } from "../../shared-types/cinqEtages";

const board = (rows: boolean[][]) => rows;

describe("cinqEtagesRules", () => {
    it("range les niveaux par paires sur les 5 barreaux", () => {
        expect([1, 2, 3, 8, 9, 10].map(rungForLevel)).toEqual([0, 0, 1, 3, 4, 4]);
        expect(rungForLevel(0)).toBe(0);
        expect(rungForLevel(11)).toBe(4);
    });

    it("donne la valeur du barreau, 0 ou −valeur selon la pénalité", () => {
        expect(pointsFor(5, true, true)).toBe(5);
        expect(pointsFor(5, false, false)).toBe(0);
        expect(pointsFor(5, false, true)).toBe(-5);
    });

    it("choisit le barreau libre le plus bas, puis le plus petit thème", () => {
        const played = board([[true, false, false, false, false], [false, false, false, false, false]]);
        expect(autoPick(played)).toEqual({ theme: 1, rung: 0 });
        expect(autoPick(board([[true, true, true, true, true]]))).toBeNull();
    });

    it("s'arrête quand il reste moins de barreaux que de joueurs", () => {
        const three = board([[true, true, false, false, false]]);
        expect(freeCells(three)).toBe(3);
        expect(isOver(three, 3)).toBe(false);
        expect(isOver(board([[true, true, true, false, false]]), 3)).toBe(true);
    });

    it("passe au prochain joueur connecté, ou null si personne ne l'est", () => {
        expect(nextTurn(["a", "b", "c"], 0, (n) => n !== "b")).toBe(2);
        expect(nextTurn(["a", "b", "c"], 2, () => true)).toBe(0);
        expect(nextTurn(["a"], 0, () => false)).toBeNull();
    });

    it("sert les DCC en Carré ou en Cash selon le réglage et la marche", () => {
        expect(dccForcedType("AUTO", 2)).toBe("QCM");
        expect(dccForcedType("AUTO", 3)).toBe("CASH");
        expect(dccForcedType("CASH", 0)).toBe("CASH");
        expect(dccForcedType("CARRE", 4)).toBe("QCM");
    });

    it("assainit les réglages", () => {
        expect(sanitizeCinqEtagesSettings({ themes: 9, answerMs: "x", penalty: 1, dcc: "DUO" }))
            .toEqual({ themes: 6, answerMs: 20000, penalty: false, dcc: "AUTO" });
        expect(sanitizeCinqEtagesSettings(null)).toEqual({ themes: 4, answerMs: 20000, penalty: false, dcc: "AUTO" });
    });

    it("valide les thèmes d'un quizz Cinq Étages", () => {
        expect(cinqEtagesQuizzError([{ title: "A", questions: [1, 2, 3, 4] }])).toBe("Chaque thème doit avoir exactement 5 questions.");
        expect(cinqEtagesQuizzError([])).toBe("Ajoute au moins un thème.");
        expect(cinqEtagesQuizzError([{ title: "", questions: [1, 2, 3, 4, 5] }])).toBe("Chaque thème doit avoir un titre.");
        expect(cinqEtagesQuizzError([{ title: "A", questions: [1, 2, 3, 4, 5] }])).toBeNull();
    });
});
