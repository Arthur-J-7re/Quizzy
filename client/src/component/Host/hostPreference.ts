import { useSyncExternalStore } from "react";
import { HOST_IDS, type HostId } from "shared-types";

/**
 * Animateur préféré, réglé dans les paramètres du compte : un animateur
 * précis, ou "random" pour en tirer un à chaque partie. Seul compte celui du
 * chef du salon, puisque c'est son client qui choisit pour tout le monde.
 * Gardé dans le navigateur, comme le mute : c'est un confort d'affichage.
 */
export type HostPreference = HostId | "random";

const KEY = "quizzy:hostPref";
// Sans réglage : Quizzy, l'animateur par défaut.
const DEFAULT_PREFERENCE: HostPreference = HOST_IDS[0];

const listeners = new Set<() => void>();

function isPreference(value: unknown): value is HostPreference {
    return value === "random" || (HOST_IDS as readonly unknown[]).includes(value);
}

export function getHostPreference(): HostPreference {
    try {
        const stored = localStorage.getItem(KEY);
        // Un animateur retiré depuis l'enregistrement retombe sur le défaut.
        if (isPreference(stored)) return stored;
    } catch {
        /* stockage indisponible */
    }
    return DEFAULT_PREFERENCE;
}

export function setHostPreference(value: HostPreference) {
    try {
        localStorage.setItem(KEY, value);
    } catch {
        /* stockage indisponible : le réglage ne survivra pas au rechargement */
    }
    listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    // Un réglage changé dans un autre onglet suit aussi.
    const onStorage = (e: StorageEvent) => {
        if (e.key === KEY) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
    };
}

export function useHostPreference(): HostPreference {
    return useSyncExternalStore(subscribe, getHostPreference, () => DEFAULT_PREFERENCE);
}
