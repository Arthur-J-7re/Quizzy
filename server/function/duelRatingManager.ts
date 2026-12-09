import DuelRating from "../Collection/duelRating";
import DuelMatch from "../Collection/duelMatch";
import { ELO_START, eloAfter, type DuelScore } from "./elo";
import userManager from "./userManager";
import { sanitizeAvatar } from "../../shared-types/avatar";
import User from "../Collection/user";
import { DUEL_KINDS, LEADERBOARD_MIN_GAMES, LEADERBOARD_SIZE, type DuelKind, type Leaderboard, type LeaderboardRow, type MyDuelRatings } from "../../shared-types/duelMatch";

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

/** Top 50 d'un mode (5 duels classés au moins), plus la ligne du joueur connecté s'il est classé hors du top. */
export async function leaderboard(kind: DuelKind, userId?: number): Promise<Leaderboard> {
    const eligible = { kind, games: { $gte: LEADERBOARD_MIN_GAMES } };
    const top: any[] = await DuelRating.find(eligible).sort({ elo: -1, games: -1 }).limit(LEADERBOARD_SIZE).lean();
    let mine: any = null;
    let myRank = 0;
    if (userId !== undefined && !top.some((r) => r.user_id === userId)) {
        mine = await DuelRating.findOne({ ...eligible, user_id: userId }).lean();
        if (mine) myRank = 1 + await DuelRating.countDocuments({ ...eligible, elo: { $gt: mine.elo } });
    }
    const ids = [...top, ...(mine ? [mine] : [])].map((r) => r.user_id);
    const users: any[] = ids.length ? await User.find({ user_id: { $in: ids } }, { user_id: 1, username: 1, avatar: 1 }).lean() : [];
    const byId = new Map((await userManager.restrictAvatars(users.map((u) => ({ ...u, avatar: sanitizeAvatar(u.avatar) })))).map((u) => [u.user_id, u]));
    const row = (r: any, rank: number): LeaderboardRow => ({
        rank,
        userId: r.user_id,
        username: byId.get(r.user_id)?.username ?? "Joueur supprimé",
        avatar: byId.get(r.user_id)?.avatar ?? null,
        elo: r.elo,
        games: r.games,
    });
    return { kind, rows: top.map((r, i) => row(r, i + 1)), me: mine ? row(mine, myRank) : null };
}

/** Elo du compte dans chaque mode (1000 et 0 duel s'il n'a jamais joué en classé). */
export async function myRatings(userId: number): Promise<MyDuelRatings> {
    const entries = await Promise.all(DUEL_KINDS.map(async (kind) => [kind, (await getRatings([userId], kind)).get(userId)!] as const));
    return Object.fromEntries(entries) as MyDuelRatings;
}

export default { getRatings, recordRankedDuel, leaderboard, myRatings };
