/**
 * Vainqueur d'un duel d'après le classement de son étape : un forfait
 * l'emporte sur le score, deux scores égaux en tête font une égalité.
 */
export function duelOutcome(stepRanking: { name: string; score: number }[], forfeitLoser: string | null): { winner: string | null; loser: string | null } {
    if (forfeitLoser) {
        const winner = stepRanking.find((entry) => entry.name !== forfeitLoser)?.name ?? null;
        return { winner, loser: forfeitLoser };
    }
    const [first, second] = stepRanking;
    if (!first || !second || first.score === second.score) return { winner: null, loser: null };
    return { winner: first.name, loser: second.name };
}
