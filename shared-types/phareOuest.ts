import type { Question } from "./question";

/**
 * Phare Ouest : mode de salon. Chaque bonne réponse permet de prendre le
 * point, de tirer sur un adversaire ou de se protéger ; actions résolues
 * simultanément. L'étape PHAREOUEST n'existe que dans son propre salon
 * (une seule étape), jamais dans une émission.
 * Cf. docs/superpowers/specs/2026-12-06-phare-ouest-design.md.
 */

export type PhareOuestAction = { kind: "point" } | { kind: "protect" } | { kind: "shoot"; target: string };

export interface PhareOuestSettings {
  lives: number;
  /** Points pour gagner. */
  target: number;
  /** Points minimum du dernier survivant pour gagner seul. */
  lastStandMin: number;
  answerMs: number;
}

export const DEFAULT_PHARE_OUEST_SETTINGS: PhareOuestSettings = { lives: 3, target: 10, lastStandMin: 5, answerMs: 20_000 };
export const PHARE_OUEST_BOUNDS = {
  lives: { min: 1, max: 5 },
  target: { min: 5, max: 20 },
  answerMs: { min: 10_000, max: 60_000 },
} as const;
/** Pause après chaque résolution : la mise en scène (~3 s) plus le temps de lire. */
export const PHARE_OUEST_REVEAL_MS = 8000;

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && value !== null && value !== "" ? Math.min(Math.max(n, min), max) : fallback;
};

export function sanitizePhareOuestSettings(raw: unknown): PhareOuestSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_PHARE_OUEST_SETTINGS;
  const b = PHARE_OUEST_BOUNDS;
  const target = clampInt(r.target, b.target.min, b.target.max, d.target);
  return {
    lives: clampInt(r.lives, b.lives.min, b.lives.max, d.lives),
    target,
    lastStandMin: clampInt(r.lastStandMin, 1, target, Math.min(d.lastStandMin, target)),
    answerMs: clampInt(r.answerMs, b.answerMs.min, b.answerMs.max, d.answerMs),
  };
}

/** L'action vient du client : toute forme invalide revient à prendre le point. */
export function sanitizePhareOuestAction(raw: unknown): PhareOuestAction {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (r.kind === "protect") return { kind: "protect" };
  if (r.kind === "shoot" && typeof r.target === "string" && r.target.trim()) return { kind: "shoot", target: r.target.trim() };
  return { kind: "point" };
}

export interface PhareOuestPlayer {
  name: string;
  lives: number;
  points: number;
  alive: boolean;
}

/** Dans l'ordre de la mise en scène : points et protections, puis tirs, puis vies perdues. */
export type PhareOuestRoundEvent =
  | { type: "point"; player: string; kept: boolean }
  | { type: "protect"; player: string }
  | { type: "shot"; shooter: string; target: string; blocked: boolean }
  | { type: "lifeLost"; player: string; eliminated: boolean };

export type PhareOuestEnd =
  | { kind: "winners"; winners: string[] }
  | { kind: "nobody"; reason: "allDead" | "lastStandTooLow" | "noQuestions"; survivor?: string; points?: number };

export type PhareOuestPhase = "waiting" | "question" | "reveal" | "finished";

export interface PhareOuestState {
  phase: PhareOuestPhase;
  index: number;
  players: PhareOuestPlayer[];
  answeredNames: string[];
  remainingMs?: number;
  settings: PhareOuestSettings;
}

export interface PhareOuestQuestionPayload {
  index: number;
  durationMs: number;
  question: Question;
}

export interface PhareOuestResult {
  index: number;
  question: Question;
  answers: { player: string; given: unknown; correct: boolean }[];
  events: PhareOuestRoundEvent[];
  players: PhareOuestPlayer[];
  end: PhareOuestEnd | null;
}

export interface PhareOuestFinished {
  end: PhareOuestEnd;
  players: PhareOuestPlayer[];
}

export const PHARE_OUEST_EVENTS = {
  state: "phareouest:state",
  question: "phareouest:question",
  result: "phareouest:result",
  finished: "phareouest:finished",
  error: "phareouest:error",
} as const;

/** Client → serveur : `{ answer, action }`, envoyés ensemble. */
export const PHARE_OUEST_ACTIONS = { answer: "phareouest:answer" } as const;

export function emissionHasPhareOuest(steps: unknown): boolean {
  return Array.isArray(steps) && steps.some((s) => s && typeof s === "object" && (s as { mode?: unknown }).mode === "PHAREOUEST");
}

export function phareOuestRoomError(emission: unknown): string | null {
  const steps = emission && typeof emission === "object" ? (emission as { steps?: unknown }).steps : undefined;
  if (!emissionHasPhareOuest(steps)) return null;
  return (steps as unknown[]).length === 1 ? null : "Phare Ouest se joue dans son propre salon.";
}

export function phareOuestEmission(settings: PhareOuestSettings, tags: { wanted: string[]; blocked: string[] }) {
  return {
    title: "Phare Ouest",
    creator: null,
    id: null,
    numberOfStep: 1,
    options: { hostModeEnabled: false },
    steps: [{
      title: "Phare Ouest",
      name: "Phare Ouest",
      mode: "PHAREOUEST",
      phareOuestLives: settings.lives,
      phareOuestTarget: settings.target,
      phareOuestLastStand: settings.lastStandMin,
      phareOuestAnswerMs: settings.answerMs,
      phareOuestWantedTags: tags.wanted,
      phareOuestBlockedTags: tags.blocked,
    }],
  };
}
