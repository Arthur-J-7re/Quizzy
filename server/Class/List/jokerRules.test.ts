import { describe, it, expect } from "vitest";
import { resolveJokers, questionResults, round2Raw, refillTargets, drawJoker, type JokerChoice } from "./jokerRules";

const c = (player: string, joker: JokerChoice["joker"], at: number, target?: string): JokerChoice => ({ player, joker, at, target });
const byName = (results: ReturnType<typeof questionResults>) => Object.fromEntries(results.map((r) => [r.name, r]));
const run = (raw: Record<string, number>, choices: JokerChoice[]) => {
    const { active, cancelled } = resolveJokers(choices);
    return byName(questionResults(raw, active, cancelled));
};

describe("jokerRules", () => {
    it("x2 double les bonus et les malus", () => {
        expect(run({ A: 3, B: 0 }, [c("A", "x2", 1)]).A.total).toBe(6);
        expect(run({ A: -1, B: 0 }, [c("A", "x2", 1)]).A).toMatchObject({ raw: -1, afterX2: -2, total: -2 });
    });

    it("steal : le voleur ajoute le résultat de sa cible au sien, la cible passe à 0", () => {
        const r = run({ A: 1, B: 3 }, [c("A", "steal", 1, "B")]);
        expect(r.A).toMatchObject({ stolen: 3, total: 4, stoleFrom: "B" });
        expect(r.B).toMatchObject({ total: 0, stolenBy: "A" });
    });

    it("steal récupère le x2 et le malus de la cible", () => {
        const r = run({ A: 2, B: -1 }, [c("A", "steal", 1, "B"), c("B", "x2", 2)]);
        expect(r.A).toMatchObject({ stolen: -2, total: 0 });
        expect(r.B.total).toBe(0);
    });

    it("steal sur une cible bloquée qui ne répond pas : 0 volé, steal consommé", () => {
        const choices = [c("A", "steal", 1, "B"), c("C", "block", 2, "B")];
        const { active, cancelled } = resolveJokers(choices);
        expect(active).toContainEqual(choices[0]);
        expect(cancelled).not.toContainEqual(choices[0]);
        const r = byName(questionResults({ A: 1, B: 0, C: 0 }, active, cancelled));
        expect(r.A).toMatchObject({ stolen: 0, total: 1 });
    });

    it("cycle de blocks : B bloque A puis A bloque B → seul A est bloqué, son block est rendu", () => {
        const { blocked, cancelled } = resolveJokers([c("B", "block", 1, "A"), c("A", "block", 2, "B")]);
        expect([...blocked]).toEqual(["A"]);
        expect(cancelled).toEqual([c("A", "block", 2, "B")]);
    });

    it("annulation en chaîne : A bloque B puis C bloque A → A bloqué, B redevient libre", () => {
        const { blocked, cancelled } = resolveJokers([c("A", "block", 1, "B"), c("C", "block", 2, "A")]);
        expect([...blocked]).toEqual(["A"]);
        expect(cancelled).toEqual([c("A", "block", 1, "B")]);
    });

    it("block annule et signale le joker de la cible, même joué avant", () => {
        const choices = [c("B", "x2", 1), c("A", "block", 2, "B")];
        const { active, cancelled, blocked } = resolveJokers(choices);
        expect(blocked.has("B")).toBe(true);
        expect(cancelled).toEqual([choices[0]]);
        expect(byName(questionResults({ A: 0, B: 0 }, active, cancelled)).B.cancelled).toBe("x2");
        expect(resolveJokers([c("B", "steal", 1, "C"), c("A", "block", 2, "B")]).cancelled).toEqual([c("B", "steal", 1, "C")]);
    });

    it("deux blocks sur la même cible restent tous les deux actifs", () => {
        const choices = [c("A", "block", 1, "C"), c("B", "block", 2, "C")];
        const { active, blocked } = resolveJokers(choices);
        expect(active).toEqual(choices);
        expect([...blocked]).toEqual(["C"]);
    });

    it("manche 2 : 3, 2 puis 1 point dans l'ordre d'arrivée, −1 pour une mauvaise réponse", () => {
        expect(round2Raw(["A", "B", "C", "D"], ["E"])).toEqual({ A: 3, B: 2, C: 1, D: 0, E: -1 });
    });

    it("recharge : tous les joueurs au score minimal", () => {
        expect(refillTargets({ A: 2, B: 0, C: 0 })).toEqual(["B", "C"]);
    });

    it("tirage d'un joker au hasard", () => {
        expect(drawJoker(() => 0)).toBe("block");
        expect(drawJoker(() => 0.99)).toBe("x2");
    });
});
