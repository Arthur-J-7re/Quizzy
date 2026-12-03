import { useSyncExternalStore } from "react";
import type { Socket } from "socket.io-client";
import {
    SOCIAL_ACTIONS, SOCIAL_EVENTS, SOCIAL_NAMESPACE,
    type AvatarConfig, type PresenceStatus, type SocialFriend, type SocialInvite, type SocialMessage,
} from "shared-types";
import makeRequest, { getToken } from "../../tools/requestScheme";
import { confirmDialog, toast } from "../../fx/toast";

/**
 * État de la bulle d'amis, partagé entre `SocialSync` (connexion, présence,
 * événements) et `FriendsBubble` (affichage), comme le store des toasts :
 * un module, des abonnés, pas de contexte React à faire traverser les routes.
 */

export interface PendingRequest {
    friendship_id: number;
    requester: number;
    username?: string;
    avatar: AvatarConfig | null;
}

export interface SocialState {
    connected: boolean;
    loaded: boolean;
    friends: SocialFriend[];
    pending: PendingRequest[];
    /** Non-lus par ami. */
    unread: Record<number, number>;
    /** Dernier message échangé, par ami (aperçu dans la liste). */
    preview: Record<number, string>;
    /** Conversations déjà chargées, par ami. */
    threads: Record<number, SocialMessage[]>;
    open: boolean;
    /** Ami dont la conversation est ouverte dans la bulle. */
    activePeer: number | null;
}

const INITIAL: SocialState = {
    connected: false, loaded: false, friends: [], pending: [], unread: {}, preview: {}, threads: {}, open: false, activePeer: null,
};

let state: SocialState = INITIAL;
const listeners = new Set<() => void>();

function set(patch: Partial<SocialState> | ((s: SocialState) => Partial<SocialState>)) {
    state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
    listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => { listeners.delete(l); };
};

export function useSocial(): SocialState {
    return useSyncExternalStore(subscribe, () => state);
}

// ---------- Connexion ----------

let socket: Socket | null = null;
let myId: number | null = null;
/** Conversation affichée par la page Messages : ses messages reçus sont lus, sans toast. */
let readingPeer: number | null = null;

export function setReadingPeer(peer: number | null) {
    readingPeer = peer;
}

const isReading = (peer: number) =>
    document.visibilityState === "visible" && (readingPeer === peer || (state.open && state.activePeer === peer));
let navigateTo: (path: string) => void = (path) => { window.location.assign(path); };

/** Branché par SocialSync pour naviguer sans recharger la page (invitation acceptée). */
export function setSocialNavigator(fn: (path: string) => void) {
    navigateTo = fn;
}

const server_url = import.meta.env.VITE_SERVER_URL;

/** Ouvre le socket /social du compte connecté (socket.io-client chargé à la demande). */
export async function connectSocial(userId: number) {
    if (socket && myId === userId) return;
    disconnectSocial();
    myId = userId;
    const { io } = await import("socket.io-client");
    if (myId !== userId) return; // déconnecté pendant le chargement
    // Même règle que socketContext : hors localhost, on passe par le proxy de la page.
    const isLocalHost = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    const url = (isLocalHost && server_url ? server_url : "") + SOCIAL_NAMESPACE;
    const s = io(url, {
        // Relu à chaque reconnexion : token et statut courants.
        auth: (cb: (data: object) => void) => cb({ token: getToken(), status: currentStatus }),
    });
    socket = s;

    s.on("connect", () => {
        set({ connected: true });
        void refreshFriends();
    });
    s.on("disconnect", () => set({ connected: false }));
    s.on(SOCIAL_EVENTS.status, (data: { user_id: number; status: PresenceStatus }) => {
        set((st) => ({ friends: st.friends.map((f) => (f.user_id === data.user_id ? { ...f, status: data.status } : f)) }));
    });
    s.on(SOCIAL_EVENTS.friendsChanged, () => void refreshFriends());
    s.on(SOCIAL_EVENTS.message, onMessage);
    s.on(SOCIAL_EVENTS.invited, onInvite);
}

export function disconnectSocial() {
    socket?.disconnect();
    socket = null;
    myId = null;
    state = INITIAL;
    listeners.forEach((l) => l());
}

let currentStatus: "online" | "away" = "online";

export function setOwnStatus(status: "online" | "away") {
    if (status === currentStatus) return;
    currentStatus = status;
    socket?.emit(SOCIAL_ACTIONS.setStatus, { status });
}

// ---------- Données ----------

export async function refreshFriends() {
    try {
        const [friends, pending, conversations] = await Promise.all([
            makeRequest("/friend"),
            makeRequest("/friend/pending"),
            makeRequest("/message/conversations"),
        ]);
        const unread: Record<number, number> = {};
        const preview: Record<number, string> = {};
        for (const c of conversations ?? []) {
            if (c.unreadCount) unread[c.peer_id] = c.unreadCount;
            preview[c.peer_id] = c.lastMessage;
        }
        // Une conversation ouverte (bulle ou page Messages) reste lue.
        if (state.open && state.activePeer !== null) delete unread[state.activePeer];
        if (readingPeer !== null) delete unread[readingPeer];
        set({ friends: friends ?? [], pending: pending ?? [], unread, preview, loaded: true });
    } catch (e) {
        console.error("Erreur lors du chargement des amis", e);
    }
}

export const friendName = (id: number) => state.friends.find((f) => f.user_id === id)?.username ?? "Un ami";

