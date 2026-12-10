import { describe, it, expect, vi } from "vitest";

const getAccess = vi.hoisted(() => vi.fn());
const updateAvatar = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../function/achievementManager", () => ({ default: { getAccess, checkSeniority: async () => {}, summary: async () => ({}) } }));
vi.mock("../function/userManager", () => ({ default: { updateAvatar } }));
vi.mock("../function/creationsSummary", () => ({ getCreationsSummary: async () => ({}) }));
vi.mock("../utils/jwt", () => ({ default: { verifyToken: (_q: any, _r: any, next: any) => next() } }));

import routes from "./userRoutes";

const avatar = { color: 0, shape: 0, eyes: 0, mouth: 0, accessory: 0, pattern: 0 };

/** Appelle le dernier maillon de la route (après verifyToken) et renvoie l'erreur passée à next, ou la réponse. */
async function putAvatar(body: unknown) {
    const layer: any = (routes as any).stack.find((l: any) => l.route?.path === "/avatar" && l.route.methods.put);
    const handler = layer.route.stack.at(-1).handle;
    return new Promise<{ error?: any; json?: any }>((resolve) => {
        handler({ user: { id: 1 }, body }, { json: (json: any) => resolve({ json }) }, (error: any) => resolve({ error }));
    });
}

describe("PUT /user/avatar", () => {
    it("refuse une pièce non débloquée avec 400", async () => {
        getAccess.mockResolvedValue({ unlocked: [], grants: [], superadmin: false });
        const { error } = await putAvatar({ avatar: { ...avatar, accessory: 2 } });
        expect(error.status ?? error.statusCode).toBe(400);
        expect(error.message).toBe("Cette pièce n'est pas encore débloquée.");
        expect(updateAvatar).not.toHaveBeenCalled();
    });

    it("refuse la forme point d'interrogation sans la mission cachée", async () => {
        getAccess.mockResolvedValue({ unlocked: [], grants: [], superadmin: false });
        const { error } = await putAvatar({ avatar: { ...avatar, shape: 5 } });
        expect(error.status ?? error.statusCode).toBe(400);
    });

    it("accepte la pièce une fois la couronne donnée", async () => {
        getAccess.mockResolvedValue({ unlocked: [], grants: ["crown"], superadmin: false });
        const { json } = await putAvatar({ avatar: { ...avatar, accessory: 2 } });
        expect(json.avatar.accessory).toBe(2);
    });
});
