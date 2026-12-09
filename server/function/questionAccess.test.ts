import { describe, it, expect, vi, beforeEach } from "vitest";

// Base factice : 1 = à moi (privée), 2 = approuvée d'un autre, 3 = privée d'un autre.
const { find } = vi.hoisted(() => {
    const DB = [
        { question_id: 1, creator: 7, status: "private" },
        { question_id: 2, creator: 9, status: "approved" },
        { question_id: 3, creator: 9, status: "private" },
    ];
    const find = vi.fn((filter: any) => {
        const userId = filter.$or[0].creator;
        const rows = DB.filter((q) => filter.question_id.$in.includes(q.question_id) && (q.creator === userId || q.status === "approved"));
        return { select: () => ({ lean: async () => rows }) };
    });
    return { find };
});
vi.mock("../Collection/questions", () => ({ QuestionModel: { find } }));

import { assertUsableQuestionIds, referencedQuestionIds } from "./questionAccess";

describe("referencedQuestionIds", () => {
    it("couvre questions, questionList, neutralQuestions et thèmes embarqués", () => {
        expect(referencedQuestionIds({ questions: [1], questionList: [2], neutralQuestions: [3], themes: [{ questions: [4, 1] }] }).sort())
            .toEqual([1, 2, 3, 4]);
    });
    it("couvre les cases d'un quizz Conquête", () => {
        expect(referencedQuestionIds({ cells: [{ question: 5, hint: "a" }, { question: 6, hint: "b" }] }).sort()).toEqual([5, 6]);
    });
});

describe("assertUsableQuestionIds", () => {
    beforeEach(() => { find.mockClear(); });

    it("accepte mes questions et les questions approuvées", async () => {
        await expect(assertUsableQuestionIds({ questions: [1, 2] }, 7)).resolves.toBeUndefined();
    });

    it("refuse la question privée d'un autre, y compris cachée dans un thème embarqué", async () => {
        await expect(assertUsableQuestionIds({ themes: [{ questions: [2, 3] }] }, 7)).rejects.toMatchObject({ status: 403 });
    });

    it("refuse un id inexistant", async () => {
        await expect(assertUsableQuestionIds({ questions: [404] }, 7)).rejects.toMatchObject({ status: 403 });
    });

    it("tolère une question déjà présente avant la modification, sans requête", async () => {
        await expect(assertUsableQuestionIds({ questions: [3] }, 7, [3])).resolves.toBeUndefined();
        expect(find).not.toHaveBeenCalled();
    });

    it("rejette un id non numérique", async () => {
        await expect(assertUsableQuestionIds({ questions: [{ $gt: 0 }] }, 7)).rejects.toMatchObject({ status: 400 });
    });
});
