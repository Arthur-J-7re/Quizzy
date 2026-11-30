import { Question } from "./question";

/**
 * Mode « Joker en folie » : 3 manches (QCM, QCM rapidité, buzzer en réponse
 * libre) et des jokers block / steal / x2 — cf. server/Class/List/JokerGame.ts
 * et docs/superpowers/specs/2026-11-27-joker-en-folie-design.md.
 */
export type JokerKind = "block" | "steal" | "x2";

export type JokerRound = 1 | 2 | 3;

export type JokerPhase = "waiting" | "joker" | "question" | "answering" | "reveal" | "finished";

export type JokerHand = Record<JokerKind, number>;

export interface JokerPlay {
  player: string;
  joker: JokerKind;
  target?: string;
}

export interface JokerPlayerState {
  name: string;
  score: number;
  hand: JokerHand;
  /** Bloqué sur la question en cours (connu seulement après la phase joker). */
  blocked: boolean;
  /** A déjà répondu (manches 1-2) sur la question en cours. */
  answered: boolean;
}

export interface JokerState {
  phase: JokerPhase;
  round: JokerRound;
  index: number;
  total: number;
  /** 1er tag de la question en cours ("Sans thème" si aucun). */
  tag: string;
  remainingMs?: number;
  players: JokerPlayerState[];
  /** Un steal a déjà été pris sur cette question : les autres sont refusés. */
  stealTaken: boolean;
  /** Jokers retenus sur la question — vide pendant la phase joker (choix cachés). */
  plays: JokerPlay[];
  /** Joker du joueur destinataire de cet état, pendant la phase joker uniquement. */
  myPlay?: JokerPlay;
  /** Manche 3 : joueur qui a la main. */
  buzzer: string | null;
  /** Manche 3 : joueurs exclus des buzzers sur cette question. */
  lockedOut: string[];
  /** Question en cours sans sa réponse (phases "question"/"answering"). */
  question?: Question;
}

export interface JokerPlayerResult {
  name: string;
  /** Résultat brut selon le barème de la manche. */
  raw: number;
  /** Après x2 (égal à `raw` sans x2). */
  afterX2: number;
  stolenBy?: string;
  stoleFrom?: string;
  /** Points volés (côté voleur). */
  stolen: number;
  total: number;
  /** Joker annulé par un block (rendu au joueur). */
  cancelled?: JokerKind;
}

export interface JokerRevealPayload {
  index: number;
  question: Question;
  results: JokerPlayerResult[];
}

export interface JokerRanking {
  rank: number;
  name: string;
  score: number;
}

export const JOKER_PHASE_MS = 8000;
export const JOKER_QCM_MS = 15000;
export const JOKER_BUZZ_OPEN_MS = 15000;
export const JOKER_ANSWER_MS = 5000;
export const JOKER_REVEAL_MS = 3000;
export const JOKER_REFILL_EVERY = 5;
export const JOKER_MIN_QUESTIONS = 15;
export const JOKER_START_HAND: JokerHand = { block: 1, steal: 1, x2: 1 };
export const JOKER_KINDS: JokerKind[] = ["block", "steal", "x2"];

/** Colonne « à choix » (manches 1-2) : DCC jouée en Carré, Intrus convertie en QCM. */
export const JOKER_CHOICE_MODES = ["QCM", "DCC", "INTRUS"];
/** Colonne « réponse libre » (manche 3) : DCC jouée en Cash. */
export const JOKER_FREE_MODES = ["FREE", "DCC"];

/** Événements serveur → client. */
export const JOKER_EVENTS = {
  state: "joker:state",
  question: "joker:question",
  reveal: "joker:reveal",
  finished: "joker:finished",
  error: "joker:error",
} as const;

/** Événements client → serveur. */
export const JOKER_ACTIONS = {
  /** `{ joker, target? }` pendant la phase joker. */
  useJoker: "joker:useJoker",
  /** Manches 1-2 : réponse au QCM ; manche 3 : réponse tapée après le buzz. */
  answer: "joker:answer",
  buzz: "joker:buzz",
} as const;

/**
 * Composition d'un quizz JOKER : `questionIds` = questions à choix d'abord
 * (`choiceCount` premières), puis réponses libres. Fonction pure, partagée par
 * le serveur (validation, lancement) et l'éditeur (erreur en direct).
 */
export function jokerCompatibilityError(questionIds: number[], modeById: Map<number, string>, choiceCount: number): string | null {
  if (questionIds.length < JOKER_MIN_QUESTIONS) {
    return `Un quizz Joker en folie doit contenir au moins ${JOKER_MIN_QUESTIONS} questions.`;
  }
  if (questionIds.length % 3 !== 0 || choiceCount * 3 !== questionIds.length * 2) {
    return "Un quizz Joker en folie doit avoir exactement 2/3 de questions à choix et 1/3 de réponses libres (nombre total multiple de 3).";
  }
  const duplicate = questionIds.find((id, i) => questionIds.indexOf(id) !== i);
  if (duplicate !== undefined) return `La question ${duplicate} est présente plusieurs fois.`;
  for (const [i, id] of questionIds.entries()) {
    const mode = modeById.get(id) ?? "";
    if (i < choiceCount && !JOKER_CHOICE_MODES.includes(mode)) {
      return `La question ${id} n'est pas une question à choix (QCM, DCC ou Intrus).`;
    }
    if (i >= choiceCount && !JOKER_FREE_MODES.includes(mode)) {
      return `La question ${id} n'est pas une question à réponse libre (libre ou DCC).`;
    }
  }
  return null;
}

/** `choiceCount` après suppression de `deletedId` : décrémenté si la question était dans la colonne à choix. */
export function nextChoiceCount(questionIds: number[], choiceCount: number, deletedId: number): number {
  const index = questionIds.indexOf(deletedId);
  return index >= 0 && index < choiceCount ? choiceCount - 1 : choiceCount;
}

/** Tirage dynamique : plus grande composition valide (2n à choix, n libres) ; la validité (≥ 15) reste à vérifier. */
export function trimJokerDraw(choiceIds: number[], freeIds: number[]): { questions: number[]; choiceCount: number } {
  const n = Math.min(Math.floor(choiceIds.length / 2), freeIds.length);
  return { questions: [...choiceIds.slice(0, 2 * n), ...freeIds.slice(0, n)], choiceCount: 2 * n };
}
