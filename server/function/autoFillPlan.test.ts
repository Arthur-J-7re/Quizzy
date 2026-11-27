import { describe, it, expect } from "vitest";
import { allowedModes, levelTier, planAutoFill, type AutoFillRequest } from "../../shared-types/autoFill";
import { FORCED_TYPE_ALLOWED_MODES } from "../../shared-types/scoring";

const req = (over: Partial<AutoFillRequest>): AutoFillRequest => ({
    profile: "LIST",
    count: 5,
    wantedTags: [],
    excludedTags: [],
    level: "all",
    excludedIds: [],
    currentCount: 0,
    ...over,
});

describe("levelTier", () => {
    it("reprend les bornes de levelColor", () => {
        expect(levelTier(3)).toBe("easy");
        expect(levelTier(4)).toBe("medium");
        expect(levelTier(8)).toBe("hard");
        expect(levelTier(undefined)).toBe("easy");
    });
});

describe("planAutoFill", () => {
    it("complète la sélection avec le niveau demandé", () => {
        const slots = planAutoFill(req({ count: 5, currentCount: 2, level: "hard" }));
        expect(slots).toHaveLength(3);
        expect(slots.every((s) => s.tier === "hard")).toBe(true);
        expect(slots[0].modes).toEqual(FORCED_TYPE_ALLOWED_MODES.ALL);
    });

    it("niveau « tous » : aucune tranche imposée", () => {
        expect(planAutoFill(req({ count: 2 })).map((s) => s.tier)).toEqual([null, null]);
    });

    it("niveau « mélangé » : répartition facile, moyen, difficile en boucle", () => {
        expect(planAutoFill(req({ count: 6, level: "mixed" })).map((s) => s.tier)).toEqual(["easy", "medium", "hard", "easy", "medium", "hard"]);
    });

    it("9 points : alternance imposée qui reprend après la sélection existante", () => {
        const slots = planAutoFill(req({ profile: "NINE_POINTS", count: 30, currentCount: 4, level: "easy" }));
        expect(slots).toHaveLength(26);
        expect(slots.slice(0, 3).map((s) => s.tier)).toEqual(["medium", "hard", "easy"]);
        expect(slots[0].modes).toEqual(["FREE", "DCC"]);
    });

    it("9 points : le minimum de 30 s'applique", () => {
        expect(planAutoFill(req({ profile: "NINE_POINTS", count: 10, currentCount: 4 }))).toHaveLength(26);
    });

    it("Joker : complète les deux colonnes pour viser 2/3 – 1/3", () => {
        const slots = planAutoFill(req({ profile: "JOKER", count: 15, currentCount: 6, currentChoice: 6, currentFree: 0 }));
        expect(slots.map((s) => s.column)).toEqual([...Array(4).fill("choice"), ...Array(5).fill("free")]);
    });

    it("Joker : total arrondi au multiple de 3 supérieur", () => {
        const slots = planAutoFill(req({ profile: "JOKER", count: 16, currentChoice: 0, currentFree: 0 }));
        expect(slots.filter((s) => s.column === "choice")).toHaveLength(12);
        expect(slots.filter((s) => s.column === "free")).toHaveLength(6);
    });

    it("Joker : trop de questions à choix existantes → le total visé grandit", () => {
        const slots = planAutoFill(req({ profile: "JOKER", count: 15, currentCount: 12, currentChoice: 12, currentFree: 0 }));
        expect(slots.filter((s) => s.column === "choice")).toHaveLength(0);
        expect(slots.filter((s) => s.column === "free")).toHaveLength(6);
    });

    it("rien à tirer quand la sélection atteint déjà le nombre visé", () => {
        expect(planAutoFill(req({ count: 3, currentCount: 3 }))).toEqual([]);
    });
});

describe("allowedModes", () => {
    it("les types autorisés viennent du profil, pas du type demandé", () => {
        expect(allowedModes("NINE_POINTS", "QCM")).toEqual(["FREE", "DCC"]);
        expect(allowedModes("COUP_PAR_COUP")).toEqual(["INTRUS"]);
        expect(allowedModes("LIST", "QCM")).toEqual(FORCED_TYPE_ALLOWED_MODES.QCM);
    });
});
