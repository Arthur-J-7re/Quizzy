import { describe, it, expect } from "vitest";
import { duplicateForCreation } from "../../shared-types/duplicate";

describe("duplicateForCreation", () => {
    const quizz = {
        _id: "abc", __v: 0, __t: "PICKANDBAN", quizz_id: 81, creator: 122, createdAt: "2026-11-28",
        title: "Finale", private: false, status: "approved", played: 4, best_players: ["x"],
        mode: "PICKANDBAN", themes: [{ theme_id: 9, title: "Capitales" }], columns: 3,
    };

    it("retire l'identifiant, le créateur et les traces de la version d'origine", () => {
        const copy = duplicateForCreation(quizz, "quizz_id");
        for (const key of ["_id", "__v", "__t", "quizz_id", "creator", "createdAt", "played", "best_players"]) {
            expect(copy).not.toHaveProperty(key);
        }
    });

    it("la copie est privée et ne reprend pas le statut de publication", () => {
        const copy = duplicateForCreation(quizz, "quizz_id");
        expect(copy.private).toBe(true);
        expect(copy).not.toHaveProperty("status");
    });

    it("garde le contenu et marque le titre comme copie", () => {
        const copy = duplicateForCreation(quizz, "quizz_id");
        expect(copy).toMatchObject({ title: "Finale (copie)", mode: "PICKANDBAN", columns: 3, themes: [{ theme_id: 9, title: "Capitales" }] });
    });

    it("ne modifie pas l'objet d'origine", () => {
        duplicateForCreation(quizz, "quizz_id");
        expect(quizz.quizz_id).toBe(81);
        expect(quizz.private).toBe(false);
    });
});
