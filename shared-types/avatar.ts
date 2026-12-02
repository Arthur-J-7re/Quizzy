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
