/**
 * Masque-mot : jeu coopératif à deux. L'émetteur masque des mots d'une
 * question courte, le devineur tape la réponse avec les mots restés visibles.
 * L'étape MASQUEMOT n'existe que dans son propre salon de 2 places.
 */

export const MASQUE_MOT_SLOTS = 10;
/** Partenaire absent plus longtemps : la partie s'arrête. */
export const MASQUE_MOT_ABSENT_MS = 30_000;
export const MASQUE_MOT_MASK_OPTIONS: (number | null)[] = [null, 30_000, 60_000, 90_000];
export const MASQUE_MOT_GUESS_OPTIONS: (number | null)[] = [null, 15_000, 30_000, 60_000];
export const MASQUE_MOT_ROUNDS = { min: 2, max: 20, default: 10 };

export interface MasqueMotSettings {
  rounds: number;
  /** null = sans limite. */
  maskMs: number | null;
  guessMs: number | null;
  showTheme: boolean;
}

export const DEFAULT_MASQUE_MOT_SETTINGS: MasqueMotSettings = { rounds: MASQUE_MOT_ROUNDS.default, maskMs: null, guessMs: null, showTheme: false };

const pick = (value: unknown, options: (number | null)[]): number | null =>
  options.includes(value as number | null) ? (value as number | null) : null;

export function sanitizeMasqueMotSettings(raw: unknown): MasqueMotSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rounds = Math.trunc(Number(r.rounds));
  return {
    rounds: Number.isFinite(rounds) ? Math.min(Math.max(rounds, MASQUE_MOT_ROUNDS.min), MASQUE_MOT_ROUNDS.max) : MASQUE_MOT_ROUNDS.default,
    maskMs: pick(r.maskMs, MASQUE_MOT_MASK_OPTIONS),
    guessMs: pick(r.guessMs, MASQUE_MOT_GUESS_OPTIONS),
    showTheme: r.showTheme === true,
  };
}

/** Un jeton sans lettre ni chiffre (« ? », « : », guillemets) n'est pas un mot : il se colle à son voisin. */
const isPunctuation = (token: string) => !/[\p{L}\p{N}]/u.test(token);
/** Élision (« d'eau », « qu'il ») : l'article compte comme un mot à part. */
const ELISION = /^([^\p{L}\p{N}]*(?:jusqu|lorsqu|puisqu|quoiqu|qu|[cdjlmnst])['’])(?=[\p{L}\p{N}])/iu;
const TRAILING_QUESTION = /\s*\?\s*$/;

/** Le « ? » final est affiché après les cases, jamais dans la dernière. */
export const endsWithQuestionMark = (title: string) => TRAILING_QUESTION.test(String(title ?? ""));

export function splitQuestionWords(title: string): string[] {
  const words: string[] = [];
  let pending = "";
  const tokens = String(title ?? "").replace(TRAILING_QUESTION, "").trim().split(/\s+/).filter(Boolean)
    .flatMap((token) => {
      const parts: string[] = [];
      let m;
      while ((m = token.match(ELISION))) { parts.push(m[1]); token = token.slice(m[1].length); }
      return [...parts, token];
    });
  for (const token of tokens) {
    if (isPunctuation(token)) {
      // Une ponctuation ouvrante (« ( “) va avec le mot suivant.
      if (words.length > 0 && !pending && !/^[«(“[]/.test(token)) words[words.length - 1] += ` ${token}`;
      else pending += `${token} `;
      continue;
    }
    words.push(pending + token);
    pending = "";
  }
  if (pending && words.length > 0) words[words.length - 1] += ` ${pending.trim()}`;
  return words;
}

export function masqueMotEmission(settings: MasqueMotSettings) {
  return {
    title: "Masque-mot",
    numberOfStep: 1,
    options: { hostModeEnabled: false },
    steps: [{
      title: "Masque-mot",
      name: "Masque-mot",
      mode: "MASQUEMOT",
      masqueMotRounds: settings.rounds,
      masqueMotMaskMs: settings.maskMs,
      masqueMotGuessMs: settings.guessMs,
      masqueMotShowTheme: settings.showTheme,
      inputCount: 2,
      outputCount: 2,
    }],
  };
}

export function emissionHasMasqueMot(steps: unknown): boolean {
  return Array.isArray(steps) && steps.some((s) => s && typeof s === "object" && (s as { mode?: unknown }).mode === "MASQUEMOT");
}

export function masqueMotRoomError(emission: unknown, maxPlayers: number): string | null {
  const steps = (emission && typeof emission === "object" ? (emission as { steps?: unknown }).steps : undefined);
  if (!emissionHasMasqueMot(steps)) return null;
  if ((steps as unknown[]).length !== 1 || maxPlayers !== 2) return "Le Masque-mot se joue dans son propre salon, à deux.";
  return null;
}

export type MasqueMotPhase = "waiting" | "masking" | "guessing" | "reveal" | "finished";

export interface MasqueMotState {
  phase: MasqueMotPhase;
  round: number;
  total: number;
  emitter: string;
  guesser: string;
  score: number;
  paused: boolean;
  remainingMs?: number;
  theme: string | null;
}

/** Envoyé à l'émetteur seul, sans la réponse. */
export interface MasqueMotMasking {
  round: number;
  total: number;
  words: string[];
  theme: string | null;
  /** La question finit par « ? », affiché après les cases. */
  ask?: boolean;
}

/** 10 cases (null = masquée ou vide) ; `answer` seulement chez l'émetteur. */
export interface MasqueMotRevealed {
  slots: (string | null)[];
  answer?: string;
  ask?: boolean;
}

export interface MasqueMotResult {
  round: number;
  total: number;
  emitter: string;
  guesser: string;
  words: string[];
  ask?: boolean;
  visible: number[];
  correctAnswer: string;
  given: string;
  correct: boolean;
  points: number;
  score: number;
}

export interface MasqueMotFinished {
  score: number;
  rounds: MasqueMotResult[];
}

export interface MasqueMotAborted {
  message: string;
}

export const MASQUE_MOT_EVENTS = {
  state: "masquemot:state",
  masking: "masquemot:masking",
  revealed: "masquemot:revealed",
  result: "masquemot:result",
  finished: "masquemot:finished",
  aborted: "masquemot:aborted",
  error: "masquemot:error",
} as const;

export const MASQUE_MOT_ACTIONS = {
  reveal: "masquemot:reveal",
  answer: "masquemot:answer",
  next: "masquemot:next",
  /** Le plateau vient de monter : l'état de départ a pu partir avant ses écouteurs. */
  sync: "masquemot:sync",
} as const;
