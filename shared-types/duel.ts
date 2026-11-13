import { Question } from "./question";

export type DuelPhase = "waiting" | "question" | "finished";

export interface DuelPlayerState {
  name: string;
  remainingMs: number;
}

/**
 * État complet du mode Duel (façon Face à Face) : chrono individuel par
 * joueur, décompté seulement pendant le tour de celui qui a la main.
 */
export interface DuelState {
  phase: DuelPhase;
  players: [DuelPlayerState, DuelPlayerState];
  activePlayer: string | null;
  questionIndex: number;
  questionsTotal: number;
  /** Variante "Face à Face" (FaceAFaceDuelGame) uniquement : combien des 4 indices sont révélés. */
  cluesRevealed?: number;
}

/**
 * Question diffusée à tout le monde : les deux joueurs voient la même, seul
 * l'actif répond. `question` (Duel classique) et `clue`/`clueIndex`/`cluesTotal`
 * (variante "Face à Face", un indice à la fois, cf. FaceAFaceDuelGame) sont
 * mutuellement exclusifs — jamais les 2 à la fois. En mode hébergé, `clue` est
 * absent (le présentateur seul le reçoit via `hostQuestion`, il lit à voix
 * haute) : les joueurs ne voient alors que `clueIndex`/`cluesTotal`.
 */
export interface DuelQuestionPayload {
  questionIndex: number;
  questionsTotal: number;
  activePlayer: string;
  question?: Question;
  clue?: string;
  clueIndex?: number;
  cluesTotal?: number;
}

export interface DuelAnswerResult {
  player: string;
  correct: boolean;
  givenAnswer: unknown;
  questionIndex: number;
  questionsTotal: number;
  /** Bonne réponse : passe à l'adversaire. Mauvaise réponse : reste au même joueur. */
  nextActivePlayer: string;
  /** Variante "Face à Face" uniquement : points gagnés (0 si essais épuisés) d'après le nombre d'indices utilisés. */
  points?: number;
}

/**
 * Variante "Face à Face" en mode hébergé (FaceAFaceDuelGame) uniquement :
 * l'indice complet envoyé au seul présentateur, qui le lit à voix haute — les
 * joueurs ne reçoivent que `DuelQuestionPayload` (sans le texte de l'indice).
 */
export interface DuelHostQuestionPayload {
  clue: string;
  clueIndex: number;
  cluesTotal: number;
  activePlayer: string;
}

export type DuelHostVerdict = "correct" | "wrong";

export interface DuelRanking {
  rank: number;
  name: string;
  score: number;
}

/** Événements serveur → client. */
export const DUEL_EVENTS = {
  state: "duel:state",
  question: "duel:question",
  result: "duel:result",
  finished: "duel:finished",
  error: "duel:error",
  /** Variante "Face à Face" hébergée uniquement : indice complet réservé au présentateur. */
  hostQuestion: "duel:hostQuestion",
} as const;

/** Événements client → serveur. */
export const DUEL_ACTIONS = {
  answer: "duel:answer",
  /** Variante "Face à Face" hébergée uniquement : verdict manuel du présentateur. */
  hostJudge: "duel:hostJudge",
} as const;
