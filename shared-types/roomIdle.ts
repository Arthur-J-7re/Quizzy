// Salon inactif : avertissement à tout le salon, puis fermeture si personne ne réagit.
export const ROOM_IDLE = {
    warnAfterMs: 180_000,
    closeAfterWarningMs: 60_000,
} as const;

export const ROOM_IDLE_EVENTS = {
    warning: "room:idleWarning",
    cleared: "room:idleCleared",
    closed: "room:closed",
} as const;

export const ROOM_IDLE_ACTIONS = {
    stillHere: "room:stillHere",
} as const;