const appendToThread = (peer: number, m: SocialMessage) =>
    set((st) => {
        const thread = st.threads[peer];
        if (!thread || thread.some((x) => x.message_id === m.message_id)) return { preview: { ...st.preview, [peer]: m.content } };
        return { threads: { ...st.threads, [peer]: [...thread, m] }, preview: { ...st.preview, [peer]: m.content } };
    });

function onMessage(m: SocialMessage) {
    const mine = m.sender === myId;
    const peer = mine ? m.recipient : m.sender;
    appendToThread(peer, m);
    if (mine) return;
    if (isReading(peer)) {
        void makeRequest(`/message/conversations/${peer}/read`, "PUT").catch(() => {});
        return;
    }
    set((st) => ({ unread: { ...st.unread, [peer]: (st.unread[peer] ?? 0) + 1 } }));
    toast.info(m.content.length > 120 ? m.content.slice(0, 117) + "…" : m.content, {
        title: friendName(peer),
        action: { label: "Répondre", onClick: () => openChat(peer) },
    });
}

function onInvite(inv: SocialInvite) {
    const who = inv.from.username ?? "Un ami";
    const needsPassword = inv.room.isPrivate && !inv.pass;
    toast.info(
        `${who} t'invite dans « ${inv.room.name} »${needsPassword ? " (mot de passe demandé)" : ""}.`,
        {
            title: "Invitation à jouer",
            duration: 15000,
            action: { label: "Rejoindre", onClick: () => void joinInvite(inv.room.room_id) },
        },
    );
}

async function joinInvite(roomId: string) {
    const path = `/play/room/${roomId}`;
    if (location.pathname === path) return;
    if (location.pathname.startsWith("/play/room/")) {
        const ok = await confirmDialog({ title: "Quitter le salon ?", message: "Tu vas rejoindre le salon de ton ami.", confirmLabel: "Rejoindre" });
        if (!ok) return;
    }
    navigateTo(path);
}

// ---------- Actions de la bulle ----------

export function setPanelOpen(open: boolean) {
    set({ open });
}

export async function openChat(peer: number) {
    set({ open: true, activePeer: peer });
    await loadThread(peer);
}

/** Charge une conversation (ce qui la marque lue côté serveur) et fait retomber ses non-lus. */
export async function loadThread(peer: number) {
    set((st) => {
        const unread = { ...st.unread };
        delete unread[peer];
        return { unread };
    });
    try {
        // Charger la conversation la marque aussi comme lue côté serveur.
        const messages: SocialMessage[] = await makeRequest(`/message/conversations/${peer}`);
        set((st) => ({ threads: { ...st.threads, [peer]: messages ?? [] } }));
    } catch (e) {
        console.error("Erreur lors du chargement de la conversation", e);
    }
}

export function closeChat() {
    set({ activePeer: null });
}

export async function sendMessage(peer: number, content: string): Promise<boolean> {
    const text = content.trim();
    if (!text) return false;
    try {
        const res = await makeRequest("/message/send", "POST", { recipient: peer, content: text });
        // L'écho du socket arrive aussi : appendToThread ignore le doublon.
        if (res?.message) appendToThread(peer, res.message);
        return true;
    } catch (e) {
        toast.error(e instanceof Error ? e.message : "Message non envoyé.");
        return false;
    }
}

export function inviteToRoom(friendId: number, roomId: string): Promise<{ ok: boolean; message?: string }> {
    return new Promise((resolve) => {
        if (!socket?.connected) {
            resolve({ ok: false, message: "Connexion aux amis indisponible." });
            return;
        }
        socket.timeout(5000).emit(SOCIAL_ACTIONS.invite, { to: friendId, room_id: roomId }, (err: unknown, res: { ok: boolean; message?: string }) => {
            resolve(err ? { ok: false, message: "Pas de réponse du serveur." } : res);
        });
    });
}

export async function respondToRequest(friendship_id: number, accept: boolean) {
    try {
        await makeRequest(`/friend/${friendship_id}/${accept ? "accept" : "decline"}`, "PUT");
        if (accept) toast.success("Nouvel ami ajouté !");
        await refreshFriends();
    } catch (e) {
        toast.error(e instanceof Error ? e.message : "Action impossible.");
    }
}

export async function sendFriendRequest(user_id: number): Promise<boolean> {
    try {
        await makeRequest("/friend/request", "POST", { recipient_id: user_id });
        toast.success("Demande d'ami envoyée.");
        return true;
    } catch (e) {
        toast.error(e instanceof Error ? e.message : "Demande impossible.");
        return false;
    }
}

// ---------- Invitations en attente d'un salon ----------

/**
 * « Inviter à jouer » hors d'un salon : on mémorise les amis à inviter, on
 * part créer le salon, et la bulle du salon envoie les invitations dès que
 * l'hôte y est entré.
 */
const PENDING_KEY = "quizzy:pendingInvites";

export function queueInvite(friendId: number) {
    const list = takePendingInvites();
    if (!list.includes(friendId)) list.push(friendId);
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(list));
}

export function hasPendingInvites(): boolean {
    return sessionStorage.getItem(PENDING_KEY) !== null;
}

function takePendingInvites(): number[] {
    try {
        const list = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "[]");
        return Array.isArray(list) ? list.filter((n) => Number.isFinite(n)) : [];
    } catch {
        return [];
    }
}

export async function flushPendingInvites(roomId: string) {
    const list = takePendingInvites();
    sessionStorage.removeItem(PENDING_KEY);
    for (const id of list) {
        const res = await inviteToRoom(id, roomId);
        if (res.ok) toast.success(`Invitation envoyée à ${friendName(id)}.`);
        else toast.warning(`${friendName(id)} : ${res.message ?? "invitation impossible"}`);
    }
}
