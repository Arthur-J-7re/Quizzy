import { describe, it, expect, vi, beforeEach } from "vitest";

const { updateMany, quizzFind } = vi.hoisted(() => ({
    updateMany: vi.fn(async () => ({ modifiedCount: 0 })),
    quizzFind: vi.fn(async () => [] as unknown[]),
}));
vi.mock("../Collection/questions", () => ({ QuestionModel: { updateMany } }));
vi.mock("../Collection/quizz", () => ({ QuizzModel: { find: quizzFind } }));

import questionManager from "./questionManager";
import { collectEmissionQuestionIds } from "./publicationStatus";

describe("envoi en validation en masse", () => {
    beforeEach(() => { updateMany.mockClear(); quizzFind.mockClear(); });

    it("ne passe en validation que mes questions privées", async () => {
        updateMany.mockResolvedValueOnce({ modifiedCount: 2 });
        expect(await questionManager.requestPublicationMany(7, [1, 2, 3, 3])).toEqual({ sent: 2, skipped: 1 });
        expect(updateMany).toHaveBeenCalledWith(
            { question_id: { $in: [1, 2, 3] }, creator: 7, status: "private" },
            { $set: { status: "pending" }, $unset: { rejectionReason: "" } },
        );
    });

    it("liste vide : rien n'est envoyé, pas de requête", async () => {
        expect(await questionManager.requestPublicationMany(7, [])).toEqual({ sent: 0, skipped: 0 });
        expect(updateMany).not.toHaveBeenCalled();
    });

    it("collectEmissionQuestionIds unit les questions des quizz fixes, ignore les étapes dynamiques", async () => {
        quizzFind.mockResolvedValueOnce([{ quizz_id: 4, questions: [1, 2] }, { quizz_id: 5, themes: [{ questions: [2, 9] }] }]);
        const ids = await collectEmissionQuestionIds({ steps: [{ quizz: 4 }, { quizz: 5 }, { quizz: 6, dynamicThemeStep: true }] });
        expect(ids.sort()).toEqual([1, 2, 9]);
        expect(quizzFind).toHaveBeenCalledWith({ quizz_id: { $in: [4, 5] } });
    });

    it("émission sans quizz fixe : aucune requête", async () => {
        expect(await collectEmissionQuestionIds({ steps: [{ mode: "POINTS" }] })).toEqual([]);
        expect(quizzFind).not.toHaveBeenCalled();
    });
});
