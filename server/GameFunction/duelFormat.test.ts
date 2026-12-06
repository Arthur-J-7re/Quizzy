import { describe, it, expect } from "vitest";
import { sanitizeDuelFormat, duelEmission, duelFormatKey } from "../../shared-types/duelMatch";
import { autoStepProblems } from "../../shared-types/autoEmission";

describe("formats de duel", () => {
    it("accepte les formats de la liste fermée", () => {
        expect(sanitizeDuelFormat({ kind: "POINTS", variant: 20 })).toEqual({ kind: "POINTS", variant: 20 });
        expect(sanitizeDuelFormat({ kind: "CHRONO", variant: 120 })).toEqual({ kind: "CHRONO", variant: 120 });
    });

    it("refuse le reste", () => {
        for (const raw of [null, {}, { kind: "POINTS", variant: 18 }, { kind: "GRID", variant: 3 }, { kind: "BR", variant: "3" }]) {
            expect(sanitizeDuelFormat(raw)).toBeNull();
        }
    });

    it("donne une clé par mode et variante", () => {
        expect(duelFormatKey({ kind: "POINTS", variant: 20 })).toBe("POINTS:20");
    });

    it("construit l'émission de chaque mode", () => {
        expect(duelEmission({ kind: "POINTS", variant: 25 }).steps[0]).toMatchObject({ mode: "POINTS", pointsRoundCount: 25, pointsWantedTags: [] });
        expect(duelEmission({ kind: "BR", variant: 5 }).steps[0]).toMatchObject({ mode: "BR", brNumberOfLife: 5 });
        const chrono = duelEmission({ kind: "CHRONO", variant: 90 });
        expect(chrono.auto).toEqual({ wantedTags: [], excludedTags: [] });
        expect(chrono.steps[0]).toMatchObject({ mode: "DUEL", duelTimePerPlayerMs: 90_000, autoCount: 60 });
    });

    it("l'étape Chrono passe la validation des émissions automatiques", () => {
        expect(autoStepProblems(duelEmission({ kind: "CHRONO", variant: 60 }).steps[0] as any, 2)).toEqual([]);
    });
});
