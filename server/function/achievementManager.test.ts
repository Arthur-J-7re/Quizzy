import { describe, it, expect, vi, beforeEach } from "vitest";

const progress = new Map<number, any>();
const users = new Map<number, any>();
const userUpdates: any[] = [];
const readGate = { current: Promise.resolve() as Promise<unknown> };
const notify = vi.fn(async () => ({ success: true }));
const emitted: { userId: number; event: string; payload: any }[] = [];

vi.mock("../Collection/achievementProgress", () => ({
    AchievementProgressModel: {
        findOneAndUpdate: (filter: any, update: any, opts: any) => ({
            lean: async () => {
                const before = progress.get(filter.user_id);
                const doc = before ?? { user_id: filter.user_id, counters: {}, unlocked: [], grants: [] };
                const copy = structuredClone(doc);
                for (const [k, v] of Object.entries(update.$inc ?? {})) {
                    const name = k.replace("counters.", "");
                    doc.counters[name] = (doc.counters[name] ?? 0) + (v as number);
                }
                if (update.$set?.grants) doc.grants = update.$set.grants;
                progress.set(filter.user_id, doc);
                return opts.new ? doc : (before ? copy : null);
            },
        }),
        updateOne: async (filter: any, update: any) => {
            const doc = progress.get(filter.user_id);
            if (!doc || doc.unlocked.some((u: any) => u.id === filter["unlocked.id"].$ne)) return { modifiedCount: 0 };
            doc.unlocked.push(update.$push.unlocked);
            return { modifiedCount: 1 };
        },
        findOne: (filter: any) => ({ lean: async () => { await readGate.current; return progress.get(filter.user_id) ?? null; } }),
        find: (filter: any) => ({ lean: async () => { await readGate.current; return filter.user_id.$in.flatMap((id: number) => progress.get(id) ?? []); } }),
    },
}));
vi.mock("../Collection/user", () => ({
    default: {
        findOne: (filter: any) => ({ select: () => ({ lean: async () => users.get(filter.user_id) ?? null }) }),
        find: (filter: any) => ({ select: () => ({ lean: async () => filter.user_id.$in.flatMap((id: number) => users.has(id) ? [{ user_id: id, ...users.get(id) }] : []) }) }),
        updateOne: async (filter: any, update: any) => { userUpdates.push({ filter, update }); users.get(filter.user_id).avatar = update.$set.avatar; },
    },
}));
vi.mock("./notificationManager", () => ({ default: { create: (...a: unknown[]) => (notify as any)(...a) } }));
vi.mock("../social/emitter", () => ({ emitToUser: (userId: number, event: string, payload: any) => emitted.push({ userId, event, payload }) }));

import achievementManager from "./achievementManager";
import { ACHIEVEMENTS } from "../../shared-types/achievements";

const day = 86_400_000;
const avatar = { color: 0, shape: 0, eyes: 0, mouth: 0, accessory: 0, pattern: 0 };

