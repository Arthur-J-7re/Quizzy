import type { Server, Socket } from "socket.io";
import achievementManager from "../function/achievementManager";
import { PresenceRegistry } from "./presenceRegistry";
import { emitToUser, setSocialNamespace, userRoom } from "./emitter";
import friendshipManager from "../function/friendshipManager";
import userManager from "../function/userManager";
import room from "../GameFunction/room";
import { createLimiter } from "../utils/rateLimit";
import { userIdFromToken } from "../utils/jwt";
import logger from "../utils/logger";
import {
    SOCIAL_ACTIONS, SOCIAL_EVENTS, SOCIAL_NAMESPACE, sanitizeOwnStatus,
    type PresenceStatus, type SocialInvite,
} from "../../shared-types/social";

export const presence = new PresenceRegistry();

export { emitToUser };

const broadcastStatus = async (userId: number, status: PresenceStatus) => {
    try {
        const friendIds = await friendshipManager.listFriendIds(userId);
        for (const id of friendIds) emitToUser(id, SOCIAL_EVENTS.status, { user_id: userId, status });
    } catch (error) {
        logger.error("erreur lors de la diffusion d'un statut de présence", error);
    }
};

// Un onglet qui bascule visible/caché en boucle ne doit pas inonder ses amis.
const statusLimiter = createLimiter({ max: 30, windowMs: 60_000 });
// Une invitation par ami et par salon toutes les 10 s, 20 par minute au total.
const inviteSameLimiter = createLimiter({ max: 1, windowMs: 10_000 });
const inviteLimiter = createLimiter({ max: 20, windowMs: 60_000 });

type Ack = (res: { ok: boolean; message?: string }) => void;

const onInvite = async (socket: Socket, userId: number, data: unknown, ack: Ack) => {
    const reply = typeof ack === "function" ? ack : () => {};
    const to = Number((data as { to?: unknown })?.to);
    const roomId = String((data as { room_id?: unknown })?.room_id ?? "");
    if (!Number.isFinite(to) || !roomId) return reply({ ok: false, message: "Invitation invalide." });
    const key = `${userId}:${to}:${roomId}`;
    if (!inviteSameLimiter.allowed(key) || !inviteLimiter.allowed(String(userId))) {
        return reply({ ok: false, message: "Doucement : invitation déjà envoyée." });
    }
    // Compté dès la tentative, avant les await : deux envois simultanés passaient tous les deux.
    inviteSameLimiter.hit(key);
    inviteLimiter.hit(String(userId));
    if (!(await friendshipManager.areFriends(userId, to))) {
        return reply({ ok: false, message: "Vous n'êtes pas amis." });
    }
    if (presence.statusOf(to) === "offline") {
        return reply({ ok: false, message: "Ton ami n'est plus en ligne." });
    }
    const summary = room.inviteToRoom(roomId, userId, to);
    if (!summary) return reply({ ok: false, message: "Ce salon n'existe plus, ou tu n'en fais pas partie." });
    const [username, avatar] = await Promise.all([userManager.getUsernameById(userId), userManager.getAvatar(userId)]);
    const invite: SocialInvite = {
        from: { user_id: userId, username, avatar },
        room: { room_id: summary.room_id, name: summary.name, isPrivate: summary.isPrivate },
        pass: summary.pass,
    };
    emitToUser(to, SOCIAL_EVENTS.invited, invite);
    reply({ ok: true });
};

/**
 * Namespace `/social` de la bulle d'amis : présence (en ligne, absent, hors
 * ligne), messages reçus en direct et invitations rapides dans un salon.
 * Réservé aux comptes : l'identité vient du JWT du handshake, jamais d'un
 * message du client.
 */
export function initSocial(io: Server): void {
    const nsp = io.of(SOCIAL_NAMESPACE);
    setSocialNamespace(nsp);
    nsp.use((socket, next) => {
        const userId = userIdFromToken(socket.handshake.auth?.token);
        if (userId === undefined) return next(new Error("Connexion requise."));
        socket.data.userId = userId;
        next();
    });

    nsp.on("connection", (socket) => {
        const userId: number = socket.data.userId;
        void socket.join(userRoom(userId));
        // Sans bloquer la connexion : débloque « un an sur Quizzy » pour qui n'ouvre jamais la page des succès.
        void achievementManager.checkSeniority(userId).catch(() => {});
        const initial = sanitizeOwnStatus(socket.handshake.auth?.status);
        const changed = presence.set(userId, socket.id, initial);
        if (changed) void broadcastStatus(userId, changed);

        socket.on(SOCIAL_ACTIONS.setStatus, (data: unknown) => {
            if (!statusLimiter.allowed(socket.id)) return;
            statusLimiter.hit(socket.id);
            const next = presence.set(userId, socket.id, sanitizeOwnStatus((data as { status?: unknown })?.status));
            if (next) void broadcastStatus(userId, next);
        });

        socket.on(SOCIAL_ACTIONS.invite, (data: unknown, ack: Ack) => {
            onInvite(socket, userId, data, ack).catch((error) => {
                logger.error("erreur lors d'une invitation", error);
                if (typeof ack === "function") ack({ ok: false, message: "Invitation impossible." });
            });
        });

        socket.on("disconnect", () => {
            const next = presence.remove(userId, socket.id);
            if (next) void broadcastStatus(userId, next);
        });
    });
}
