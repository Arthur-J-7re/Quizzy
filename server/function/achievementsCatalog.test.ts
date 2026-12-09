import { describe, it, expect } from "vitest";
import {
    ACHIEVEMENTS, RESERVED_PIECES, canUsePiece, newlyReached, pieceStatus, restrictAvatar,
} from "../../shared-types/achievements";
import { AVATAR_OPTION_COUNTS, defaultAvatar } from "../../shared-types/avatar";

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
        expect(restrictAvatar(base, null)).toEqual({ ...base, accessory: 0, pattern: 0 });
        expect(restrictAvatar(base, { ...noAccess, superadmin: true })).toEqual(base);
    });

    it("newlyReached ignore les succès déjà débloqués", () => {
        expect(newlyReached({ wins: 10 }, ["wins1"])).toEqual(["wins10"]);
    });

    it("l'avatar par défaut n'a que des pièces libres", () => {
        for (let i = 0; i < 200; i++) {
            const a = defaultAvatar(`joueur${i}`);
            expect(pieceStatus(acc(a.accessory)).kind).toBe("free");
            expect(pieceStatus({ trait: "pattern", index: a.pattern }).kind).toBe("free");
        }
    });
});
