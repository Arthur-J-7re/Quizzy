/**
 * Duels de la page Duo (Points, Battle Royale, Chrono) : formats autorisés,
 * émission jouée par le salon, événements de la file d'attente et du lobby
 * « Prêt ». Un duel est un salon de 2 places qui porte une émission d'une
 * seule étape : les moteurs et plateaux existants servent tels quels.
 */

import type { AvatarConfig } from "./avatar";

export type DuelKind = "POINTS" | "BR" | "CHRONO";

export interface DuelFormat {
  kind: DuelKind;
  variant: number;
}

/** Variante = questions (Points), vies (BR) ou secondes par joueur (Chrono). */
export const DUEL_VARIANTS: Record<DuelKind, number[]> = {
  POINTS: [15, 20, 25],
  BR: [3, 5],
  CHRONO: [60, 90, 120],
};

export const DUEL_KINDS: DuelKind[] = ["POINTS", "BR", "CHRONO"];

export const DUEL_KIND_LABEL: Record<DuelKind, string> = {
  POINTS: "Points",
  BR: "Battle Royale",
  CHRONO: "Chrono",
};

/** Le format vient du client : seule la liste fermée passe. */
export function sanitizeDuelFormat(raw: unknown): DuelFormat | null {
  if (!raw || typeof raw !== "object") return null;
  const { kind, variant } = raw as { kind?: unknown; variant?: unknown };
  if (typeof kind !== "string" || !(DUEL_KINDS as string[]).includes(kind)) return null;
  if (typeof variant !== "number" || !DUEL_VARIANTS[kind as DuelKind].includes(variant)) return null;
  return { kind: kind as DuelKind, variant };
}

export const duelFormatKey = (f: DuelFormat): string => `${f.kind}:${f.variant}`;

export interface DuelEmission {
  title: string;
  numberOfStep: number;
  steps: Record<string, unknown>[];
  auto?: { wantedTags: string[]; excludedTags: string[] };
  options?: { hostModeEnabled: boolean };
}

/**
 * Émission d'un duel. Points et BR tirent déjà leurs questions approuvées au
 * hasard (aucun tag = toutes) ; Chrono rejoue le moteur Duel sur un quizz
 * généré au lancement (émission automatique), assez long pour ne presque
 * jamais s'épuiser.
 */
export function duelEmission(f: DuelFormat): DuelEmission {
  if (f.kind === "POINTS") {
    return {
      title: "Duel · Points",
      numberOfStep: 1,
      steps: [{ title: "Duel", name: "Duel", mode: "POINTS", pointsRoundCount: f.variant, pointsForcedType: "ALL", pointsWantedTags: [], pointsBlockedTags: [] }],
    };
  }
  if (f.kind === "BR") {
    return {
      title: "Duel · Battle Royale",
      numberOfStep: 1,
      steps: [{ title: "Duel", name: "Duel", mode: "BR", brNumberOfLife: f.variant, brForcedType: "ALL", brWantedTags: [], brBlockedTags: [] }],
    };
  }
  return {
    title: "Duel · Chrono",
    numberOfStep: 1,
    auto: { wantedTags: [], excludedTags: [] },
    options: { hostModeEnabled: false },
    steps: [{ title: "Duel", name: "Duel", mode: "DUEL", autoCount: 60, duelTimePerPlayerMs: f.variant * 1000, inputCount: 2, outputCount: 1 }],
  };
}

/** Client → serveur. */
export const MATCH_ACTIONS = {
  /** `{ format: DuelFormat, ranked: boolean }` */
  search: "match:search",
  cancel: "match:cancel",
  ready: "match:ready",
  rulesDone: "match:rulesDone",
} as const;

/** Serveur → client. */
export const MATCH_EVENTS = {
  /** `{ since: number }` */
  searching: "match:searching",
  /** `{ roomId: string }` */
  matched: "match:matched",
  /** `{ message: string }` */
  expired: "match:expired",
  /** `{ message: string }` */
  searchError: "match:searchError",
  /** `DuelResult` */
  result: "match:result",
} as const;

/** `infoRoom.duel` d'un duel au hasard (clés = pseudos). */
export interface DuelRoomInfo {
  format: DuelFormat;
  ranked: boolean;
  ready: string[];
  readyEndsAt: number | null;
  elo: Record<string, number>;
}

export interface DuelResult {
  winner: string | null;
  forfeit: boolean;
  elo: Record<string, { before: number; after: number }>;
}

export const DUEL_READY_MS = 30_000;
export const DUEL_FORFEIT_MS = 30_000;
export const DUEL_SUGGEST_FRIEND_MS = 60_000;

/** Il faut ce nombre de duels classés dans un mode pour figurer au classement. */
export const LEADERBOARD_MIN_GAMES = 5;
export const LEADERBOARD_SIZE = 50;

export interface LeaderboardRow {
  rank: number;
  userId: number;
  username: string;
  avatar: AvatarConfig | null;
  elo: number;
  games: number;
}

export interface Leaderboard {
  kind: DuelKind;
  rows: LeaderboardRow[];
  /** Le joueur connecté, s'il est classé mais hors du top. */
  me: LeaderboardRow | null;
}

/** `GET /duel/ratings/me` */
export type MyDuelRatings = Record<DuelKind, { elo: number; games: number }>;
