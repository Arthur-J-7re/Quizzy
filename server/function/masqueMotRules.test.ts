import { describe, it, expect } from "vitest";
import {
    DEFAULT_MASQUE_MOT_SETTINGS, emissionHasMasqueMot, masqueMotEmission, masqueMotRoomError,
    sanitizeMasqueMotSettings, splitQuestionWords, endsWithQuestionMark,
} from "../../shared-types/masqueMot";
import { isMasqueMotCorrect, masqueMotPoints } from "./masqueMotRules";

describe("Masque-mot : règles", () => {
    it("découpe en mots, ponctuation isolée collée", () => {
        expect(splitQuestionWords("Combien y a-t-il de tortues ninja ?")).toEqual(["Combien", "y", "a-t-il", "de", "tortues", "ninja"]);
        expect(splitQuestionWords("  « Titanic »   sort  en ? ")).toEqual(["« Titanic »", "sort", "en"]);
        expect(splitQuestionWords("Quelle est la capitale d'Italie?")).toEqual(["Quelle", "est", "la", "capitale", "d'", "Italie"]);
        expect(splitQuestionWords("Qu’il pleuve aujourd'hui, « l'eau » : quoi ?")).toEqual(["Qu’", "il", "pleuve", "aujourd'hui,", "« l'", "eau » :", "quoi"]);
        expect(endsWithQuestionMark("Qui est-ce ?")).toBe(true);
        expect(endsWithQuestionMark("Citez un fruit.")).toBe(false);
        expect(splitQuestionWords("")).toEqual([]);
    });

    it("barème : 100 − 10 × mots affichés", () => {
        expect(masqueMotPoints(3, true)).toBe(70);
        expect(masqueMotPoints(0, true)).toBe(100);
        expect(masqueMotPoints(2, false)).toBe(0);
    });

    it("correction de la réponse tapée", () => {
        expect(isMasqueMotCorrect({ mode: "QCM", choices: { ans1: "Pixar", ans2: "a", ans3: "b", ans4: "c" }, answer: 1 }, "  pixar ")).toBe(true);
        expect(isMasqueMotCorrect({ mode: "DCC", carre: { ans1: "x", ans2: "Rouille", ans3: "y", ans4: "z" }, answer: 2, cash: [] }, "rouillé")).toBe(true);
        expect(isMasqueMotCorrect({ mode: "DCC", carre: { ans1: "x", ans2: "Rouille", ans3: "y", ans4: "z" }, answer: 2, cash: ["Oxyde"] }, "oxyde")).toBe(true);
        expect(isMasqueMotCorrect({ mode: "FREE", answers: ["Quatre", "4"] }, "")).toBe(false);
        expect(isMasqueMotCorrect({ mode: "FREE", answers: ["Quatre", "4"] }, "4")).toBe(true);
        expect(isMasqueMotCorrect({ mode: "FREE", answers: ["Quatre"] }, "cinq")).toBe(false);
    });

    it("réglages assainis", () => {
        expect(sanitizeMasqueMotSettings({ rounds: 99, maskMs: 12345, guessMs: 30000, showTheme: "oui" })).toEqual({ rounds: 20, maskMs: null, guessMs: 30000, showTheme: false });
        expect(sanitizeMasqueMotSettings(undefined)).toEqual(DEFAULT_MASQUE_MOT_SETTINGS);
        expect(sanitizeMasqueMotSettings({ rounds: 3.7, maskMs: 60000, showTheme: true })).toEqual({ rounds: 3, maskMs: 60000, guessMs: null, showTheme: true });
    });

    it("étape réservée à son salon de 2 places", () => {
        expect(masqueMotRoomError(masqueMotEmission(DEFAULT_MASQUE_MOT_SETTINGS), 2)).toBeNull();
        expect(masqueMotRoomError(masqueMotEmission(DEFAULT_MASQUE_MOT_SETTINGS), 3)).toBe("Le Masque-mot se joue dans son propre salon, à deux.");
        const mixed = { steps: [{ mode: "LIST" }, { mode: "MASQUEMOT" }] };
        expect(masqueMotRoomError(mixed, 2)).toBe("Le Masque-mot se joue dans son propre salon, à deux.");
        expect(masqueMotRoomError({ steps: [{ mode: "POINTS" }] }, 8)).toBeNull();
        expect(emissionHasMasqueMot([{ mode: "LIST" }, { mode: "MASQUEMOT" }])).toBe(true);
        expect(emissionHasMasqueMot("n'importe quoi")).toBe(false);
    });
});
