import type { Namespace } from "socket.io";

/**
 * Émetteur du namespace /social, à part de socialSocket.ts : notificationManager
 * l'importe, et passer par socialSocket bouclait (socialSocket → friendshipManager
 * → notificationManager → socialSocket), ce qui cassait le chargement en test.
 */
let nsp: Namespace | undefined;

export const userRoom = (userId: number) => `user:${userId}`;

export function setSocialNamespace(namespace: Namespace): void {
    nsp = namespace;
}

/** Envoie un événement à tous les onglets d'un compte (sans effet avant `initSocial`, ex. en test). */
export function emitToUser(userId: number, event: string, payload?: unknown): void {
    nsp?.to(userRoom(userId)).emit(event, payload);
}
