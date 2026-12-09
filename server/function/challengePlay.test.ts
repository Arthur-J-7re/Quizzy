import { describe, it, expect, vi, beforeEach } from "vitest";

const quizzes = new Map<number, any>();
const attempts: any[] = [];
const questionDocs = new Map<number, any>();

vi.mock("../Collection/quizz", () => ({
    QuizzModel: { findOne: (q: any) => ({ lean: async () => quizzes.get(q.quizz_id) ?? null }) },
}));
vi.mock("../Collection/challengeAttempt", () => ({
    default: {
        findOne: (q: any) => ({ lean: async () => attempts.find((a) => Object.entries(q).every(([k, v]) => a[k] === v)) ?? null }),
        create: vi.fn(async (doc: any) => { attempts.push({ ...doc }); return doc; }),
        updateOne: async (q: any, update: any) => {
            const a = attempts.find((x) => x.attempt_id === q.attempt_id);
            if (!a || (q.finishedAt?.$exists === false && a.finishedAt)) return { modifiedCount: 0 };
            Object.assign(a, update.$set);
            return { modifiedCount: 1 };
        },
    },
}));
vi.mock("../Collection/questions", () => ({
    QuestionModel: { findOne: (q: any) => ({ lean: async () => questionDocs.get(q.question_id) ?? null }) },
}));

const increment = vi.fn();
vi.mock("./achievementManager", () => ({ default: { increment: (...a: unknown[]) => increment(...a) } }));

import ChallengeAttempt from "../Collection/challengeAttempt";
import { answerQuestion, nextQuestion, startChallenge } from "./challengePlay";

const qcm = (id: number) => ({ question_id: id, mode: "QCM", title: `Q${id}`, choices: { ans1: "a", ans2: "b", ans3: "c", ans4: "d" }, answer: 1, creator: 9, status: "approved" });

describe("challengePlay", () => {
    beforeEach(() => {
        quizzes.clear(); attempts.length = 0; questionDocs.clear();
        vi.mocked(ChallengeAttempt.create).mockClear();
        increment.mockClear();
        quizzes.set(1, { quizz_id: 1, mode: "LIST", creator: 9, title: "Capitales", challenge: "approved", questions: [1, 2], answerDurationMs: 20000, forcedType: "ALL" });
        questionDocs.set(1, qcm(1));
        questionDocs.set(2, qcm(2));
    });

    it("créateur et invité jouent sans points", async () => {
        expect(await startChallenge(1, "user:9", 9)).toMatchObject({ ranked: false, unrankedReason: "creator" });
        expect(await startChallenge(1, "guest:a")).toMatchObject({ ranked: false, unrankedReason: "guest" });
        expect(ChallengeAttempt.create).not.toHaveBeenCalled();
        expect(increment).not.toHaveBeenCalled();
    });

    it("un défi non approuvé est introuvable pour les autres", async () => {
        quizzes.get(1).challenge = "pending";
        await expect(startChallenge(1, "user:3", 3)).rejects.toMatchObject({ status: 404 });
    });

    it("la question servie n'a pas sa réponse", async () => {
        const start = await startChallenge(1, "user:3", 3);
        const q: any = await nextQuestion(start.attemptId, "user:3");
        expect(q.question).not.toHaveProperty("answer");
        expect(q.question).not.toHaveProperty("creator");
        expect(q).toMatchObject({ index: 0, total: 2, durationMs: 20000 });
    });

    it("partie classée complète : points enregistrés, puis rejouer ne compte plus", async () => {
        const start = await startChallenge(1, "user:3", 3);
        expect(start).toMatchObject({ ranked: true, unrankedReason: null });
        await nextQuestion(start.attemptId, "user:3");
        const r1 = await answerQuestion(start.attemptId, "user:3", 1);
        expect(r1).toMatchObject({ correct: true, finished: false });
        expect(r1.correctAnswer).toMatchObject({ answer: 1 });
        await nextQuestion(start.attemptId, "user:3");
        const r2 = await answerQuestion(start.attemptId, "user:3", 3);
        expect(r2).toMatchObject({ correct: false, finished: true, points: 0 });
        expect(attempts[0].points).toBe(r2.total);
        expect(attempts[0].finishedAt).toBeTruthy();
        expect(r2.total).toBeGreaterThanOrEqual(400);

        expect(increment.mock.calls).toEqual([[3, "challenges"]]); // une seule fois, même après la requête de fin

        expect(await nextQuestion(start.attemptId, "user:3")).toEqual({ finished: true, points: r2.total, correct: 1 });

        const again = await startChallenge(1, "user:3", 3);
        expect(again).toMatchObject({ ranked: false, unrankedReason: "alreadyPlayed", myPoints: r2.total });
    });

    it("reprendre une tentative classée en cours ne crée pas de seconde chance", async () => {
        const start = await startChallenge(1, "user:3", 3);
        const resumed = await startChallenge(1, "user:3", 3);
        expect(resumed.attemptId).toBe(start.attemptId);
        expect(resumed.ranked).toBe(true);
        expect(ChallengeAttempt.create).toHaveBeenCalledTimes(1);
    });

    it("les questions sont figées au départ", async () => {
        const start = await startChallenge(1, "user:3", 3);
        quizzes.get(1).questions = [2];
        const q: any = await nextQuestion(start.attemptId, "user:3");
        expect(q.question.question_id).toBe(1);
        expect(q.total).toBe(2);
    });

    it("refuse la partie d'un autre joueur", async () => {
        const start = await startChallenge(1, "user:3", 3);
        await expect(nextQuestion(start.attemptId, "user:4")).rejects.toMatchObject({ status: 403 });
    });
});
