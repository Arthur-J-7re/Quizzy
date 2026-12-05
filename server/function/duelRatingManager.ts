import DuelRating from "../Collection/duelRating";
import DuelMatch from "../Collection/duelMatch";
import { ELO_START, eloAfter, type DuelScore } from "./elo";
import type { DuelKind } from "../../shared-types/duelMatch";

export interface RatedPlayer { userId: number; name: string; score: number }

/** Elo et nombre de duels classés par compte ; un compte jamais classé part de 1000. */
export async function getRatings(userIds: number[], kind: DuelKind): Promise<Map<number, { elo: number; games: number }>> {
    const rows: any[] = await DuelRating.find({ user_id: { $in: userIds }, kind }).lean();
    const result = new Map(userIds.map((id) => [id, { elo: ELO_START, games: 0 }]));
    for (const row of rows) result.set(row.user_id, { elo: row.elo, games: row.games });
    return result;
}

/** Applique un duel classé : nouvel Elo des deux comptes et ligne d'historique. Renvoie les variations par pseudo. */
export async function recordRankedDuel(input: {
    kind: DuelKind;
    variant: number;
    players: [RatedPlayer, RatedPlayer];
    winnerUserId: number | null;
    forfeit: boolean;
}): Promise<Record<string, { before: number; after: number }>> {
    const [a, b] = input.players;
    const current = await getRatings([a.userId, b.userId], input.kind);
    const scoreOf = (p: RatedPlayer): DuelScore => input.winnerUserId === null ? 0.5 : input.winnerUserId === p.userId ? 1 : 0;
    const opponent = (p: RatedPlayer) => (p === a ? b : a);

    const deltas: Record<string, { before: number; after: number }> = {};
    const rows = input.players.map((p) => {
        const mine = current.get(p.userId)!;
        const after = eloAfter(mine.elo, current.get(opponent(p).userId)!.elo, scoreOf(p), mine.games);
        deltas[p.name] = { before: mine.elo, after };
        return { p, before: mine.elo, after, games: mine.games + 1 };
    });

    await Promise.all(rows.map((r) => DuelRating.updateOne(
        { user_id: r.p.userId, kind: input.kind },
        { $set: { elo: r.after, games: r.games, updatedAt: new Date() } },
        { upsert: true },
    )));
    await DuelMatch.create({
        kind: input.kind,
        variant: input.variant,
        players: rows.map((r) => ({ user_id: r.p.userId, name: r.p.name, score: r.p.score, eloBefore: r.before, eloAfter: r.after })),
        winner: input.winnerUserId,
        forfeit: input.forfeit,
    });
    return deltas;
}

export default { getRatings, recordRankedDuel };
