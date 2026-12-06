import type { Server, Socket } from "socket.io";
import { MatchQueue } from "./matchQueue";
import { createDuelRoom } from "./duelRoom";
import { getRoom } from "./room";
import logger from "../utils/logger";
import { MATCH_ACTIONS, MATCH_EVENTS, sanitizeDuelFormat, type DuelFormat } from "../../shared-types/duelMatch";

const queue = new MatchQueue();

/** Met un socket en file ; s'il trouve un adversaire, crée le salon et y envoie les deux. */
function enqueue(io: Server, socket: Socket, format: DuelFormat, ranked: boolean, front = false): void {
    let pair;
    try {
        pair = queue.enqueue({ socketId: socket.id, userId: socket.data?.userId, format, ranked, since: Date.now() }, { front });
    } catch (error) {
        socket.emit(MATCH_EVENTS.searchError, { message: (error as Error).message });
        return;
    }
    if (!pair) {
        socket.emit(MATCH_EVENTS.searching, { since: Date.now(), format, ranked });
        return;
    }
    const room = createDuelRoom(format, ranked, [
        { socketId: pair[0].socketId, userId: pair[0].userId },
        { socketId: pair[1].socketId, userId: pair[1].userId },
    ], io, requeue(io));
    logger.debug(`[duel] salon ${room.id} créé (${format.kind} ${format.variant}, ${ranked ? "classé" : "libre"})`);
    for (const entry of pair) io.to(entry.socketId).emit(MATCH_EVENTS.matched, { roomId: String(room.id) });
}

const requeue = (io: Server) => (socketId: string, format: DuelFormat, ranked: boolean) => {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) enqueue(io, socket, format, ranked, true);
};

/** Joueur d'un salon de duel au hasard, d'après socket.data (jamais d'après le client). */
function duelPlayer(socket: Socket) {
    const { room_id, username } = socket.data ?? {};
    const room = room_id ? getRoom(room_id) : undefined;
    const player = room?.players[username];
    if (!room?.duel || !player || player.socketId !== socket.id) return null;
    return { lobby: room.duel, name: String(username) };
}

export default function duelSocket(io: Server, socket: Socket) {
    socket.on(MATCH_ACTIONS.search, (data) => {
        const format = sanitizeDuelFormat(data?.format);
        if (!format || typeof data?.ranked !== "boolean") {
            socket.emit(MATCH_EVENTS.searchError, { message: "Duel inconnu." });
            return;
        }
        enqueue(io, socket, format, data.ranked);
    });

    socket.on(MATCH_ACTIONS.cancel, () => {
        queue.removeSocket(socket.id);
    });

    socket.on(MATCH_ACTIONS.ready, () => {
        const p = duelPlayer(socket);
        p?.lobby.setReady(p.name);
    });

    socket.on(MATCH_ACTIONS.rulesDone, () => {
        const p = duelPlayer(socket);
        p?.lobby.rulesDone(p.name);
    });

    // Onglet fermé pendant la recherche : sinon l'adversaire suivant tombe sur un fantôme.
    socket.on("disconnect", () => {
        queue.removeSocket(socket.id);
    });
}
