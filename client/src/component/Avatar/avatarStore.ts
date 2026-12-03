import { useSyncExternalStore } from "react";
import { sanitizeAvatar, type AvatarConfig } from "shared-types";

/**
 * Avatar du joueur sur CE navigateur (invité ou connecté) : mémorisé en
 * localStorage, réutilisé à chaque salon rejoint. Pour un compte connecté,
 * avatarAccount.ts le garde aligné avec l'avatar enregistré sur le serveur. `null` tant qu'il n'en a
 * pas choisi un (on affiche alors l'avatar par défaut dérivé du pseudo).
 */
const KEY = "quizzy:avatar";
const listeners = new Set<() => void>();

function read(): AvatarConfig | null {
    try {
        return sanitizeAvatar(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    } catch {
        return null;
    }
}

let current = read();

export function getMyAvatar() {
    return current;
}

export function setMyAvatar(avatar: AvatarConfig) {
    current = avatar;
    try {
        localStorage.setItem(KEY, JSON.stringify(avatar));
    } catch {
        /* navigation privée : gardé en mémoire seulement */
    }
    listeners.forEach((l) => l());
}

export function subscribeMyAvatar(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function useMyAvatar() {
    return useSyncExternalStore(subscribeMyAvatar, getMyAvatar, getMyAvatar);
}
