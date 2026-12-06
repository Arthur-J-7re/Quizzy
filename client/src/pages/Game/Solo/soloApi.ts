import makeRequest, { getToken } from "../../../tools/requestScheme";

const GUEST_KEY = "quizzy:soloGuest";

// crypto.randomUUID n'existe qu'en contexte sécurisé : un invité venu par l'IP du réseau local (http) n'y a pas droit.
const uuid = () => globalThis.crypto?.randomUUID?.()
    ?? "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = Math.floor(Math.random() * 16);
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });

/** Identifiant d'un invité pour le serveur solo (ses parties ne sont jamais enregistrées). */
function guestId(): string {
    let id = sessionStorage.getItem(GUEST_KEY);
    if (!id) {
        id = uuid();
        sessionStorage.setItem(GUEST_KEY, id);
    }
    return id;
}

/** Appel à /solo/… : GET sans corps, POST sinon ; un invité s'identifie par l'en-tête X-Solo-Guest. */
export function soloRequest<T>(path: string, body?: object): Promise<T> {
    const headers: Record<string, string> = getToken() ? {} : { "X-Solo-Guest": guestId() };
    return makeRequest(`/solo${path}`, body === undefined ? "GET" : "POST", body ?? {}, headers);
}
