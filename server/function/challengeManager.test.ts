import { describe, it, expect, vi, beforeEach } from "vitest";

const quizzes = new Map<number, any>();
const updates: { filter: any; update: any }[] = [];
const notify = vi.fn();
let blocking = 0;

vi.mock("../Collection/quizz", () => {
    const findOne = (q: any) => ({ lean: async () => quizzes.get(q.quizz_id) ?? null });
    const updateOne = async (filter: any, update: any) => { updates.push({ filter, update }); };
    const updateMany = async (filter: any, update: any) => { updates.push({ filter, update }); };
    return { QuizzModel: { findOne }, ListQuizzModel: { findOne, updateOne, updateMany, find: () => ({ lean: async () => [] }) } };
});
vi.mock("./publicationStatus", () => ({ getQuizzBlockingCount: async () => blocking }));
vi.mock("./notificationManager", () => ({ default: { create: (...args: unknown[]) => notify(...args) } }));

import { approveChallenge, markChallengeEdited, proposeChallenge, requeueChallengesWithQuestions } from "./challengeManager";

const list = (n: number, extra: object = {}) => ({ quizz_id: 1, creator: 9, title: "Capitales", mode: "LIST", questions: Array.from({ length: n }, (_, i) => i + 1), challenge: "none", ...extra });

describe("challengeManager", () => {
    beforeEach(() => { quizzes.clear(); updates.length = 0; notify.mockReset(); blocking = 0; });

    it("refuse un défi de moins de 5 questions", async () => {
        quizzes.set(1, list(4));
        await expect(proposeChallenge(1, 9)).rejects.toThrow("Un défi doit compter au moins 5 questions.");
    });

    it("refuse si des questions ne sont pas publiques", async () => {
        quizzes.set(1, list(6));
        blocking = 2;
        await expect(proposeChallenge(1, 9)).rejects.toThrow("2 question(s) ne sont pas encore publiques.");
    });

    it("refuse un quizz qui n'est pas une Liste", async () => {
        quizzes.set(1, list(6, { mode: "GRID" }));
        await expect(proposeChallenge(1, 9)).rejects.toThrow("Seul un quizz Liste peut devenir un défi.");
    });

    it("accepte 5 questions publiques : en attente et public", async () => {
        quizzes.set(1, list(5));
        await proposeChallenge(1, 9);
        expect(updates[0].update.$set).toMatchObject({ challenge: "pending", private: false });
    });

    it("modifier un défi approuvé le remet en attente, pas un quizz ordinaire", async () => {
        quizzes.set(1, list(5, { challenge: "approved" }));
        await markChallengeEdited(1);
        expect(updates[0].update.$set).toMatchObject({ challenge: "pending" });
        updates.length = 0;
        quizzes.set(1, list(5));
        await markChallengeEdited(1);
        expect(updates).toHaveLength(0);
    });

    it("une question qui n'est plus publique remet ses défis en attente", async () => {
        await requeueChallengesWithQuestions([7]);
        expect(updates[0].filter).toEqual({ challenge: "approved", questions: { $in: [7] } });
        expect(updates[0].update.$set).toMatchObject({ challenge: "pending" });
    });

    it("approuver revérifie que toutes les questions sont publiques", async () => {
        quizzes.set(1, list(5, { challenge: "pending" }));
        blocking = 1;
        await expect(approveChallenge(1)).rejects.toThrow("1 question(s) ne sont pas encore publiques.");
        expect(updates).toHaveLength(0);
    });

    it("approuver notifie le créateur", async () => {
        quizzes.set(1, list(5, { challenge: "pending" }));
        await approveChallenge(1);
        expect(updates[0].update.$set).toMatchObject({ challenge: "approved" });
        expect(notify).toHaveBeenCalledWith(9, "challenge_approved", expect.stringContaining("Capitales"), expect.anything());
    });
});
