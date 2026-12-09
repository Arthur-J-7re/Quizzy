import { describe, it, expect, vi, beforeEach } from "vitest";

const ratings = new Map<string, { user_id: number; kind: string; elo: number; games: number }>();
const matches: any[] = [];
// Requêtes Mongo rejouées en mémoire : seulement les filtres réellement utilisés.
const matchesQuery = (r: any, q: any) => r.kind === q.kind
    && (q.user_id === undefined || (typeof q.user_id === "number" ? r.user_id === q.user_id : q.user_id.$in.includes(r.user_id)))
    && (q.games === undefined || r.games >= q.games.$gte)
    && (q.elo === undefined || r.elo > q.elo.$gt);
vi.mock("../Collection/duelRating", () => ({
    default: {
        find: (q: any) => {
            let rows = [...ratings.values()].filter((r) => matchesQuery(r, q));
            const chain: any = {
                sort: () => { rows.sort((a, b) => b.elo - a.elo || b.games - a.games); return chain; },
                limit: (n: number) => { rows = rows.slice(0, n); return chain; },
                lean: async () => rows,
            };
            return chain;
        },
        findOne: (q: any) => ({ lean: async () => [...ratings.values()].find((r) => matchesQuery(r, q)) ?? null }),
        countDocuments: async (q: any) => [...ratings.values()].filter((r) => matchesQuery(r, q)).length,
        updateOne: async (q: any, update: any) => {
            ratings.set(`${q.user_id}:${q.kind}`, { user_id: q.user_id, kind: q.kind, ...update.$set });
        },
    },
}));
vi.mock("../Collection/user", () => ({
    default: { find: (q: any) => ({ lean: async () => q.user_id.$in.map((id: number) => ({ user_id: id, username: `joueur${id}`, avatar: { color: 0, shape: 0, eyes: 0, mouth: 0, accessory: 2, pattern: 0 } })) }) },
}));
vi.mock("../Collection/duelMatch", () => ({ default: { create: async (doc: any) => { matches.push(doc); return doc; } } }));

// Aucun accès aux pièces : l'accessoire 2 (réservé à un succès) doit ressortir à 0.
vi.mock("./achievementManager", () => ({ default: { getAccessMany: async (ids: number[]) => new Map(ids.map((id) => [id, null])) } }));

import { getRatings, recordRankedDuel, leaderboard } from "./duelRatingManager";

const players = (s1: number, s2: number) => [{ userId: 1, name: "Ana", score: s1 }, { userId: 2, name: "Bob", score: s2 }] as [any, any];

describe("duelRatingManager", () => {
    beforeEach(() => { ratings.clear(); matches.length = 0; });

    it("l'avatar du classement est restreint aux pièces permises", async () => {
        ratings.set("1:CHRONO", { user_id: 1, kind: "CHRONO", elo: 1100, games: 6 });
        expect((await leaderboard("CHRONO")).rows[0].avatar?.accessory).toBe(0);
    });

    it("un compte sans duel part de 1000", async () => {
        expect((await getRatings([5], "POINTS")).get(5)).toEqual({ elo: 1000, games: 0 });
    });

    it("deux nouveaux comptes : 1020 / 980, games = 1, historique écrit", async () => {
        const deltas = await recordRankedDuel({ kind: "POINTS", variant: 20, forfeit: false, winnerUserId: 1, players: players(12, 8) });
        expect(deltas).toEqual({ Ana: { before: 1000, after: 1020 }, Bob: { before: 1000, after: 980 } });
        expect(ratings.get("1:POINTS")).toMatchObject({ elo: 1020, games: 1 });
        expect(ratings.get("2:POINTS")).toMatchObject({ elo: 980, games: 1 });
        expect(matches[0]).toMatchObject({ kind: "POINTS", variant: 20, winner: 1, forfeit: false });
        expect(matches[0].players[1]).toMatchObject({ user_id: 2, name: "Bob", score: 8, eloBefore: 1000, eloAfter: 980 });
    });

    it("égalité : Elo inchangé mais games incrémenté", async () => {
        const deltas = await recordRankedDuel({ kind: "BR", variant: 3, forfeit: false, winnerUserId: null, players: players(1, 1) });
        expect(deltas.Ana).toEqual({ before: 1000, after: 1000 });
        expect(ratings.get("2:BR")).toMatchObject({ elo: 1000, games: 1 });
        expect(matches[0].winner).toBeNull();
    });

    it("l'Elo de chaque mode est séparé", async () => {
        await recordRankedDuel({ kind: "POINTS", variant: 20, forfeit: false, winnerUserId: 1, players: players(2, 1) });
        expect((await getRatings([1], "CHRONO")).get(1)).toEqual({ elo: 1000, games: 0 });
    });
});

describe("classement", () => {
    beforeEach(() => {
        ratings.clear();
        // 60 comptes classés (Elo 1000 + id), 1 compte à 4 duels seulement.
        for (let id = 1; id <= 60; id++) ratings.set(`${id}:CHRONO`, { user_id: id, kind: "CHRONO", elo: 1000 + id, games: 5 });
        ratings.set("99:CHRONO", { user_id: 99, kind: "CHRONO", elo: 3000, games: 4 });
    });

    it("exclut les joueurs à moins de 5 duels et garde le top 50", async () => {
        const board = await leaderboard("CHRONO");
        expect(board.rows).toHaveLength(50);
        expect(board.rows[0]).toMatchObject({ rank: 1, userId: 60, elo: 1060, username: "joueur60" });
        expect(board.rows.some((r) => r.userId === 99)).toBe(false);
        expect(board.me).toBeNull();
    });

    it("ajoute « me » hors du top 50, avec son rang", async () => {
        const board = await leaderboard("CHRONO", 3);
        expect(board.me).toMatchObject({ rank: 58, userId: 3, elo: 1003 });
    });

    it("« me » reste null dans le top ou sans classement", async () => {
        expect((await leaderboard("CHRONO", 60)).me).toBeNull();
        expect((await leaderboard("CHRONO", 99)).me).toBeNull();
    });
});
