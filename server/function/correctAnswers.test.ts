import { describe, it, expect } from "vitest";
import { correctPlayers, knockedOutPlayers, resultKey } from "./correctAnswers";

describe("correctPlayers", () => {
    const answers = [{ player: "a", correct: true }, { player: "b", correct: false }];

    it("List et Points : answers[].correct", () => {
        expect(correctPlayers("list:result", { index: 0, answers })).toEqual(["a"]);
        expect(correctPlayers("points:result", { index: 0, answers })).toEqual(["a"]);
    });

    it("BR : les survivants (justes et pas éliminés)", () => {
        expect(correctPlayers("br:result", { index: 0, answers: [...answers, { player: "c", correct: true }], eliminated: ["c"] })).toEqual(["a"]);
    });

    it("Phare Ouest : answers[].correct", () => {
        expect(correctPlayers("phareouest:result", { index: 0, answers, events: [] })).toEqual(["a"]);
    });

    it.each(["cinqetages:result", "conquete:result", "grid:result", "pickban:result", "timer:result", "duel:result"])("%s : champ correct", (event) => {
        expect(correctPlayers(event, { player: "a", correct: true })).toEqual(["a"]);
        expect(correctPlayers(event, { player: "a", correct: false })).toEqual([]);
    });

    it("9 points : le gagnant de la question", () => {
        expect(correctPlayers("ninePoints:reveal", { index: 0, winner: "a" })).toEqual(["a"]);
        expect(correctPlayers("ninePoints:reveal", { index: 0, winner: null })).toEqual([]);
    });

    it("Joker : raw > 0 ou total > 0", () => {
        const results = [{ name: "a", raw: 1, total: 0 }, { name: "b", raw: 0, total: 2 }, { name: "c", raw: 0, total: 0 }];
        expect(correctPlayers("joker:reveal", { index: 0, results })).toEqual(["a", "b"]);
    });

    it("Masque-mot et événements inconnus : rien", () => {
        expect(correctPlayers("masquemot:result", { emitter: "a", guesser: "b", correct: true })).toEqual([]);
        expect(correctPlayers("list:state", { answers })).toEqual([]);
        expect(correctPlayers("list:result", null)).toEqual([]);
    });
});

describe("resultKey", () => {
    it("index de question quand il existe, sinon null (cumul)", () => {
        expect(resultKey("list:result", { index: 3 })).toBe("list:result#3");
        expect(resultKey("pickban:result", { theme_id: 2, questionIndex: 1 })).toBe("pickban:result#2:1");
        expect(resultKey("cinqetages:result", { theme: 1, rung: 4 })).toBe("cinqetages:result#1:4");
        expect(resultKey("conquete:result", { cell: 7 })).toBe("conquete:result#7");
        expect(resultKey("duel:result", { questionIndex: 5 })).toBe("duel:result#5");
        expect(resultKey("timer:result", { player: "a" })).toBeNull();
    });
});

describe("knockedOutPlayers", () => {
    it("BR : les éliminés ; Phare Ouest : les vies perdues éliminatoires ; ailleurs : personne", () => {
        expect(knockedOutPlayers("br:result", { eliminated: ["a", "b"] })).toEqual(["a", "b"]);
        expect(knockedOutPlayers("phareouest:result", { events: [
            { type: "lifeLost", player: "a", eliminated: true },
            { type: "lifeLost", player: "b", eliminated: false },
            { type: "point", player: "c", kept: true },
        ] })).toEqual(["a"]);
        expect(knockedOutPlayers("list:result", { eliminated: ["a"] })).toEqual([]);
    });
});
