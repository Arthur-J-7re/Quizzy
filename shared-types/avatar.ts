/**
 * Avatar de joueur : une petite créature dessinée en SVG côté client
 * (cf. client/src/component/Avatar). On ne stocke que des index dans des
 * listes fixes — jamais de SVG ni de couleur libre venant du client : le
 * serveur valide avec `sanitizeAvatar` avant de rediffuser au salon.
 */
import { FREE_PIECES } from "./achievements";

export interface AvatarConfig {
  color: number;
  shape: number;
  eyes: number;
  mouth: number;
  accessory: number;
  /** Motif sur le corps (taches, rayures…), 0 = aucun. Ajouté après coup : cf. LATER_KEYS. */
  pattern: number;
}

/**
 * Nombre de variantes par trait (doit rester aligné avec le rendu client).
 * Un nouveau trait s'ajoute À LA FIN : l'ordre des clés sert à defaultAvatar.
 */
export const AVATAR_OPTION_COUNTS: Record<keyof AvatarConfig, number> = {
  color: 10,
  shape: 7,
  eyes: 20,
  mouth: 14,
  accessory: 31,
  pattern: 9,
};

/**
 * Traits ajoutés après le lancement : absents des avatars déjà enregistrés
 * (comptes, localStorage), ils valent 0. Sans ça, sanitizeAvatar rejetait
 * ces avatars et les joueurs perdaient le leur.
 */
const LATER_KEYS: ReadonlySet<keyof AvatarConfig> = new Set(["pattern"]);

/**
 * Nombre de variantes à la création des avatars par défaut. Figé : avec les
 * compteurs actuels, le même pseudo aurait changé de tête à chaque variante
 * ajoutée. Les nouvelles variantes ne servent donc qu'aux avatars choisis.
 */
const DEFAULT_AVATAR_COUNTS: Partial<Record<keyof AvatarConfig, number>> = {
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
    const value = raw[key] == null && LATER_KEYS.has(key) ? 0 : raw[key];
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
    const count = DEFAULT_AVATAR_COUNTS[key];
    // Trait sans compteur figé (motif) : rien par défaut, pour garder les têtes connues.
    if (!count) {
      out[key] = 0;
      continue;
    }
    out[key] = h % count;
    // Accessoire à débloquer : 0, sans toucher au hachage (les autres traits gardent leur valeur).
    if (key === "accessory" && !FREE_PIECES.accessory.includes(out[key])) out[key] = 0;
    // shape : DEFAULT_AVATAR_COUNTS (4) reste sous les formes libres, jamais la forme 5 de la mission cachée.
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
