import { describe, it, expect } from "vitest";
import { runAutoFill, type Sampler } from "./questionAutoFill";
import type { AutoFillRequest } from "../../shared-types/autoFill";

const req = (over: Partial<AutoFillRequest>): AutoFillRequest => ({
    profile: "LIST",
    count: 3,
    wantedTags: [],
    excludedTags: [],
    level: "all",
    excludedIds: [],
    currentCount: 0,
    ...over,
});

/** Évalue (grossièrement) un `match` Mongo sur une question en mémoire : assez pour ces tests. */
function matches(q: any, match: any): boolean {
    for (const [key, cond] of Object.entries<any>(match)) {
        if (key === "$and") { if (!cond.every((m: any) => matches(q, m))) return false; continue; }
        if (key === "$or") { if (!cond.some((m: any) => matches(q, m))) return false; continue; }
        const value = q[key];
        if (cond && typeof cond === "object" && !Array.isArray(cond)) {
            if (cond.$in && !cond.$in.includes(value)) return false;
            if (cond.$nin && cond.$nin.includes(value)) return false;
            if (cond.$gte !== undefined && !(value >= cond.$gte)) return false;
            if (cond.$lte !== undefined && !(value <= cond.$lte)) return false;
            if (cond.$exists === false && value !== undefined) return false;
        } else if (value !== cond) return false;
    }
    return true;
}

function fakeSampler(pool: any[]) {
    const calls: any[] = [];
    const sample: Sampler = async (match, size) => {
        calls.push(match);
        return pool.filter((q) => matches(q, match)).slice(0, size);
    };
    return { sample, calls };
}

const deps = (sample: Sampler) => ({
    sample,
    tagIds: async (names: string[]) => names.map((_, i) => i + 100),
    finalize: async (docs: any[]) => docs,
});

const q = (question_id: number, over: any = {}) => ({ question_id, mode: "QCM", status: "approved", creator: 1, level: 1, ...over });

describe("runAutoFill", () => {
    it("visibilité : questions approuvées ou du créateur connecté", async () => {
        const { sample, calls } = fakeSampler([q(1), q(2, { status: "private", creator: 7 }), q(3, { status: "private", creator: 9 })]);
        const res = await runAutoFill(req({ count: 3 }), 7, deps(sample));
        expect(JSON.stringify(calls[0])).toContain('"status":"approved"');
        expect(JSON.stringify(calls[0])).toContain('"creator":7');
        expect(res.questions.map((x) => x.question_id).sort()).toEqual([1, 2]);
        expect(res.missing).toBe(1);
    });

    it("en jeu (sans utilisateur) : questions approuvées uniquement", async () => {
        const { sample } = fakeSampler([q(1), q(2, { status: "private", creator: 7 })]);
        const res = await runAutoFill(req({ count: 2 }), null, deps(sample));
        expect(res.questions.map((x) => x.question_id)).toEqual([1]);
    });

    it("n'écrase pas la sélection : les ids exclus ne reviennent jamais", async () => {
        const { sample, calls } = fakeSampler([q(1), q(2), q(3)]);
        const res = await runAutoFill(req({ count: 3, excludedIds: [1, 2], currentCount: 2 }), 7, deps(sample));
        expect(calls[0].question_id.$nin).toEqual(expect.arrayContaining([1, 2]));
        expect(res.questions.map((x) => x.question_id)).toEqual([3]);
    });

    it("les types autorisés viennent du profil, jamais du client", async () => {
        const { sample, calls } = fakeSampler([]);
        await runAutoFill(req({ profile: "NINE_POINTS", forcedType: "QCM", count: 3 }), 7, deps(sample));
        expect(calls.every((m) => JSON.stringify(m.mode) === JSON.stringify({ $in: ["FREE", "DCC"] }))).toBe(true);
    });

    it("manque de questions : remplit ce qu'il peut et compte le reste", async () => {
        const { sample } = fakeSampler([q(1)]);
        const res = await runAutoFill(req({ count: 3 }), 7, deps(sample));
        expect(res.questions).toHaveLength(1);
        expect(res.missing).toBe(2);
    });

    it("mélangé : une tranche vide est complétée par les autres niveaux", async () => {
        const { sample } = fakeSampler([q(1, { level: 1 }), q(2, { level: 5 }), q(3, { level: 2 })]);
        const res = await runAutoFill(req({ count: 3, level: "mixed" }), 7, deps(sample));
        expect(res.questions).toHaveLength(3);
        expect(res.missing).toBe(0);
    });

    it("9 points : questions rangées facile, moyen, difficile", async () => {
        const pool = [q(3, { mode: "FREE", level: 9 }), q(2, { mode: "FREE", level: 5 }), q(1, { mode: "FREE", level: 2 })];
        const { sample } = fakeSampler(pool);
        const res = await runAutoFill(req({ profile: "NINE_POINTS", count: 30, currentCount: 27 }), 7, deps(sample));
        expect(res.questions.map((x: any) => x.level)).toEqual([2, 5, 9]);
    });

    it("9 points : un niveau épuisé coupe la suite au lieu de décaler l'alternance", async () => {
        // Aucune question « moyen » : facile, [moyen manquant], difficile… → on s'arrête après facile.
        const pool = [q(1, { mode: "FREE", level: 2 }), q(2, { mode: "FREE", level: 9 }), q(3, { mode: "FREE", level: 1 })];
        const { sample } = fakeSampler(pool);
        const res = await runAutoFill(req({ profile: "NINE_POINTS", count: 30, currentCount: 24 }), 7, deps(sample));
        expect(res.questions.map((x: any) => x.level)).toEqual([2]);
        expect(res.missing).toBe(5);
    });

    it("tag voulu inconnu : précisé dans la réponse", async () => {
        const { sample } = fakeSampler([q(1)]);
        const res = await runAutoFill(req({ count: 1, wantedTags: ["histoire", "inexistant"] }), 7, {
            ...deps(sample),
            tagIds: async (names: string[]) => (names.length === 1 && names[0] === "histoire" ? [100] : names.length === 1 ? [] : [100]),
        });
        expect(res.unknownTags).toEqual(["inexistant"]);
    });

    it("Joker : chaque question porte sa colonne", async () => {
        const pool = [...[1, 2].map((id) => q(id)), q(3, { mode: "FREE" })];
        const { sample } = fakeSampler(pool);
        const res = await runAutoFill(req({ profile: "JOKER", count: 15, currentCount: 12, currentChoice: 8, currentFree: 4 }), 7, deps(sample));
        expect(res.questions.map((x) => [x.question_id, x.column])).toEqual([[1, "choice"], [2, "choice"], [3, "free"]]);
    });
});
