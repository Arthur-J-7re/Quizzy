import { describe, it, expect, vi } from "vitest";

const couronne = { color: 0, shape: 0, eyes: 0, mouth: 0, accessory: 2, pattern: 0 };
vi.mock("../Collection/user", () => ({
    default: {
        findOne: () => ({ select: () => ({ lean: async () => ({ avatar: couronne }) }) }),
        find: () => ({ select: () => ({ limit: () => ({ lean: async () => [{ user_id: 7, username: "ami", avatar: couronne }] }), lean: async () => [{ user_id: 7, username: "ami", avatar: couronne }] }) }),
    },
}));
const none = { unlocked: [], grants: [], superadmin: false };
vi.mock("./achievementManager", () => ({
    default: { getAccess: async () => none, getAccessMany: async (ids: number[]) => new Map(ids.map((id) => [id, none])) },
}));

import userManager from "./userManager";

describe("avatars restreints à la lecture", () => {
    it("getAvatar relit « Aucun » à la place d'une pièce verrouillée", async () => {
        expect((await userManager.getAvatar(1))?.accessory).toBe(0);
    });

    it("un profil d'ami qui porte la couronne sans grant revient avec l'accessoire à 0", async () => {
        expect((await userManager.getProfiles([7])).get(7)?.avatar?.accessory).toBe(0);
        expect((await userManager.searchUsers("am", 1))[0].avatar?.accessory).toBe(0);
    });
});
