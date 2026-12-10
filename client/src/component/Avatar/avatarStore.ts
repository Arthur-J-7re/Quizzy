import { useSyncExternalStore } from "react";
import { sanitizeAvatar, type AvatarConfig } from "shared-types";

/**
 * Avatar du joueur sur CE navigateur (invité ou connecté) : mémorisé en
 * localStorage, réutilisé à chaque salon rejoint. Pour un compte connecté,
 * avatarAccount.ts le garde aligné avec l'avatar enregistré sur le serveur. `null` tant qu'il n'en a
 * pas choisi un (on affiche alors l'avatar par défaut dérivé du pseudo).
 */
const GUEST_KEY = "quizzy:avatar";
const listeners = new Set<() => void>();

/** Un emplacement par compte : sans ça, changer de compte gardait l'avatar du précédent. */
const keyFor = (userId: number | null) => (userId === null ? GUEST_KEY : `${GUEST_KEY}:${userId}`);

function storedUserId(): number | null {
    try {
        const id = JSON.parse(localStorage.getItem("user") ?? "null")?.id;
        return typeof id === "number" ? id : null;
    } catch {
        return null;
    }
}

function read(key: string): AvatarConfig | null {
    try {
        return sanitizeAvatar(JSON.parse(localStorage.getItem(key) ?? "null"));
    } catch {
        return null;
    }
}

let owner = storedUserId();
let current = read(keyFor(owner));

/** Appelé à chaque connexion/déconnexion (avatarAccount) : on passe à l'emplacement du compte. */
export function switchAvatarOwner(userId: number | null) {
    if (userId === owner) return;
    owner = userId;
    current = read(keyFor(owner));
    listeners.forEach((l) => l());
}

/** Avatar choisi en invité sur ce navigateur : repris par un compte qui n'en a encore aucun. */
export function getGuestAvatar() {
    return read(GUEST_KEY);
}

export function getMyAvatar() {
    return current;
}

export function setMyAvatar(avatar: AvatarConfig) {
    current = avatar;
    try {
        localStorage.setItem(keyFor(owner), JSON.stringify(avatar));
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
