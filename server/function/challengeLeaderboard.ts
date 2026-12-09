import { ListQuizzModel } from "../Collection/quizz";
import ChallengeAttempt from "../Collection/challengeAttempt";
import userManager from "./userManager";
import { sanitizeAvatar } from "../../shared-types/avatar";
import User from "../Collection/user";
import { LEADERBOARD_SIZE } from "../../shared-types/duelMatch";
import type { ChallengeLeaderboard, ChallengeLeaderboardRow } from "../../shared-types/solo";

/**
 * Classement des défis : somme des points des tentatives classées terminées,
 * sur les seuls défis approuvés. Un défi retiré n'efface rien : ses points
 * disparaissent du calcul et reviennent avec sa réapprobation.
 * shortcut: charge toutes les tentatives terminées en mémoire, passer à une agrégation Mongo au-delà de quelques dizaines de milliers.
 */
export async function challengeLeaderboard(userId?: number): Promise<ChallengeLeaderboard> {
    const approved: any[] = await ListQuizzModel.find({ challenge: "approved" }).lean();
    const ids = approved.map((q) => q.quizz_id);
    const attempts: any[] = ids.length ? await ChallengeAttempt.find({ quizz_id: { $in: ids }, finishedAt: { $ne: null } }).lean() : [];
    const totals = new Map<number, { points: number; challenges: number }>();
    for (const a of attempts) {
        const t = totals.get(a.user_id) ?? { points: 0, challenges: 0 };
        t.points += a.points ?? 0;
        t.challenges++;
        totals.set(a.user_id, t);
    }
    const ranked = [...totals.entries()].sort((a, b) => b[1].points - a[1].points || b[1].challenges - a[1].challenges);
    const top = ranked.slice(0, LEADERBOARD_SIZE);
    const myIndex = userId === undefined ? -1 : ranked.findIndex(([id]) => id === userId);
    const mine = myIndex >= LEADERBOARD_SIZE ? ranked[myIndex] : null;
    const shown = [...top, ...(mine ? [mine] : [])];
    const users: any[] = shown.length ? await User.find({ user_id: { $in: shown.map(([id]) => id) } }, { user_id: 1, username: 1, avatar: 1 }).lean() : [];
    const byId = new Map((await userManager.restrictAvatars(users.map((u) => ({ ...u, avatar: sanitizeAvatar(u.avatar) })))).map((u) => [u.user_id, u]));
    // Ex æquo : même rang (le premier de la série).
    const rankOf = (index: number) => {
        let i = index;
        while (i > 0 && ranked[i - 1][1].points === ranked[index][1].points) i--;
        return i + 1;
    };
    const row = ([id, t]: [number, { points: number; challenges: number }], index: number): ChallengeLeaderboardRow => ({
        rank: rankOf(index),
        userId: id,
        username: byId.get(id)?.username ?? "Joueur supprimé",
        avatar: byId.get(id)?.avatar ?? null,
        points: t.points,
        challenges: t.challenges,
    });
    return { rows: top.map((entry, i) => row(entry, i)), me: mine ? row(mine, myIndex) : null };
}
