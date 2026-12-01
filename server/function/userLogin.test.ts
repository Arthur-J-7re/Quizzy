import { describe, it, expect, vi, beforeEach } from "vitest";

const { findResult, comparePassword } = vi.hoisted(() => ({
    findResult: { current: null as any },
    comparePassword: vi.fn(async (password: string, hash: string) => hash === "vrai-hash" && password === "bon"),
}));
vi.mock("../Collection/user", () => ({
    default: { findOne: () => ({ select: () => ({ where: () => ({ equals: async () => findResult.current }) }) }) },
}));
vi.mock("../utils/encryptPassword", () => ({ hashPassword: async () => "hash-factice", comparePassword }));
vi.mock("../utils/jwt", () => ({ signUserToken: () => "jwt" }));

import userManager from "./userManager";

describe("login", () => {
    beforeEach(() => { comparePassword.mockClear(); });

    it("compte inexistant : compare quand même un hash (même délai), puis refuse", async () => {
        findResult.current = null;
        const r = await userManager.login({ username: "personne", password: "x" });
        expect(r.success).toBe(false);
        expect(comparePassword).toHaveBeenCalledWith("x", "hash-factice");
    });

    it("même message d'erreur pour un mauvais mot de passe", async () => {
        findResult.current = { user_id: 1, username: "alice", password: "vrai-hash" };
        const r = await userManager.login({ username: "alice", password: "mauvais" });
        expect(r).toEqual({ success: false, message: "Mauvais mot de passe ou identifiant." });
    });

    it("bon mot de passe : renvoie le pseudo stocké, même en connexion par e-mail", async () => {
        findResult.current = { user_id: 1, username: "alice", password: "vrai-hash" };
        const r = await userManager.login({ username: "alice@exemple.fr", password: "bon" });
        expect(r.success && r.data).toMatchObject({ id: 1, username: "alice", role: "user" });
    });
});
