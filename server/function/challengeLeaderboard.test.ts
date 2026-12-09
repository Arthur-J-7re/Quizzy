import { describe, it, expect, vi, beforeEach } from "vitest";

const quizzes: any[] = [];
const attempts: any[] = [];

vi.mock("../Collection/quizz", () => ({
    ListQuizzModel: {
        find: (q: any) => {
            let rows = quizzes.filter((x) => x.challenge === q.challenge && (!q.title || q.title.$regex.test(x.title)));
            const chain: any = {
                sort: () => { rows = [...rows].sort((a, b) => b.challengeApprovedAt - a.challengeApprovedAt); return chain; },
                lean: async () => rows,
            };
            return chain;
        },
    },
}));
vi.mock("../Collection/challengeAttempt", () => ({
    default: { find: (q: any) => ({ lean: async () => attempts.filter((a) => a.finishedAt && q.quizz_id.$in.includes(a.quizz_id)) }) },
}));
vi.mock("../Collection/user", () => ({
    default: { find: (q: any) => ({ lean: async () => q.user_id.$in.map((id: number) => ({ user_id: id, username: `joueur${id}`, avatar: { color: 0, shape: 0, eyes: 0, mouth: 0, accessory: 2, pattern: 0 } })) }) },
}));

// Aucun accès aux pièces : l'accessoire 2 (réservé à un succès) doit ressortir à 0.
vi.mock("./achievementManager", () => ({ default: { getAccessMany: async (ids: number[]) => new Map(ids.map((id) => [id, null])) } }));

import { challengeLeaderboard } from "./challengeLeaderboard";
import { listApprovedChallenges } from "./challengeManager";

describe("classement et liste des défis", () => {
    beforeEach(() => {
        quizzes.length = 0; attempts.length = 0;
        quizzes.push(
            { quizz_id: 1, title: "Capitales", creator: 9, challenge: "approved", questions: [1, 2, 3, 4, 5], challengeApprovedAt: 1 },
            { quizz_id: 2, title: "Football", creator: 9, challenge: "approved", questions: [1, 2, 3, 4, 5, 6], challengeApprovedAt: 2 },
        );
        attempts.push(
            { user_id: 3, quizz_id: 1, points: 900, finishedAt: new Date() },
            { user_id: 3, quizz_id: 2, points: 500, finishedAt: new Date() },
            { user_id: 4, quizz_id: 1, points: 1000, finishedAt: new Date() },
        );
    });

    it("les avatars du classement et des cartes sont restreints aux pièces permises", async () => {
        expect((await challengeLeaderboard()).rows[0].avatar?.accessory).toBe(0);
        expect((await listApprovedChallenges(undefined, {}))[0].creator.avatar?.accessory).toBe(0);
    });

    it("additionne les points des défis approuvés", async () => {
        const board = await challengeLeaderboard();
        expect(board.rows.map((r) => [r.userId, r.points, r.challenges, r.rank])).toEqual([[3, 1400, 2, 1], [4, 1000, 1, 2]]);
    });

    it("un défi retiré ne compte plus, et recompte une fois réapprouvé", async () => {
        quizzes[1].challenge = "pending";
        expect((await challengeLeaderboard()).rows[0]).toMatchObject({ userId: 4, points: 1000 });
        quizzes[1].challenge = "approved";
        expect((await challengeLeaderboard()).rows[0]).toMatchObject({ userId: 3, points: 1400 });
    });

    it("ligne du joueur hors du top 50", async () => {
        attempts.length = 0;
        for (let i = 0; i < 55; i++) attempts.push({ user_id: 100 + i, quizz_id: 1, points: 1000 - i, finishedAt: new Date() });
        attempts.push({ user_id: 7, quizz_id: 1, points: 10, finishedAt: new Date() });
        const board = await challengeLeaderboard(7);
        expect(board.rows).toHaveLength(50);
        expect(board.me).toMatchObject({ userId: 7, rank: 56 });
        expect((await challengeLeaderboard(100)).me).toBeNull();
    });

    it("liste : plus récents d'abord, mes points, filtre pas encore joués", async () => {
        const all = await listApprovedChallenges(4, {});
        expect(all.map((c) => [c.quizzId, c.myPoints, c.players, c.questionCount])).toEqual([[2, null, 1, 6], [1, 1000, 2, 5]]);
        const todo = await listApprovedChallenges(4, { notPlayed: true });
        expect(todo.map((c) => c.quizzId)).toEqual([2]);
        const found = await listApprovedChallenges(undefined, { search: "capi" });
        expect(found.map((c) => c.quizzId)).toEqual([1]);
    });
});
