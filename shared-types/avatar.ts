/**
 * Avatar de joueur : une petite créature dessinée en SVG côté client
 * (cf. client/src/component/Avatar). On ne stocke que des index dans des
 * listes fixes — jamais de SVG ni de couleur libre venant du client : le
 * serveur valide avec `sanitizeAvatar` avant de rediffuser au salon.
 */
export interface AvatarConfig {
  color: number;
  shape: number;
  eyes: number;
  mouth: number;
  accessory: number;
}

/** Nombre de variantes par trait (doit rester aligné avec le rendu client). */
export const AVATAR_OPTION_COUNTS: Record<keyof AvatarConfig, number> = {
  color: 10,
  shape: 4,
  eyes: 6,
  mouth: 6,
  accessory: 8,
};

export const AVATAR_KEYS = Object.keys(AVATAR_OPTION_COUNTS) as (keyof AvatarConfig)[];

/** Événement client → serveur : changer d'avatar dans le salon courant. */
export const AVATAR_ACTIONS = {
  set: "player:setAvatar",
} as const;

/** Avatar valide, ou null si la donnée reçue n'en est pas un. */
export function sanitizeAvatar(input: unknown): AvatarConfig | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const out = {} as AvatarConfig;
  for (const key of AVATAR_KEYS) {
    const value = raw[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= AVATAR_OPTION_COUNTS[key]) {
      return null;
    }
    out[key] = value;
  }
  return out;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Avatar par défaut, stable pour un même pseudo (tant que le joueur n'en a pas choisi un). */
export function defaultAvatar(name: string): AvatarConfig {
  let h = hash(name || "?");
  const out = {} as AvatarConfig;
  for (const key of AVATAR_KEYS) {
    const count = AVATAR_OPTION_COUNTS[key];
    out[key] = h % count;
    // `^` renvoie un entier signé 32 bits : >>> 0 évite un index négatif.
    h = (Math.floor(h / count) ^ hash(key + name)) >>> 0;
  }
  return out;
}

export function randomAvatar(): AvatarConfig {
  const out = {} as AvatarConfig;
  for (const key of AVATAR_KEYS) out[key] = Math.floor(Math.random() * AVATAR_OPTION_COUNTS[key]);
  return out;
}

/**
 * Taunts (chambrage) : un joueur fait réagir les avatars de l'arène en jeu.
 * Liste fixe — le client n'envoie qu'un index, jamais de texte libre, pour
 * qu'aucun message arbitraire ne soit diffusé à tout le salon.
 */
export const TAUNTS = [
  "Mon poisson rouge vote à droite.",
  "J'ai échangé ma tante contre une tartiflette.",
  "Les pigeons connaissent ton adresse.",
  "Je suis allergique aux mardis.",
  "Ton frigo me doit encore 40 balles.",
  "Quelqu'un a vu mon canoë ?",
  "Je mange des radiateurs au petit-déjeuner.",
  "La lune est un fromage et j'ai des preuves.",
  "J'ai un permis de pêche pour les nuages.",
  "Les escargots, c'est juste des chiens très lents.",
  "Mon horoscope dit que tu sens la soupe.",
  "Je parle couramment le grille-pain.",
  "Toc toc. Qui est là ? Un concombre.",
  "J'ai déjà gagné, mais dans une autre dimension.",
] as const;

/** Délai minimal entre deux taunts d'un même joueur (côté serveur). */
export const TAUNT_COOLDOWN_MS = 2500;

export const TAUNT_ACTIONS = {
  /** Client → serveur : `{ kind: number }` (index dans TAUNTS). */
  send: "player:taunt",
  /** Serveur → salon : `{ name: string, kind: number }`. */
  received: "player:taunted",
} as const;

export function sanitizeTaunt(kind: unknown): number | null {
  return Number.isInteger(kind) && (kind as number) >= 0 && (kind as number) < TAUNTS.length ? (kind as number) : null;
}
