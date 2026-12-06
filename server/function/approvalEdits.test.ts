import { describe, it, expect } from "vitest";
import { pickApprovalEdits, modelForMode } from "./questionManager";
import { QuestionModel, QCMModel, IntrusModel, FaceAFaceModel } from "../Collection/questions";

describe("pickApprovalEdits", () => {
    it("garde les corrections de contenu, jette créateur, id, statut et rattachements", () => {
        const edits = pickApprovalEdits({ title: "Corrigé", answers: ["a"], creator: 1, question_id: 9, status: "private", folder_id: 3, quizz: [1], $where: "1" });
        expect(edits).toEqual({ title: "Corrigé", answers: ["a"] });
    });
});

describe("modelForMode", () => {
    // Le modèle de base (strict) jetait sans erreur clues/entries : les corrections
    // admin d'une question Intrus ou Face à face n'étaient jamais enregistrées.
    it("prend le modèle propre à chaque format, Intrus et Face à face compris", () => {
        expect(modelForMode("INTRUS")).toBe(IntrusModel);
        expect(modelForMode("FACE_A_FACE")).toBe(FaceAFaceModel);
        expect(modelForMode("QCM")).toBe(QCMModel);
    });
    it("retombe sur le modèle de base pour un format inconnu", () => {
        expect(modelForMode("NOPE")).toBe(QuestionModel);
    });
});
