/**
 * Explication des règles par un animateur, avant une partie.
 * Seul le chef du salon peut la déclencher (en cliquant « Commencer ») ; le
 * serveur la relaie à tout le salon, puis le chef lance la partie (à la fin
 * de l'explication ou en la passant) avec le `startGame` habituel.
 */
export const RULES_ACTIONS = {
  /** Client (chef du salon) → serveur : `{ host }` (cf. HOST_IDS). */
  start: "rules:start",
} as const;

export const RULES_EVENTS = {
  /** Serveur → salon : `{ host }`, l'animateur explique les règles du mode en cours. */
  show: "rules:show",
} as const;

/**
 * Animateurs disponibles (dessins et voix dans client/src/component/Host).
 * Le client du chef en tire un au hasard ; le serveur ne relaie qu'un id de
 * cette liste, pour que tout le salon voie le même. Le premier, Quizzy (la
 * mascotte du logo), est l'animateur par défaut : un id inconnu donne lui.
 */
export const HOST_IDS = ["quizzy", "hank", "carcasse", "pina", "blorp", "poire", "elephant"] as const;
export type HostId = (typeof HOST_IDS)[number];

/**
 * Réglages d'un animateur modifiés par un super admin (page Admin ›
 * Animateurs). Remplacent ceux de repliques.txt pour tout le site ; un
 * animateur sans réglage enregistré garde ceux du fichier.
 * `{surnom}` dans une réplique est remplacé par un des `nicknames`.
 */
export interface HostSettings {
  host_id: HostId;
  /** false : voix (et marmonnement) coupés pour tout le monde. */
  voice: boolean;
  intro: string[];
  outro: string[];
  nicknames: string[];
}

export const NICKNAME_TOKEN = "{surnom}";

export const HOST_SETTINGS_LIMITS = { lines: 20, lineLength: 200, nicknames: 10, nicknameLength: 30 } as const;

export function sanitizeHost(input: unknown): HostId {
  return (HOST_IDS as readonly unknown[]).includes(input) ? (input as HostId) : HOST_IDS[0];
}
