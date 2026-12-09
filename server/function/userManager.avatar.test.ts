import { describe, it, expect, vi } from "vitest";

vi.mock("../Collection/user", () => ({
    default: { findOne: () => ({ select: () => ({ lean: async () => ({ avatar: { color: 0, shape: 0, eyes: 0, mouth: 0, accessory: 2, pattern: 0 } }) }) }) },
}));
vi.mock("./achievementManager", () => ({ default: { getAccess: async () => ({ unlocked: [], grants: [], superadmin: false }) } }));

import userManager from "./userManager";

describe("userManager.getAvatar", () => {
    it("relit « Aucun » à la place d'une pièce devenue verrouillée, sans erreur", async () => {
        expect((await userManager.getAvatar(1))?.accessory).toBe(0);
    });
});
