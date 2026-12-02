/**
 * Explication des règles par Hank, l'animateur, avant une partie.
 * Seul le chef du salon peut la déclencher (en cliquant « Commencer ») ; le
 * serveur la relaie à tout le salon, puis le chef lance la partie (à la fin
 * de l'explication ou en la passant) avec le `startGame` habituel.
 */
export const RULES_ACTIONS = {
  /** Client (chef du salon) → serveur, sans charge utile. */
  start: "rules:start",
} as const;

export const RULES_EVENTS = {
  /** Serveur → salon : Hank explique les règles du mode en cours. */
  show: "rules:show",
} as const;
