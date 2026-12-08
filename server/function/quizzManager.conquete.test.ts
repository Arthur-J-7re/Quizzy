import { describe, it, expect, vi, beforeEach } from "vitest";

const { create, updateOne } = vi.hoisted(() => ({ create: vi.fn(), updateOne: vi.fn() }));

vi.mock("../Collection/quizz", () => {
    const stub = {};
    return {
        QuizzModel: stub, ListQuizzModel: stub, GridQuizzModel: stub, PickAndBanQuizzModel: stub, CinqEtagesQuizzModel: stub,
        TimerQuizzModel: stub, FourInARowQuizzModel: stub, CoupParCoupQuizzModel: stub, FaceAFaceQuizzModel: stub,
        NinePointsQuizzModel: stub, JokerQuizzModel: stub,
        ConqueteQuizzModel: { create, updateOne },
    };
});

import quizzManager from "./quizzManager";

const cells = (n: number, hint = "Paris") => Array.from({ length: n }, (_, i) => ({ question: i + 1, hint }));
const base = { creator: 1, title: "T", tags: [], private: false, mode: "CONQUETE" };
const ERR = "Chaque case doit avoir une question et un indice.";

describe("quizzManager Conquête", () => {
    beforeEach(() => { create.mockReset(); updateOne.mockReset(); });

    it("crée un quizz 5×5 valide", async () => {
        create.mockResolvedValue({ quizz_id: 7, creator: 1 });
        const res = await quizzManager.createQuizz({ ...base, size: 5, cells: cells(25) });
        expect(res).toEqual({ success: true, quizz_id: 7, creator: 1 });
        const arg = create.mock.calls[0][0];
        expect(arg.mode).toBe("CONQUETE");
        expect(arg.size).toBe(5);
        expect(arg.cells).toHaveLength(25);
    });

    it("enregistre l'indice sans espaces autour", async () => {
        create.mockResolvedValue({ quizz_id: 7, creator: 1 });
        await quizzManager.createQuizz({ ...base, size: 5, cells: cells(25, "  Paris  ") });
        expect(create.mock.calls[0][0].cells[0]).toEqual({ question: 1, hint: "Paris" });
    });

    it("refuse une création à 24 cases", async () => {
        const res = await quizzManager.createQuizz({ ...base, size: 5, cells: cells(24) });
        expect(res).toEqual({ success: false, error: ERR });
        expect(create).not.toHaveBeenCalled();
    });

    it("refuse une mise à jour à 24 cases", async () => {
        const res = await quizzManager.updateQuizz({ ...base, quizz_id: 3, size: 5, cells: cells(24) });
        expect(res).toEqual({ success: false, error: ERR });
        expect(updateOne).not.toHaveBeenCalled();
    });

    it("met à jour avec les cases normalisées", async () => {
        const res = await quizzManager.updateQuizz({ ...base, quizz_id: 3, size: 5, cells: cells(25, " x ") });
        expect(res.success).toBe(true);
        expect(updateOne.mock.calls[0][1].$set.cells[0].hint).toBe("x");
    });
});
