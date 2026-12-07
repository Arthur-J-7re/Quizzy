/**
 * Cinq Étages : plusieurs thèmes, chacun une échelle de 5 barreaux (1 à 5
 * points). Chacun son tour, dans un ordre fixe, un joueur choisit un barreau
 * et répond seul. Contrat commun au serveur et au client.
 */

/** "AUTO" : Carré sur les barreaux 1 à 3, Cash sur 4 et 5. Jamais de Duo. */
export type CinqEtagesDcc = "AUTO" | "CARRE" | "CASH";
export const CINQ_ETAGES_DCC_VALUES: readonly CinqEtagesDcc[] = ["AUTO", "CARRE", "CASH"];

export interface CinqEtagesSettings {
  /** Nombre de thèmes d'un plateau généré (un quizz garde les siens). */
  themes: number;
  answerMs: number;
  penalty: boolean;
  dcc: CinqEtagesDcc;
}

export const DEFAULT_CINQ_ETAGES_SETTINGS: CinqEtagesSettings = { themes: 4, answerMs: 20000, penalty: false, dcc: "AUTO" };
export const CINQ_ETAGES_BOUNDS = {
  themes: { min: 3, max: 6 },
  answerMs: { min: 10000, max: 60000 },
} as const;

export const CINQ_ETAGES_RUNGS = 5;
/** Temps pour choisir un barreau ; passé ce délai, le serveur prend le plus bas. */
export const CINQ_ETAGES_PICK_MS = 15000;
/** Pause après chaque résultat (l'arbitre peut y corriger une réponse libre). */
export const CINQ_ETAGES_REVEAL_MS = 4000;

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && value !== null && value !== "" ? Math.min(Math.max(n, min), max) : fallback;
};

export function sanitizeCinqEtagesSettings(raw: unknown): CinqEtagesSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_CINQ_ETAGES_SETTINGS;
  const b = CINQ_ETAGES_BOUNDS;
  return {
    themes: clampInt(r.themes, b.themes.min, b.themes.max, d.themes),
    answerMs: clampInt(r.answerMs, b.answerMs.min, b.answerMs.max, d.answerMs),
    penalty: r.penalty === true,
    dcc: CINQ_ETAGES_DCC_VALUES.includes(r.dcc as CinqEtagesDcc) ? (r.dcc as CinqEtagesDcc) : d.dcc,
  };
}

/** Un thème du plateau : 5 ids de questions, du barreau 1 point au barreau 5 points. */
export interface CinqEtagesTheme {
  title: string;
  questions: number[];
}

export const cellIndex = (theme: number, rung: number): number => theme * CINQ_ETAGES_RUNGS + rung;
export const cellOf = (index: number): { theme: number; rung: number } => ({
  theme: Math.floor(index / CINQ_ETAGES_RUNGS),
  rung: index % CINQ_ETAGES_RUNGS,
});

export type CinqEtagesPhase = "waiting" | "pick" | "question" | "reveal" | "finished";

export interface CinqEtagesState {
  phase: CinqEtagesPhase;
  /** Joueur dont c'est le tour (null avant le départ et à la fin). */
  turn: string | null;
  order: string[];
  scores: Record<string, number>;
  themes: { title: string; played: boolean[] }[];
  current: { theme: number; rung: number } | null;
  remainingMs: number;
  settings: CinqEtagesSettings;
}

export interface CinqEtagesQuestion {
  player: string;
  theme: number;
  rung: number;
  value: number;
  durationMs: number;
  question: any;
}

export interface CinqEtagesResult {
  player: string;
  theme: number;
  rung: number;
  value: number;
  given: unknown;
  correct: boolean;
  points: number;
  question: any;
  scores: Record<string, number>;
}

export interface CinqEtagesFinished {
  scores: Record<string, number>;
}

export const CINQ_ETAGES_EVENTS = {
  state: "cinqetages:state",
  question: "cinqetages:question",
  result: "cinqetages:result",
  finished: "cinqetages:finished",
  error: "cinqetages:error",
} as const;

export const CINQ_ETAGES_ACTIONS = {
  /** `{ cell }` : index `cellIndex(theme, rung)`. */
  pick: "cinqetages:pick",
  answer: "cinqetages:answer",
} as const;

/** Refus d'un quizz Cinq Étages mal formé (éditeur et routes de création). */
export function cinqEtagesQuizzError(themes: unknown): string | null {
  if (!Array.isArray(themes) || themes.length === 0) return "Ajoute au moins un thème.";
  for (const t of themes) {
    const theme = (t && typeof t === "object" ? t : {}) as { title?: unknown; questions?: unknown };
    if (typeof theme.title !== "string" || !theme.title.trim()) return "Chaque thème doit avoir un titre.";
    if (!Array.isArray(theme.questions) || theme.questions.length !== CINQ_ETAGES_RUNGS) {
      return "Chaque thème doit avoir exactement 5 questions.";
    }
  }
  return null;
}

/** Émission d'une étape, jouée depuis un quizz ou sur un plateau tiré par tags. */
export function cinqEtagesEmission(
  settings: CinqEtagesSettings,
  source: { quizz: number } | { wanted: string[]; blocked: string[] },
) {
  return {
    title: "Cinq Étages",
    creator: null,
    id: null,
    numberOfStep: 1,
    steps: [{
      title: "Cinq Étages",
      name: "Cinq Étages",
      mode: "CINQETAGES",
      cinqEtagesThemes: settings.themes,
      cinqEtagesAnswerMs: settings.answerMs,
      cinqEtagesPenalty: settings.penalty,
      cinqEtagesDcc: settings.dcc,
      ...("quizz" in source
        ? { quizz: source.quizz }
        : { cinqEtagesWantedTags: source.wanted, cinqEtagesBlockedTags: source.blocked }),
    }],
  };
}
