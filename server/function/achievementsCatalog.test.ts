import { describe, it, expect } from "vitest";
import {
    ACHIEVEMENTS, RESERVED_PIECES, canUsePiece, newlyReached, pieceStatus, restrictAvatar, sortPieces,
} from "../../shared-types/achievements";
import { AVATAR_KEYS, AVATAR_OPTION_COUNTS, defaultAvatar } from "../../shared-types/avatar";

const acc = (index: number) => ({ trait: "accessory" as const, index });
const noAccess = { unlocked: [], grants: [], superadmin: false };

describe("catalogue des succès", () => {
    it("toutes les pièces sont dans les bornes des traits", () => {
        const refs = [...ACHIEVEMENTS.map((a) => a.reward), ...Object.values(RESERVED_PIECES)];
        for (const r of refs) expect(r.index).toBeLessThan(AVATAR_OPTION_COUNTS[r.trait]);
    });

    it("aucune pièce n'a deux statuts", () => {
        const seen = new Set<string>();
        for (const r of [...ACHIEVEMENTS.map((a) => a.reward), ...Object.values(RESERVED_PIECES)]) {
            const k = `${r.trait}${r.index}`;
            expect(seen.has(k), k).toBe(false);
            seen.add(k);
            expect(pieceStatus(r).kind).not.toBe("free");
        }
    });

    it("invité : seulement les pièces libres", () => {
        expect(canUsePiece(null, acc(2))).toBe(false);
        expect(canUsePiece(null, acc(1))).toBe(true);
    });

    it("succès, accord admin et super-admin", () => {
        const a = { ...noAccess, unlocked: ["wins1"] };
        expect(canUsePiece(a, acc(8))).toBe(true);
        expect(canUsePiece(a, acc(16))).toBe(false);
        expect(canUsePiece({ ...noAccess, grants: ["crown"] }, acc(2))).toBe(true);
        expect(canUsePiece({ ...noAccess, superadmin: true }, acc(26))).toBe(true);
    });

    it("restrictAvatar ramène les pièces interdites à 0", () => {
        const base = { color: 0, shape: 0, eyes: 9, mouth: 0, accessory: 2, pattern: 6 };
        // Cyclope (yeux 9) : mission Pick & Ban, fermé aux invités comme le reste.
        expect(restrictAvatar(base, null)).toEqual({ ...base, eyes: 0, accessory: 0, pattern: 0 });
        expect(restrictAvatar(base, { ...noAccess, superadmin: true })).toEqual(base);
    });

    it("missions de mode : chaque pièce n'est la récompense que d'un seul succès", () => {
        expect(pieceStatus({ trait: "shape", index: 4 })).toEqual({ kind: "achievement", achievementId: "pickBan10" });
        expect(pieceStatus({ trait: "eyes", index: 9 })).toEqual({ kind: "achievement", achievementId: "pickBan1" });
        expect(pieceStatus({ trait: "mouth", index: 7 })).toEqual({ kind: "achievement", achievementId: "list1" });
        const rewards = ACHIEVEMENTS.map((x) => `${x.reward.trait}:${x.reward.index}`);
        expect(new Set(rewards).size).toBe(rewards.length);
        // Une récompense ne peut pas être aussi libre, sinon le succès ne débloquerait rien.
        for (const x of ACHIEVEMENTS) expect(pieceStatus(x.reward).kind).toBe("achievement");
    });

    it("newlyReached ignore les succès déjà débloqués", () => {
        expect(newlyReached({ wins: 10 }, ["wins1"])).toEqual(["wins10"]);
    });

    it("forme 5 (point d'interrogation) : récompense de la mission cachée, formes 0 à 3 et 6 libres", () => {
        expect(pieceStatus({ trait: "shape", index: 5 })).toEqual({ kind: "achievement", achievementId: "complete" });
        for (const i of [0, 1, 2, 3, 6]) expect(pieceStatus({ trait: "shape", index: i }).kind).toBe("free");
        const base = { color: 0, shape: 5, eyes: 0, mouth: 0, accessory: 0, pattern: 0 };
        expect(restrictAvatar(base, null).shape).toBe(0);
        expect(restrictAvatar(base, { ...noAccess, unlocked: ["complete"] }).shape).toBe(5);
    });

    it("newlyReached : « complete » quand tous les succès visibles sont là, quel que soit le dernier", () => {
        const visible = ACHIEVEMENTS.filter((x) => !x.hidden).map((x) => x.id);
        expect(ACHIEVEMENTS.find((x) => x.id === "complete")?.hidden).toBe(true);
        expect(newlyReached({}, visible.filter((id) => id !== "friends3"))).toEqual([]);
        expect(newlyReached({ friends: 3 }, visible.filter((id) => id !== "friends3"))).toEqual(["friends3", "complete"]);
        expect(newlyReached({}, visible)).toEqual(["complete"]);
        expect(newlyReached({ completed: 5 }, [...visible, "complete"])).toEqual([]);
    });

    it("chaque index valide a un statut connu, hors bornes réservé au super-admin", () => {
        for (const trait of ["accessory", "pattern", "shape"] as const) {
            for (let index = 0; index < AVATAR_OPTION_COUNTS[trait]; index++) {
                expect(pieceStatus({ trait, index }).kind, `${trait} ${index}`).not.toBe("unknown");
            }
            const out = { trait, index: AVATAR_OPTION_COUNTS[trait] };
            expect(pieceStatus(out).kind).toBe("unknown");
            expect(canUsePiece(null, out)).toBe(false);
            expect(canUsePiece({ ...noAccess, unlocked: ACHIEVEMENTS.map((x) => x.id) }, out)).toBe(false);
            expect(canUsePiece({ ...noAccess, superadmin: true }, out)).toBe(true);
        }
    });

    it("l'avatar par défaut n'a que des accessoires libres et ne change aucun autre trait", () => {
        const hash = (t: string) => {
            let h = 2166136261;
            for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
            return h >>> 0;
        };
        const counts: Record<string, number> = { color: 10, shape: 4, eyes: 6, mouth: 6, accessory: 8 };
        for (let i = 0; i < 200; i++) {
            const name = `joueur${i}`;
            let h = hash(name);
            const old: Record<string, number> = {};
            for (const key of AVATAR_KEYS) {
                if (!counts[key]) { old[key] = 0; continue; }
                old[key] = h % counts[key];
                h = (Math.floor(h / counts[key]) ^ hash(key + name)) >>> 0;
            }
            const a = defaultAvatar(name);
            expect(pieceStatus(acc(a.accessory)).kind).toBe("free");
            expect(pieceStatus({ trait: "shape", index: a.shape }).kind).toBe("free");
            for (const key of AVATAR_KEYS) {
                if (key !== "accessory") expect(a[key], `${name} ${key}`).toBe(old[key]);
            }
        }
    });
});

describe("sortPieces", () => {
    it("met les pièces libres d'abord, puis celles des missions dans l'ordre du catalogue, puis les réservées", () => {
        // Accessoires : 4 (played1), 8 (wins1), 2 (couronne, réservée), 0 et 1 libres.
        expect(sortPieces("accessory", [2, 8, 4, 1, 0])).toEqual([1, 0, 4, 8, 2]);
    });
    it("garde l'ordre d'entrée à rang égal (formes libres dans l'ordre d'affichage)", () => {
        expect(sortPieces("shape", [0, 1, 6, 2, 3, 5, 4])).toEqual([0, 1, 6, 2, 3, 4, 5]);
    });
});
