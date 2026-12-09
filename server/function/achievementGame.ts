import { MODE_WIN_COUNTER, type AchievementCounter } from "../../shared-types/achievements";

export type AchievementEntry = { userId: number; counter: AchievementCounter; by?: number };

type GamePlayer = { name: string; userId?: number; stillHere: boolean; eliminated: boolean; teamOf?: string };

const correctEntry = (userId: number, count: number | undefined): AchievementEntry[] =>
    count && count > 0 ? [{ userId, counter: "correctAnswers", by: count }] : [];

/**
 * Fin d'une émission de salon : partie jouée, victoire (score du rang 1,
 * égalité comprise, éliminés exclus) et bonnes réponses, pour les comptes encore là à la fin ou
 * éliminés avant. Le classement peut ranger des équipes (`teamOf`).
 */
export function gameAchievementEntries(input: {
    players: GamePlayer[];
    ranking: { name: string; rank: number; score: number; eliminatedAt?: string }[];
    correctByPlayer: Record<string, number>;
    teams: boolean;
    /** Vainqueurs désignés par le moteur (Phare Ouest), à la place du score de tête ; vide : personne ne gagne. */
    winners?: string[];
    /** Partie d'un seul mode doté d'une mission (MODE_WIN_COUNTER) : la victoire compte aussi pour ce mode. */
    modeWin?: AchievementCounter;
}): AchievementEntry[] {
    // Le classement garde les partis et les invités : seuls les participants comptés font une vraie partie à plusieurs.
    const counted = input.players.filter((p) => p.stillHere || p.eliminated);
    const sides = new Set(counted.map((p) => (input.teams ? p.teamOf : p.name)));
    sides.delete(undefined);
    if (sides.size < 2) return [];
    // Décision de l'utilisateur : au moins 2 comptes distincts, sinon on farmerait avec un onglet invité.
    if (new Set(counted.map((p) => p.userId).filter((id) => id !== undefined)).size < 2) return [];
    const ranked = new Set(input.ranking.map((r) => r.name));
    // buildFinalRanking donne des rangs distincts même à score égal : la victoire se partage au score de tête.
    const top = input.ranking.find((r) => r.rank === 1);
    const winners = input.winners ? new Set(input.winners) : new Set(input.ranking.filter((r) => top && !r.eliminatedAt && r.score === top.score).map((r) => r.name));
    return input.players.flatMap((p): AchievementEntry[] => {
        const entry = input.teams ? p.teamOf : p.name;
        // Parti en cours de route : il peut rester au classement, mais sa partie ne compte pas.
        if (p.userId === undefined || !entry || !ranked.has(entry) || (!p.stillHere && !p.eliminated)) return [];
        const won = winners.has(entry);
        return [
            { userId: p.userId, counter: "played" },
            ...(won ? [{ userId: p.userId, counter: "wins" as const }] : []),
            ...(won && input.teams ? [{ userId: p.userId, counter: "teamWins" as const }] : []),
            ...(won && input.modeWin ? [{ userId: p.userId, counter: input.modeWin }] : []),
            ...correctEntry(p.userId, input.correctByPlayer[p.name]),
        ];
    });
}

/** Mission de mode : seulement pour une émission dont toutes les étapes sont de ce mode. */
export function modeWinCounter(steps: unknown): AchievementCounter | undefined {
    if (!Array.isArray(steps) || steps.length === 0) return undefined;
    const modes = new Set(steps.map((s: any) => s?.mode));
    const [mode] = modes;
    return modes.size === 1 && typeof mode === "string" && Object.hasOwn(MODE_WIN_COUNTER, mode) ? MODE_WIN_COUNTER[mode] : undefined;
}

/** Duel classé : le forfaiteur ne compte rien, un match nul compte une partie pour les deux. */
export function duelAchievementEntries(input: {
    players: { name: string; userId?: number }[];
    winner: string | null;
    forfeitLoser: string | null;
    correctByPlayer: Record<string, number>;
}): AchievementEntry[] {
    return input.players.flatMap((p): AchievementEntry[] => {
        if (p.userId === undefined || p.name === input.forfeitLoser) return [];
        const won = p.name === input.winner;
        return [
            { userId: p.userId, counter: "played" },
            ...(won ? [{ userId: p.userId, counter: "wins" as const }, { userId: p.userId, counter: "rankedDuelWins" as const }] : []),
            ...correctEntry(p.userId, input.correctByPlayer[p.name]),
        ];
    });
}
