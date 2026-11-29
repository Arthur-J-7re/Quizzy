import { describe, it, expect } from "vitest";
import { remapEmbeddedThemes } from "./embeddedThemeIds";

const lib = [
    { theme_id: 9, title: "Capitales", questions: [1, 2, 3] },
    { theme_id: 17, title: "Football", questions: [4, 5] },
    { theme_id: 30, title: "Doublon", questions: [6] },
    { theme_id: 31, title: "Doublon", questions: [7] },
];

describe("remapEmbeddedThemes", () => {
    it("rend à chaque copie l'id de son thème de bibliothèque (même titre, mêmes questions)", () => {
        const res = remapEmbeddedThemes({ themes: [{ theme_id: 133, title: "Capitales", questions: [3, 1, 2] }, { theme_id: 135, title: "Football", questions: [4, 5] }] }, lib);
        expect(res?.themes.map((t) => t.theme_id)).toEqual([9, 17]);
    });

    it("recale le thème mystère sur le nouvel id", () => {
        const res = remapEmbeddedThemes({ themes: [{ theme_id: 133, title: "Capitales", questions: [1, 2, 3] }], mysteryThemeId: 133 }, lib);
        expect(res?.mysteryThemeId).toBe(9);
    });

    it("titre ambigu : départage par les questions, sinon copie laissée telle quelle", () => {
        const res = remapEmbeddedThemes({ themes: [{ theme_id: 140, title: "Doublon", questions: [7] }, { theme_id: 141, title: "Doublon", questions: [99] }] }, lib);
        expect(res?.themes.map((t) => t.theme_id)).toEqual([31, 141]);
    });

    it("rien à changer → null", () => {
        expect(remapEmbeddedThemes({ themes: [{ theme_id: 9, title: "Capitales", questions: [1, 2, 3] }] }, lib)).toBeNull();
        expect(remapEmbeddedThemes({ themes: [{ theme_id: 200, title: "Inconnu", questions: [] }] }, lib)).toBeNull();
    });

    it("n'introduit jamais deux fois le même id dans un quizz", () => {
        const res = remapEmbeddedThemes({ themes: [{ theme_id: 133, title: "Capitales", questions: [1, 2, 3] }, { theme_id: 9, title: "Autre", questions: [] }] }, lib);
        expect(res).toBeNull();
    });
});