describe("achievementManager", () => {
    beforeEach(() => {
        for (let id = 1; id <= 9; id++) achievementManager.invalidateAccess(id);
        readGate.current = Promise.resolve(); progress.clear(); users.clear(); userUpdates.length = 0; emitted.length = 0; notify.mockClear();
        users.set(1, { role: "user", createdAt: new Date(), avatar });
    });

    it("10 victoires débloquent wins1 puis wins10, une fois chacun", async () => {
        const got: string[] = [];
        for (let i = 0; i < 10; i++) got.push(...(await achievementManager.increment(1, "wins")));
        expect(got).toEqual(["wins1", "wins10"]);
    });

    it("deux increment concurrents ne donnent qu'une entrée unlocked", async () => {
        await Promise.all([achievementManager.increment(1, "wins"), achievementManager.increment(1, "wins")]);
        expect(progress.get(1).unlocked.filter((u: any) => u.id === "wins1")).toHaveLength(1);
        expect(emitted.filter((e) => e.event === "achievement:unlocked")).toHaveLength(1);
    });

    it("émet achievement:unlocked et crée la notification", async () => {
        await achievementManager.increment(1, "played");
        expect(emitted).toContainEqual({ userId: 1, event: "achievement:unlocked", payload: { id: "played1" } });
        expect(notify).toHaveBeenCalledWith(1, "achievement_unlocked", "Succès débloqué : Jouer une partie");
    });

    it("sans effet pour by <= 0, et ne lève jamais", async () => {
        expect(await achievementManager.increment(1, "wins", 0)).toEqual([]);
        expect(progress.size).toBe(0);
        users.set(2, {});
        await expect(achievementManager.increment(NaN, "wins")).resolves.toBeDefined();
    });

    it("getAccess : invité = null, superadmin signalé", async () => {
        expect(await achievementManager.getAccess(undefined)).toBeNull();
        users.set(3, { role: "superadmin", createdAt: new Date() });
        expect((await achievementManager.getAccess(3))?.superadmin).toBe(true);
    });

    it("checkSeniority : 366 jours débloquent senior1y, 300 non", async () => {
        users.set(4, { role: "user", createdAt: new Date(Date.now() - 366 * day) });
        users.set(5, { role: "user", createdAt: new Date(Date.now() - 300 * day) });
        await achievementManager.checkSeniority(4);
        await achievementManager.checkSeniority(5);
        expect(progress.get(4).unlocked.map((u: any) => u.id)).toEqual(["senior1y"]);
        expect(progress.get(5)?.unlocked ?? []).toEqual([]);
        expect((await achievementManager.summary(5)).counters.seniorityDays).toBe(300);
    });

    it("checkSeniority débloque senior1y puis « complete » une seule fois", async () => {
        const others = ACHIEVEMENTS.filter((x) => !x.hidden && x.id !== "senior1y").map((x) => ({ id: x.id, at: new Date() }));
        users.set(6, { role: "user", createdAt: new Date(Date.now() - 300 * day) });
        progress.set(6, { user_id: 6, counters: {}, unlocked: [...others], grants: [] });
        await achievementManager.increment(6, "wins");
        expect(progress.get(6).unlocked.map((u: any) => u.id)).not.toContain("complete");
        users.get(6).createdAt = new Date(Date.now() - 366 * day);
        await achievementManager.checkSeniority(6);
        await achievementManager.checkSeniority(6);
        await achievementManager.increment(6, "wins");
        const ids = progress.get(6).unlocked.map((u: any) => u.id);
        expect(ids.slice(-2)).toEqual(["senior1y", "complete"]);
        expect(ids.filter((id: string) => id === "complete")).toHaveLength(1);
        expect(emitted.filter((e) => e.payload.id === "complete")).toEqual([{ userId: 6, event: "achievement:unlocked", payload: { id: "complete" } }]);
        expect(notify).toHaveBeenCalledWith(6, "achievement_unlocked", "Succès débloqué : 100 %");
    });

    it("le cache d'accès est invalidé par increment", async () => {
        expect((await achievementManager.getAccess(1))?.unlocked).toEqual([]);
        await achievementManager.increment(1, "played");
        expect((await achievementManager.getAccess(1))?.unlocked).toEqual(["played1"]);
    });

    it("setGrants donne la couronne, notifie, puis la retirer réécrit l'avatar", async () => {
        await achievementManager.setGrants(1, ["crown"]);
        expect((await achievementManager.getAccess(1))?.grants).toEqual(["crown"]);
        expect(notify).toHaveBeenCalledWith(1, "cosmetic_granted", "Tu as reçu la couronne !");
        expect(emitted).toContainEqual({ userId: 1, event: "achievement:unlocked", payload: { grant: "crown" } });
        users.get(1).avatar = { ...avatar, accessory: 2 };
        await achievementManager.setGrants(1, []);
        expect(users.get(1).avatar.accessory).toBe(0);
    });

    it("getAccessMany : un accès par compte en une lecture", async () => {
        users.set(6, { role: "superadmin" });
        progress.set(1, { user_id: 1, counters: {}, unlocked: [{ id: "played1", at: new Date() }], grants: ["crown"] });
        const m = await achievementManager.getAccessMany([1, 6, 9]);
        expect(m.get(1)).toEqual({ unlocked: ["played1"], grants: ["crown"], superadmin: false });
        expect(m.get(6)?.superadmin).toBe(true);
        expect(m.get(9)?.unlocked).toEqual([]);
    });

    it("une lecture en vol n'écrit pas dans le cache après une invalidation", async () => {
        let release!: () => void;
        readGate.current = new Promise<void>((r) => { release = r; });
        const pending = achievementManager.getAccess(1); // lit l'ancien état (sans couronne)
        progress.set(1, { user_id: 1, counters: {}, unlocked: [], grants: ["crown"] });
        achievementManager.invalidateAccess(1);
        release();
        await pending;
        readGate.current = Promise.resolve();
        expect((await achievementManager.getAccess(1))?.grants).toEqual(["crown"]);
    });
});
