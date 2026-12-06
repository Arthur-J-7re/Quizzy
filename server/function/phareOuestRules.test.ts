import { describe, expect, it } from "vitest";
import { resolvePhareOuestRound, type PhareOuestSubmission } from "./phareOuestRules";
import {
    DEFAULT_PHARE_OUEST_SETTINGS as S,
    phareOuestRoomError,
    sanitizePhareOuestAction,
    sanitizePhareOuestSettings,
    type PhareOuestAction,
    type PhareOuestPlayer,
} from "../../shared-types/phareOuest";

const p = (name: string, lives = 3, points = 0): PhareOuestPlayer => ({ name, lives, points, alive: lives > 0 });
const four = () => [p("A"), p("B"), p("C"), p("D")];
const ok = (action: PhareOuestAction = { kind: "point" }): PhareOuestSubmission => ({ correct: true, action });
const ko = (action: PhareOuestAction = { kind: "point" }): PhareOuestSubmission => ({ correct: false, action });
const shoot = (target: string): PhareOuestAction => ({ kind: "shoot", target });
const protect: PhareOuestAction = { kind: "protect" };
const get = (players: PhareOuestPlayer[], name: string) => players.find((x) => x.name === name)!;

describe("resolvePhareOuestRound", () => {
    it("prendre le point", () => {
        const r = resolvePhareOuestRound(four(), { A: ok() }, S);
        expect(get(r.players, "A").points).toBe(1);
        expect(r.events).toEqual([{ type: "point", player: "A", kept: true }]);
        expect(r.end).toBeNull();
    });

    it("tir réussi : la cible perd une vie et son point", () => {
        const r = resolvePhareOuestRound(four(), { A: ok(shoot("B")), B: ok() }, S);
        expect(get(r.players, "B")).toMatchObject({ lives: 2, points: 0 });
        expect(r.events).toEqual([
            { type: "point", player: "B", kept: false },
            { type: "shot", shooter: "A", target: "B", blocked: false },
            { type: "lifeLost", player: "B", eliminated: false },
        ]);
    });

    it("tir bloqué par une protection", () => {
        const r = resolvePhareOuestRound(four(), { A: ok(shoot("B")), B: ok(protect) }, S);
        expect(get(r.players, "B")).toMatchObject({ lives: 3, points: 0 });
        expect(r.events).toContainEqual({ type: "shot", shooter: "A", target: "B", blocked: true });
        expect(r.events.some((e) => e.type === "lifeLost")).toBe(false);
    });

    it("deux tirs sur la même cible ne coûtent qu'une vie", () => {
        const r = resolvePhareOuestRound(four(), { A: ok(shoot("B")), C: ok(shoot("B")) }, S);
        expect(get(r.players, "B").lives).toBe(2);
        expect(r.events.filter((e) => e.type === "lifeLost")).toHaveLength(1);
    });

    it("tirs croisés : les deux sont touchés", () => {
        const r = resolvePhareOuestRound(four(), { A: ok(shoot("B")), B: ok(shoot("A")) }, S);
        expect(get(r.players, "A").lives).toBe(2);
        expect(get(r.players, "B").lives).toBe(2);
    });

    it("une mauvaise réponse n'agit pas mais reste visable", () => {
        const r = resolvePhareOuestRound(four(), { A: ok(shoot("B")), B: ko(shoot("A")) }, S);
        expect(get(r.players, "A").lives).toBe(3);
        expect(get(r.players, "B").lives).toBe(2);
    });

    it("un absent reste visable", () => {
        const r = resolvePhareOuestRound(four(), { A: ok(shoot("B")) }, S);
        expect(get(r.players, "B").lives).toBe(2);
    });

    it("une cible invalide vaut prendre le point", () => {
        const players = [p("A"), p("B"), p("E", 0)];
        for (const target of ["A", "Zed", "E"]) {
            const r = resolvePhareOuestRound(players, { A: ok(shoot(target)) }, S);
            expect(get(r.players, "A").points).toBe(1);
            expect(r.events.some((e) => e.type === "shot")).toBe(false);
        }
    });

    it("élimination à 0 vie, un éliminé n'agit plus", () => {
        const players = [p("A"), p("B", 1), p("C"), p("E", 0)];
        const r = resolvePhareOuestRound(players, { A: ok(shoot("B")), E: ok(shoot("A")) }, S);
        expect(get(r.players, "B")).toMatchObject({ lives: 0, alive: false });
        expect(r.events).toContainEqual({ type: "lifeLost", player: "B", eliminated: true });
        expect(get(r.players, "A").lives).toBe(3);
    });

    it("fin à 10 points : victoire collective", () => {
        const players = [p("A", 3, 9), p("B"), p("C", 3, 9)];
        const r = resolvePhareOuestRound(players, { A: ok(), C: ok() }, S);
        expect(r.end).toEqual({ kind: "winners", winners: ["A", "C"] });
    });

    it("pas de fin sans 10 points ni survivant unique", () => {
        const players = [p("A", 3, 9), p("B"), p("C")];
        const r = resolvePhareOuestRound(players, { A: ok(shoot("B")) }, S);
        expect(r.end).toBeNull();
        expect(get(r.players, "A").points).toBe(9);
    });

    it("plus personne debout : tout le monde perd", () => {
        const r = resolvePhareOuestRound([p("A", 1), p("B", 1)], { A: ok(shoot("B")), B: ok(shoot("A")) }, S);
        expect(r.end).toEqual({ kind: "nobody", reason: "allDead" });
    });

    it("dernier survivant à 5 points : il gagne", () => {
        const r = resolvePhareOuestRound([p("A", 3, 5), p("B", 1)], { A: ok(shoot("B")) }, S);
        expect(r.end).toEqual({ kind: "winners", winners: ["A"] });
    });

    it("dernier survivant à 4 points : tout le monde perd", () => {
        const r = resolvePhareOuestRound([p("A", 3, 4), p("B", 1)], { A: ok(shoot("B")) }, S);
        expect(r.end).toEqual({ kind: "nobody", reason: "lastStandTooLow", survivor: "A", points: 4 });
    });

    it("ne modifie pas ses entrées", () => {
        const players = four();
        const copy = structuredClone(players);
        resolvePhareOuestRound(players, { A: ok(shoot("B")), C: ok() }, S);
        expect(players).toEqual(copy);
    });
});

