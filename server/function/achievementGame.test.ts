import { describe, it, expect } from "vitest";
import { duelAchievementEntries, modeWinCounter, gameAchievementEntries } from "./achievementGame";

const p = (name: string, userId: number | undefined, extra: Partial<{ stillHere: boolean; eliminated: boolean; teamOf: string }> = {}) =>
    ({ name, userId, stillHere: true, eliminated: false, ...extra });

describe("gameAchievementEntries", () => {
    it("partie jouée et victoire ; un joueur parti ne compte rien, même classé", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1), p("b", 2), p("c", 3, { stillHere: false })],
            ranking: [{ name: "a", rank: 1, score: 9 }, { name: "b", rank: 2, score: 8 }, { name: "c", rank: 3, score: 7 }],
            correctByPlayer: { a: 3, c: 4 },
            teams: false,
        });
        expect(entries).toEqual([
            { userId: 1, counter: "played" },
            { userId: 1, counter: "wins" },
            { userId: 1, counter: "correctAnswers", by: 3 },
            { userId: 2, counter: "played" },
        ]);
    });

    it("un compte seul avec un invité parti avant la fin : rien", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1), p("g", undefined, { stillHere: false })],
            ranking: [{ name: "a", rank: 1, score: 9 }, { name: "g", rank: 2, score: 3 }],
            correctByPlayer: {},
            teams: false,
        });
        expect(entries).toEqual([]);
    });

    it("un seul compte avec un invité présent à la fin : rien (2 comptes exigés)", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1), p("g", undefined)],
            ranking: [{ name: "a", rank: 1, score: 9 }, { name: "g", rank: 2, score: 3 }],
            correctByPlayer: { a: 2 },
            teams: false,
        });
        expect(entries).toEqual([]);
    });

    it("deux équipes dont l'une s'est vidée : rien", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1, { teamOf: "team-rouge" }), p("b", 2, { teamOf: "team-bleu", stillHere: false })],
            ranking: [{ name: "team-rouge", rank: 1, score: 9 }, { name: "team-bleu", rank: 2, score: 3 }],
            correctByPlayer: {},
            teams: true,
        });
        expect(entries).toEqual([]);
    });

    it("un éliminé déjà parti compte sa partie", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1), p("b", 2, { stillHere: false, eliminated: true })],
            ranking: [{ name: "a", rank: 1, score: 9 }, { name: "b", rank: 2, score: 8 }],
            correctByPlayer: {},
            teams: false,
        });
        expect(entries).toContainEqual({ userId: 2, counter: "played" });
    });

    it("égalité de score en tête (rangs distincts) : deux victoires", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1), p("b", 2), p("c", 3)],
            ranking: [{ name: "a", rank: 1, score: 9 }, { name: "b", rank: 2, score: 9 }, { name: "c", rank: 3, score: 4 }],
            correctByPlayer: {},
            teams: false,
        });
        expect(entries.filter((e) => e.counter === "wins").map((e) => e.userId)).toEqual([1, 2]);
    });

    it("scores différents : une seule victoire ; un éliminé à 0 point ne partage jamais", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1), p("b", 2), p("c", 3, { eliminated: true })],
            ranking: [{ name: "a", rank: 1, score: 0 }, { name: "b", rank: 2, score: -1 }, { name: "c", rank: 3, score: 0, eliminatedAt: "Étape 1" }],
            correctByPlayer: {},
            teams: false,
        });
        expect(entries.filter((e) => e.counter === "wins").map((e) => e.userId)).toEqual([1]);
    });

    it("Phare Ouest, fin « personne ne gagne » : aucune victoire, même en tête au score", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1), p("b", 2)],
            ranking: [{ name: "a", rank: 1, score: 0 }, { name: "b", rank: 2, score: 0 }],
            correctByPlayer: {},
            teams: false,
            winners: [],
        });
        expect(entries).toEqual([{ userId: 1, counter: "played" }, { userId: 2, counter: "played" }]);
    });

    it("Phare Ouest avec vainqueurs : seuls ceux du moteur gagnent", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1), p("b", 2), p("c", 3)],
            ranking: [{ name: "a", rank: 1, score: 1 }, { name: "b", rank: 2, score: 1 }, { name: "c", rank: 3, score: 1 }],
            correctByPlayer: {},
            teams: false,
            winners: ["a", "b"],
        });
        expect(entries.filter((e) => e.counter === "wins").map((e) => e.userId)).toEqual([1, 2]);
    });

    it("équipe gagnante : wins et teamWins pour chaque membre", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1, { teamOf: "team-rouge" }), p("b", 2, { teamOf: "team-rouge" }), p("c", 3, { teamOf: "team-bleu" })],
            ranking: [{ name: "team-rouge", rank: 1, score: 9 }, { name: "team-bleu", rank: 2, score: 8 }],
            correctByPlayer: { b: 2 },
            teams: true,
        });
        expect(entries).toEqual([
            { userId: 1, counter: "played" }, { userId: 1, counter: "wins" }, { userId: 1, counter: "teamWins" },
            { userId: 2, counter: "played" }, { userId: 2, counter: "wins" }, { userId: 2, counter: "teamWins" },
            { userId: 2, counter: "correctAnswers", by: 2 },
            { userId: 3, counter: "played" },
        ]);
    });

    it("un invité n'apparaît jamais", () => {
        const entries = gameAchievementEntries({
            players: [p("a", undefined), p("b", 2), p("c", 3)],
            ranking: [{ name: "a", rank: 1, score: 9 }, { name: "b", rank: 2, score: 8 }, { name: "c", rank: 3, score: 1 }],
            correctByPlayer: { a: 5 },
            teams: false,
        });
        expect(entries).toEqual([{ userId: 2, counter: "played" }, { userId: 3, counter: "played" }]);
    });

    it("un seul joueur ou une seule équipe : rien", () => {
        expect(gameAchievementEntries({ players: [p("a", 1)], ranking: [{ name: "a", rank: 1, score: 9 }], correctByPlayer: { a: 1 }, teams: false })).toEqual([]);
        expect(gameAchievementEntries({
            players: [p("a", 1, { teamOf: "team-rouge" }), p("b", 2, { teamOf: "team-rouge" })],
            ranking: [{ name: "team-rouge", rank: 1, score: 9 }], correctByPlayer: {}, teams: true,
        })).toEqual([]);
    });
});

