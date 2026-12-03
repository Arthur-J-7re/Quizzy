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
 * Taunts (chambrage) : le taunteur fait une figure en bondissant, les autres
 * avatars de l'arène sautillent. Pas de texte (décision produit) : le client
 * n'envoie que l'index d'une figure de cette liste fixe, validé par le serveur.
 * Chaque figure a son bruitage (cf. TAUNT_SOUNDS côté client, même index).
 */
export const TAUNT_FIGURES = [
  "salto-arriere",
  "salto-avant",
  "vrille",
  "super-saut",
  "toupie",
  "dandinement",
  "trampoline",
  "gelee",
] as const;

/** Délai minimal entre deux taunts d'un même joueur (côté serveur). */
export const TAUNT_COOLDOWN_MS = 2500;

export const TAUNT_ACTIONS = {
  /** Client → serveur : `{ kind: number }` (index dans TAUNT_FIGURES). */
  send: "player:taunt",
  /** Serveur → salon : `{ name: string, kind: number }`. */
  received: "player:taunted",
} as const;

export function sanitizeTaunt(kind: unknown): number | null {
  return Number.isInteger(kind) && (kind as number) >= 0 && (kind as number) < TAUNT_FIGURES.length ? (kind as number) : null;
}
