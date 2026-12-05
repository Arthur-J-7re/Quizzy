import { describe, it, expect } from "vitest";
import { duelOutcome } from "./duelOutcome";

describe("duelOutcome", () => {
    it("le premier gagne", () => expect(duelOutcome([{ name: "A", score: 7 }, { name: "B", score: 4 }], null)).toEqual({ winner: "A", loser: "B" }));
    it("égalité", () => expect(duelOutcome([{ name: "A", score: 5 }, { name: "B", score: 5 }], null)).toEqual({ winner: null, loser: null }));
    it("forfait : l'autre gagne, quel que soit le score", () => expect(duelOutcome([{ name: "A", score: 9 }, { name: "B", score: 0 }], "A")).toEqual({ winner: "B", loser: "A" }));
});
