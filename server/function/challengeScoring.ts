import { CHALLENGE_MAX_POINTS, CHALLENGE_SPEED_SHARE } from "../../shared-types/solo";

/** Version du barème, écrite sur chaque tentative : un changement de barème se recalcule depuis les réponses brutes. */
export const SCORING_VERSION = 1;

/** Points d'une question d'un défi de `n` questions (non arrondis). Ramené sur 1000 quelle que soit la longueur. */
export function questionPoints(n: number, correct: boolean, remainingMs: number, durationMs: number): number {
    if (!correct || n <= 0) return 0;
    const share = CHALLENGE_MAX_POINTS / n;
    // Réponse dans la marge réseau : temps restant négatif, bonus nul.
    const speed = durationMs > 0 ? Math.min(1, Math.max(0, remainingMs / durationMs)) : 0;
    return share * (1 - CHALLENGE_SPEED_SHARE) + share * CHALLENGE_SPEED_SHARE * speed;
}

export function attemptPoints(n: number, answers: { correct: boolean; remainingMs: number; durationMs: number }[]): number {
    return Math.round(answers.reduce((sum, a) => sum + questionPoints(n, a.correct, a.remainingMs, a.durationMs), 0));
}
