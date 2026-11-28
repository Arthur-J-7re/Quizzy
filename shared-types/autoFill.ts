import type { Question } from "./question";
import { FORCED_TYPE_ALLOWED_MODES, type ForcedQuestionType } from "./scoring";
import { JOKER_CHOICE_MODES, JOKER_FREE_MODES, JOKER_MIN_QUESTIONS } from "./joker";
import { NINE_POINTS_MIN_QUESTIONS } from "./ninePoints";

/**
 * Remplissage automatique des éditeurs de quizz et de thème : planification
 * pure (quels types, quelle tranche de niveau, quelle colonne du Joker), le
 * tirage lui-même se fait côté serveur (server/function/questionAutoFill.ts).
 * Cf. docs/superpowers/specs/2026-11-27-remplissage-automatique-design.md.
 */
export type LevelTier = "easy" | "medium" | "hard";
export type AutoFillLevel = "all" | LevelTier | "mixed";
export type AutoFillProfile = "LIST" | "COUP_PAR_COUP" | "FACE_A_FACE" | "NINE_POINTS" | "JOKER" | "THEME" | "GRID_NEUTRAL";

export interface AutoFillRequest {
  profile: AutoFillProfile;
  /** Nombre total visé (sélection actuelle comprise). */
  count: number;
  wantedTags: string[];
  excludedTags: string[];
  level: AutoFillLevel;
  /** Profils LIST et THEME uniquement : type de question imposé par l'éditeur. */
  forcedType?: ForcedQuestionType;
  /** Questions déjà sélectionnées : jamais renvoyées. */
  excludedIds: number[];
  currentCount: number;
  /** Joker : questions déjà dans la colonne à choix / libre. */
  currentChoice?: number;
  currentFree?: number;
}

export interface AutoFillSlot {
  modes: string[];
  tier: LevelTier | null;
  column?: "choice" | "free";
}

export interface AutoFillResponse {
  questions: (Question & { column?: "choice" | "free" })[];
  missing: number;
  /** Tags voulus qui n'existent pas (aucune question ne peut les porter). */
  unknownTags?: string[];
}

export interface ThemeAutoFillRequest {
  count: number;
  wantedTags: string[];
  excludedTags: string[];
  minQuestions: number;
  excludedIds: number[];
}

export interface ThemeAutoFillResponse {
  themes: { theme_id: number; title: string; questions: number[]; tags: string[] }[];
  missing: number;
}

/** Mêmes bornes que `levelColor` (scoring.ts) : vert 1-3, orange 4-7, rouge 8-10. */
export const LEVEL_RANGES: Record<LevelTier, [number, number]> = { easy: [1, 3], medium: [4, 7], hard: [8, 10] };
const TIERS: LevelTier[] = ["easy", "medium", "hard"];

export const AUTO_FILL_MIN: Partial<Record<AutoFillProfile, number>> = {
  NINE_POINTS: NINE_POINTS_MIN_QUESTIONS,
  JOKER: JOKER_MIN_QUESTIONS,
};

export function levelTier(level: number | null | undefined): LevelTier {
  const lvl = level ?? 1;
  if (lvl <= LEVEL_RANGES.easy[1]) return "easy";
  if (lvl <= LEVEL_RANGES.medium[1]) return "medium";
  return "hard";
}

/** Types de question autorisés par profil — décidés ici, jamais par le client. */
export function allowedModes(profile: AutoFillProfile, forcedType?: ForcedQuestionType): string[] {
  switch (profile) {
    case "COUP_PAR_COUP": return ["INTRUS"];
    case "FACE_A_FACE": return ["FACE_A_FACE"];
    case "NINE_POINTS": return ["FREE", "DCC"];
    case "JOKER": return [...new Set([...JOKER_CHOICE_MODES, ...JOKER_FREE_MODES])];
    case "GRID_NEUTRAL": return FORCED_TYPE_ALLOWED_MODES.ALL;
    default: return FORCED_TYPE_ALLOWED_MODES[forcedType ?? "ALL"];
  }
}

const tierFor = (level: AutoFillLevel, i: number): LevelTier | null => {
  if (level === "all") return null;
  if (level === "mixed") return TIERS[i % 3];
  return level;
};

/** Un créneau par question à tirer, dans l'ordre où elles s'ajouteront à la sélection. */
export function planAutoFill(req: AutoFillRequest): AutoFillSlot[] {
  if (req.profile === "JOKER") {
    const choice = req.currentChoice ?? 0;
    const free = req.currentFree ?? 0;
    const raw = Math.max(req.count, JOKER_MIN_QUESTIONS, Math.ceil((choice * 3) / 2), free * 3);
    const total = Math.ceil(raw / 3) * 3;
    const choiceSlots = Math.max(0, (total * 2) / 3 - choice);
    const freeSlots = Math.max(0, total / 3 - free);
    let i = 0;
    const slot = (column: "choice" | "free"): AutoFillSlot => ({
      modes: column === "choice" ? JOKER_CHOICE_MODES : JOKER_FREE_MODES,
      tier: tierFor(req.level, i++),
      column,
    });
    return [...Array.from({ length: choiceSlots }, () => slot("choice")), ...Array.from({ length: freeSlots }, () => slot("free"))];
  }

  const count = Math.max(req.count, AUTO_FILL_MIN[req.profile] ?? 0);
  const toDraw = Math.max(0, count - req.currentCount);
  const modes = allowedModes(req.profile, req.forcedType);
  return Array.from({ length: toDraw }, (_, i) => ({
    modes,
    // 9 points : position dans le quizz → facile, moyen, difficile en boucle.
    tier: req.profile === "NINE_POINTS" ? TIERS[(req.currentCount + i) % 3] : tierFor(req.level, i),
  }));
}

/** Tags de thème canoniques : trim, majuscules, dédoublonnés, 5 au maximum (même forme que les tags de question). */
export function normalizeThemeTags(names: string[]): string[] {
  const seen = new Set<string>();
  for (const raw of names) {
    const name = String(raw ?? "").trim().toUpperCase();
    if (name) seen.add(name);
  }
  return [...seen].slice(0, 5);
}