describe("duelAchievementEntries", () => {
    const players = [{ name: "a", userId: 1 }, { name: "b", userId: 2 }];

    it("gagnant : played, wins, rankedDuelWins ; perdant : played", () => {
        expect(duelAchievementEntries({ players, winner: "a", forfeitLoser: null, correctByPlayer: { a: 2, b: 1 } })).toEqual([
            { userId: 1, counter: "played" }, { userId: 1, counter: "wins" }, { userId: 1, counter: "rankedDuelWins" },
            { userId: 1, counter: "correctAnswers", by: 2 },
            { userId: 2, counter: "played" }, { userId: 2, counter: "correctAnswers", by: 1 },
        ]);
    });

    it("le forfaiteur ne compte rien", () => {
        expect(duelAchievementEntries({ players, winner: "a", forfeitLoser: "b", correctByPlayer: { b: 3 } })).toEqual([
            { userId: 1, counter: "played" }, { userId: 1, counter: "wins" }, { userId: 1, counter: "rankedDuelWins" },
        ]);
    });

    it("match nul : played pour les deux", () => {
        expect(duelAchievementEntries({ players, winner: null, forfeitLoser: null, correctByPlayer: {} })).toEqual([
            { userId: 1, counter: "played" }, { userId: 2, counter: "played" },
        ]);
    });
});

describe("missions de mode", () => {
    it("une émission d'un seul mode à mission donne son compteur ; mélange ou mode sans mission : rien", () => {
        expect(modeWinCounter([{ mode: "PHAREOUEST" }])).toBe("phareOuestWins");
        expect(modeWinCounter([{ mode: "JOKER" }, { mode: "JOKER" }])).toBe("jokerWins");
        expect(modeWinCounter([{ mode: "JOKER" }, { mode: "LIST" }])).toBeUndefined();
        expect(modeWinCounter([{ mode: "LIST" }])).toBe("listWins");
        expect(modeWinCounter([{ mode: "TEAM_FORMATION" }])).toBeUndefined();
        expect(modeWinCounter([{ mode: "toString" }])).toBeUndefined();
    });

    it("seul le vainqueur gagne le compteur du mode", () => {
        const entries = gameAchievementEntries({
            players: [p("a", 1), p("b", 2)],
            ranking: [{ name: "a", rank: 1, score: 9 }, { name: "b", rank: 2, score: 3 }],
            correctByPlayer: {},
            teams: false,
            modeWin: "jokerWins",
        });
        expect(entries).toContainEqual({ userId: 1, counter: "jokerWins" });
        expect(entries).not.toContainEqual({ userId: 2, counter: "jokerWins" });
    });
});
