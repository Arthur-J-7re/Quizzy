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
  /** Variante "Face à Face" uniquement : jauge, main et scores (les `remainingMs` ne servent pas). */
  faceAFace?: FaceAFaceState;
}

/**
 * "choice" : `chooser` voit le thème et décide s'il prend la main ou la laisse.
 * "clues" : la jauge tourne (4 paliers, un indice chacun), seul `hand` peut buzzer.
 * "buzzed" : jauge en pause, le présentateur juge la réponse donnée à voix haute.
 */
export type FaceAFaceStage = "choice" | "clues" | "buzzed";

export interface FaceAFaceState {
  stage: FaceAFaceStage;
  chooser: string;
  theme: string;
  hand: string | null;
  elapsedMs: number;
  tierDurationMs: number;
  /** Palier courant (0 à 3) = indice affiché ; vaut `tierPoints[tier]` points. */
  tier: number;
  tierPoints: number[];
  /** Indices révélés — vide en mode hébergé (seul le présentateur les reçoit). */
  clues: string[];
  scores: Record<string, number>;
  target: number;
  /** Sans présentateur : temps (ms) pour taper sa réponse après le buzz. */
  answerMs?: number;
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
  /** Variante "Face à Face" uniquement : réponse attendue, montrée quand la question se termine. */
  answer?: string;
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
  /** Réponse(s) attendue(s), pour que le présentateur puisse juger. */
  answers?: string[];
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
  /** Variante "Face à Face" uniquement : le joueur qui voit le thème prend la main (`start: true`) ou la laisse. */
  choose: "duel:choose",
  /** Variante "Face à Face" hébergée uniquement : le joueur qui a la main buzze, la jauge s'arrête. */
  buzz: "duel:buzz",
} as const;
