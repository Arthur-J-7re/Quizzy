import { Question } from "./question";

/**
 * Round « Les 9 points gagnants » (Questions pour un Champion) : buzzer arbitré
 * côté serveur, un seul joueur a la main — cf. server/Class/List/NinePointsGame.ts
 * et docs/superpowers/specs/2026-11-13-neuf-points-gagnants-design.md.
 */
export type NinePointsPhase = "waiting" | "open" | "answering" | "reveal" | "finished";

export type NinePointsHostVerdict = "correct" | "wrong";

export type NinePointsValue = 1 | 2 | 3;

export interface NinePointsPlayerState {
  name: string;
  score: number;
  /** Rang de qualification (1 = premier à 9 points), `null` tant qu'il est en lice. */
  qualifiedRank: number | null;
}

export interface NinePointsState {
  phase: NinePointsPhase;
  index: number;
  total: number;
  /** Valeur de la question en cours, figée à son lancement. */
  value: NinePointsValue;
  players: NinePointsPlayerState[];
  /** Joueur qui a la main (phase "answering"). */
  buzzer: string | null;
  /** Joueurs exclus des buzzers pour la question en cours. */
  lockedOut: string[];
  lastWrong: { player: string; given: unknown } | null;
  remainingMs?: number;
}

/** `question` absent pour les joueurs en mode présentateur : seul le présentateur reçoit le texte. */
export interface NinePointsQuestionPayload {
  index: number;
  total: number;
  value: NinePointsValue;
  question?: Question;
}

export interface NinePointsRevealPayload {
  index: number;
  question: Question;
  winner: string | null;
  points: number;
}

export interface NinePointsRanking {
  rank: number;
  name: string;
  score: number;
}

export const NINE_POINTS_TARGET = 9;
export const NINE_POINTS_MIN_QUESTIONS = 30;

/** Événements serveur → client. */
export const NINE_POINTS_EVENTS = {
  state: "ninePoints:state",
  question: "ninePoints:question",
  reveal: "ninePoints:reveal",
  finished: "ninePoints:finished",
  error: "ninePoints:error",
} as const;

/** Événements client → serveur. */
export const NINE_POINTS_ACTIONS = {
  buzz: "ninePoints:buzz",
  /** Sans présentateur uniquement : réponse tapée du joueur qui a la main. */
  answer: "ninePoints:answer",
  /** Réservé au présentateur : verdict sur la réponse donnée à voix haute. */
  hostJudge: "ninePoints:hostJudge",
} as const;
