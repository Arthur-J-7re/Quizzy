/**
 * Elo des duels classés, calculé comme aux échecs (FIDE), à une exception
 * près décidée par Arthur : une égalité ne fait bouger personne.
 */

export const ELO_START = 1000;

export type DuelScore = 1 | 0 | 0.5;

/** K de la FIDE : 40 tant que le joueur a moins de 30 duels classés dans le mode, puis 20 (pas de palier à 2400). */
export function kFactor(gamesPlayed: number): number {
    return gamesPlayed < 30 ? 40 : 20;
}

export function eloAfter(rating: number, opponent: number, score: DuelScore, gamesPlayed: number): number {
    if (score === 0.5) return rating;
    const expected = 1 / (1 + 10 ** ((opponent - rating) / 400));
    return Math.round(rating + kFactor(gamesPlayed) * (score - expected));
}
