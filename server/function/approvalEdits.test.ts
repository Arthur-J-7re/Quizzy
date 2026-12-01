import { describe, it, expect } from "vitest";
import { pickApprovalEdits } from "./questionManager";

describe("pickApprovalEdits", () => {
    it("garde les corrections de contenu, jette créateur, id, statut et rattachements", () => {
        const edits = pickApprovalEdits({ title: "Corrigé", answers: ["a"], creator: 1, question_id: 9, status: "private", folder_id: 3, quizz: [1], $where: "1" });
        expect(edits).toEqual({ title: "Corrigé", answers: ["a"] });
    });
});
