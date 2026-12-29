/**
 * Conquête : une grille carrée de cases, chacune cachant une question avec un
 * indice. Chacun son tour, un joueur choisit une case et répond seul ; une
 * bonne réponse colorie la case et ses voisines, une mauvaise la grise.
 * Contrat commun au serveur et au client.
 */
import { TEAM_COLORS, type TeamPattern } from "./teams";

export type ConqueteDcc = "CARRE" | "CASH";
export const CONQUETE_DCC_VALUES: readonly ConqueteDcc[] = ["CARRE", "CASH"];

export interface ConqueteSettings {
  size: number;
  answerMs: number;
  dcc: ConqueteDcc;
}

export const DEFAULT_CONQUETE_SETTINGS: ConqueteSettings = { size: 6, answerMs: 20000, dcc: "CARRE" };
export const CONQUETE_BOUNDS = {
  size: { min: 5, max: 8 },
  answerMs: { min: 10000, max: 60000 },
} as const;

/** Temps pour choisir une case ; passé ce délai, le serveur en tire une libre. */
export const CONQUETE_PICK_MS = 15000;
/** Premier choix de la partie : le temps de lire tous les indices de la grille. */
export const CONQUETE_FIRST_PICK_MS = 60000;
/** Pause après chaque résultat (l'arbitre peut y corriger une réponse libre). */
export const CONQUETE_REVEAL_MS = 4000;
export const CONQUETE_HINT_MAX = 40;

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && value !== null && value !== "" ? Math.min(Math.max(n, min), max) : fallback;
};

export function sanitizeConqueteSettings(raw: unknown): ConqueteSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_CONQUETE_SETTINGS;
  const b = CONQUETE_BOUNDS;
  return {
    size: clampInt(r.size, b.size.min, b.size.max, d.size),
    answerMs: clampInt(r.answerMs, b.answerMs.min, b.answerMs.max, d.answerMs),
    dcc: CONQUETE_DCC_VALUES.includes(r.dcc as ConqueteDcc) ? (r.dcc as ConqueteDcc) : d.dcc,
  };
}

/** Jusqu'à 10 joueurs ou équipes : les 6 couleurs d'équipe, puis 4 de plus, chacune avec son motif. */
export const CONQUETE_PALETTE: { key: string; label: string; color: string; pattern: TeamPattern }[] = [
  ...TEAM_COLORS,
  { key: "rose", label: "rose", color: "#ec4899", pattern: "diagonal" },
  { key: "cyan", label: "cyan", color: "#06b6d4", pattern: "grid" },
  { key: "lime", label: "lime", color: "#84cc16", pattern: "zigzag" },
  { key: "ardoise", label: "ardoise", color: "#475569", pattern: "rings" },
];

/** Définition d'une case dans un quizz ou un tirage. */
export interface ConqueteCellDef {
  question: number;
  hint: string;
}

/** Case telle que la voit le client : `hint` est null tant qu'elle n'est pas révélée. */
export interface ConqueteCell {
  hint: string | null;
  owner: string | null;
  gray: boolean;
}

export type ConquetePhase = "waiting" | "pick" | "question" | "reveal" | "finished";

export interface ConqueteState {
  phase: ConquetePhase;
  turn: string | null;
  order: string[];
  size: number;
  cells: ConqueteCell[];
  /** Joueur ou équipe → index dans `CONQUETE_PALETTE`. */
  colors: Record<string, number>;
  /** Cases à sa couleur. */
  counts: Record<string, number>;
  /** Bonnes réponses (départage les égalités). */
  correct: Record<string, number>;
  current: number | null;
  remainingMs: number;
  settings: ConqueteSettings;
}

export interface ConqueteQuestion {
  player: string;
  cell: number;
  durationMs: number;
  question: any;
}

/** Charge utile de `conquete:finished`. */
export interface ConqueteFinished {
  counts: Record<string, number>;
  correct: Record<string, number>;
}

export interface ConqueteResult {
  player: string;
  cell: number;
  given: unknown;
  correct: boolean;
  /** Cases coloriées par ce résultat, vide si la réponse est fausse. */
  painted: number[];
  question: any;
  counts: Record<string, number>;
}

export const CONQUETE_EVENTS = {
  state: "conquete:state",
  question: "conquete:question",
  result: "conquete:result",
  finished: "conquete:finished",
  error: "conquete:error",
} as const;

export const CONQUETE_ACTIONS = {
  /** `{ cell }` : index `row * size + col`. */
  pick: "conquete:pick",
  answer: "conquete:answer",
} as const;

/** Refus d'un quizz Conquête mal formé (éditeur et routes de création). */
export function conqueteQuizzError(size: unknown, cells: unknown): string | null {
  const b = CONQUETE_BOUNDS.size;
  if (!Number.isInteger(size) || (size as number) < b.min || (size as number) > b.max) {
    return `La grille fait de ${b.min}×${b.min} à ${b.max}×${b.max}.`;
  }
  const bad = "Chaque case doit avoir une question et un indice.";
  if (!Array.isArray(cells) || cells.length !== (size as number) ** 2) return bad;
  for (const c of cells) {
    const cell = (c && typeof c === "object" ? c : {}) as { question?: unknown; hint?: unknown };
    if (!Number.isInteger(cell.question) || (cell.question as number) <= 0) return bad;
    if (typeof cell.hint !== "string") return bad;
    const hint = cell.hint.trim();
    if (!hint || hint.length > CONQUETE_HINT_MAX) return bad;
  }
  return null;
}

/** Émission d'une étape, jouée depuis un quizz ou sur une grille tirée par tags. */
export function conqueteEmission(
  settings: ConqueteSettings,
  source: { quizz: number } | { wanted: string[]; blocked: string[] },
) {
  return {
    title: "Conquête",
    creator: null,
    id: null,
    numberOfStep: 1,
    steps: [{
      title: "Conquête",
      name: "Conquête",
      mode: "CONQUETE",
      conqueteSize: settings.size,
      conqueteAnswerMs: settings.answerMs,
      conqueteDcc: settings.dcc,
      ...("quizz" in source
        ? { quizz: source.quizz }
        : { conqueteWantedTags: source.wanted, conqueteBlockedTags: source.blocked }),
    }],
  };
}

/** Nom d'une case dans l'éditeur, façon échecs : lettre de colonne puis numéro de ligne, A1 en haut à gauche. */
export function conqueteCellLabel(index: number, size: number): string {
  return `${String.fromCharCode(65 + (index % size))}${Math.floor(index / size) + 1}`;
}

/** Première case sans question après `from` (ordre de lecture), en reprenant au début ; null si la grille est pleine. */
export function nextEmptyCell(cells: { question: number | null }[], from: number): number | null {
  for (let step = 1; step <= cells.length; step++) {
    const i = (from + step) % cells.length;
    if (cells[i].question === null) return i;
  }
  return null;
}
