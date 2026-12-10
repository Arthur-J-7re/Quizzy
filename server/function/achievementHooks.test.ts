import { describe, it, expect, vi, beforeEach } from "vitest";

const increment = vi.hoisted(() => vi.fn());
const questions = vi.hoisted(() => new Map<number, any>());
const friendships = vi.hoisted(() => new Map<number, any>());

vi.mock("./achievementManager", () => ({ default: { increment: (...a: unknown[]) => increment(...a) } }));
vi.mock("./notificationManager", () => ({ default: { create: async () => {}, removeFriendRequest: async () => {} } }));
vi.mock("./userManager", () => ({ default: { getUsernameById: async () => "Zoé" } }));
vi.mock("../Collection/friendship", () => ({
    default: {
        findOne: async (q: any) => friendships.get(q.friendship_id) ?? null,
        updateOne: async (q: any, u: any) => { Object.assign(friendships.get(q.friendship_id), u.$set); },
    },
}));
// Le modèle de base filtre sur `approvalCounted: { $ne: true }` : on imite ce filtre atomique.
const model = vi.hoisted(() => ({
    findOne: () => ({ select: () => ({ where: (_f: string) => ({ equals: async (id: number) => questions.get(id) ?? null }) }) }),
    updateOne: async (q: any, u: any) => {
        const doc = questions.get(q.question_id);
        if (!doc || (q.approvalCounted?.$ne === true && doc.approvalCounted === true)) return { modifiedCount: 0 };
        Object.assign(doc, u.$set);
        return { modifiedCount: 1 };
    },
}));
vi.mock("../Collection/questions", () => ({
    QuestionModel: model, QCMModel: model, FreeModel: model, DCCModel: model, VFModel: model, IntrusModel: model, FaceAFaceModel: model,
}));
vi.mock("./tagManager", () => ({ default: { resolveTags: async () => [] } }));
vi.mock("../Collection/quizz", () => ({ QuizzModel: {}, ListQuizzModel: {} }));
vi.mock("../Collection/user", () => ({ default: {} }));
vi.mock("../Collection/emission", () => ({ default: {} }));

import friendshipManager from "./friendshipManager";
import questionManager from "./questionManager";

describe("succès : amis et questions validées", () => {
    beforeEach(() => { increment.mockClear(); questions.clear(); friendships.clear(); });

    it("une amitié acceptée compte pour les deux comptes", async () => {
        friendships.set(1, { friendship_id: 1, requester: 4, recipient: 7, status: "pending" });
        await friendshipManager.acceptRequest(1, 7);
        expect(increment.mock.calls).toEqual([[7, "friends"], [4, "friends"]]);
    });

    it("une demande refusée à tort (déjà acceptée) ne compte pas", async () => {
        friendships.set(1, { friendship_id: 1, requester: 4, recipient: 7, status: "accepted" });
        await expect(friendshipManager.acceptRequest(1, 7)).rejects.toMatchObject({ status: 409 });
        expect(increment).not.toHaveBeenCalled();
    });

    it("la 1re approbation compte pour l'auteur, pas la suivante", async () => {
        questions.set(9, { question_id: 9, creator: 3, title: "Q", mode: "QCM" });
        await questionManager.approveQuestion(9);
        await questionManager.approveQuestion(9);
        expect(increment.mock.calls).toEqual([[3, "questionsApproved"]]);
    });
});