describe("contrat Phare Ouest", () => {
    it("sanitizePhareOuestAction ramène toute forme invalide au point", () => {
        for (const raw of [null, { kind: "shoot" }, { kind: "shoot", target: 3 }, { kind: "fly" }, "shoot"]) {
            expect(sanitizePhareOuestAction(raw)).toEqual({ kind: "point" });
        }
        expect(sanitizePhareOuestAction({ kind: "shoot", target: " B " })).toEqual({ kind: "shoot", target: "B" });
        expect(sanitizePhareOuestAction({ kind: "protect" })).toEqual({ kind: "protect" });
    });

    it("sanitizePhareOuestSettings applique défauts et bornes", () => {
        expect(sanitizePhareOuestSettings({})).toEqual(S);
        expect(sanitizePhareOuestSettings({ lives: 9, target: 2, lastStandMin: 50, answerMs: 1 })).toEqual({
            lives: 5, target: 5, lastStandMin: 5, answerMs: 10000,
        });
    });

    it("phareOuestRoomError : étape unique seulement", () => {
        const step = { mode: "PHAREOUEST" };
        expect(phareOuestRoomError({ steps: [step] })).toBeNull();
        expect(phareOuestRoomError({ steps: [step, { mode: "BR" }] })).toBe("Phare Ouest se joue dans son propre salon.");
        expect(phareOuestRoomError({ steps: [{ mode: "BR" }, { mode: "POINTS" }] })).toBeNull();
    });
});
