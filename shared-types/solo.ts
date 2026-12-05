import type { AvatarConfig } from "./avatar";

/** Statut de modération d'un quizz Liste proposé en défi. */
export type ChallengeStatus = "none" | "pending" | "approved" | "rejected";
export const CHALLENGE_STATUSES: ChallengeStatus[] = ["none", "pending", "approved", "rejected"];

export const CHALLENGE_MIN_QUESTIONS = 5;
export const CHALLENGE_MAX_POINTS = 1000;
/** Part de la rapidité dans les points d'une question (décision : 80/20). */
export const CHALLENGE_SPEED_SHARE = 0.2;
/** Une série d'entraînement inactive depuis 1 h est oubliée. */
export const TRAINING_IDLE_MS = 3_600_000;

/** Question servie en solo, toujours sans sa réponse. */
export interface SoloQuestion {
    index: number;
    total: number | null; // null = entraînement (série sans fin)
    question: unknown;
    durationMs: number | null; // null = sans chrono
    endsAt: number | null;
    /** Temps restant au moment de l'envoi (horloge du serveur) : le client ne dépend pas de son horloge. */
    remainingMs: number | null;
}

export interface SoloAnswerResult {
    correct: boolean;
    correctAnswer: unknown;
    given: unknown;
    points: number;
    total: number;
    finished: boolean;
}

export type ChallengeUnrankedReason = "guest" | "creator" | "alreadyPlayed" | "notApproved";

export interface ChallengeStart {
    attemptId: string;
    title: string;
    total: number;
    durationMs: number;
    ranked: boolean;
    unrankedReason: ChallengeUnrankedReason | null;
    myPoints: number | null;
}

export interface ChallengeCard {
    quizzId: number;
    title: string;
    creator: { username: string; avatar: AvatarConfig | null };
    questionCount: number;
    players: number;
    myPoints: number | null;
    approvedAt: string | null;
}

export interface TrainingStart { sessionId: string }
export interface TrainingRecap {
    answered: number;
    correct: number;
    byTag: { tag: string; answered: number; correct: number }[];
}

export interface ChallengeLeaderboardRow {
    rank: number;
    userId: number;
    username: string;
    avatar: AvatarConfig | null;
    points: number;
    challenges: number;
}
export interface ChallengeLeaderboard { rows: ChallengeLeaderboardRow[]; me: ChallengeLeaderboardRow | null }
