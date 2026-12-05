import { describe, it, expect, vi, beforeEach } from "vitest";

const ratings = new Map<string, { user_id: number; kind: string; elo: number; games: number }>();
const matches: any[] = [];
vi.mock("../Collection/duelRating", () => ({
    default: {
        find: (q: any) => ({ lean: async () => [...ratings.values()].filter((r) => r.kind === q.kind && q.user_id.$in.includes(r.user_id)) }),
        updateOne: async (q: any, update: any) => {
            ratings.set(`${q.user_id}:${q.kind}`, { user_id: q.user_id, kind: q.kind, ...update.$set });
        },
    },
}));
vi.mock("../Collection/duelMatch", () => ({ default: { create: async (doc: any) => { matches.push(doc); return doc; } } }));

import { getRatings, recordRankedDuel } from "./duelRatingManager";

const players = (s1: number, s2: number) => [{ userId: 1, name: "Ana", score: s1 }, { userId: 2, name: "Bob", score: s2 }] as [any, any];

describe("duelRatingManager", () => {
    beforeEach(() => { ratings.clear(); matches.length = 0; });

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
