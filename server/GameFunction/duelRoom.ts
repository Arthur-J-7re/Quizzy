import Room from "../Class/Room";
import { DuelLobby, type DuelSeat } from "./duelLobby";
import { registerRoom, removeRoom } from "./room";
import { DUEL_KIND_LABEL, MATCH_EVENTS, duelEmission, type DuelFormat } from "../../shared-types/duelMatch";
import { HOST_IDS, RULES_EVENTS } from "../../shared-types/rules";

/** Remet un joueur prêt en tête de la file (son adversaire n'a pas confirmé à temps). */
export type Requeue = (socketId: string, format: DuelFormat, ranked: boolean) => void;

/**
 * Salon d'un duel au hasard, créé par le serveur pour les deux joueurs
 * appariés : 2 places, pas de chef, émission d'une étape (cf. duelEmission).
 * Le lobby « Prêt » (DuelLobby) décide du lancement et du forfait.
 */
export function createDuelRoom(format: DuelFormat, ranked: boolean, seats: [DuelSeat, DuelSeat], io: any, requeue: Requeue): Room {
    const room = registerRoom((id, onClose) => new Room(
        id, `Duel · ${DUEL_KIND_LABEL[format.kind]} ${format.variant}`, "", false, "",
        duelEmission(format), false, false, 2, {}, onClose,
    ));
    const roomId = String(room.id);

    room.duel = new DuelLobby(format, ranked, seats, {
        startRules: () => io.to(roomId).emit(RULES_EVENTS.show, { host: HOST_IDS[Math.floor(Math.random() * HOST_IDS.length)] }),
        startGame: () => { void room.getThread().start("", true); },
        expire: (readySockets, idleSockets) => {
            for (const socketId of idleSockets) {
                io.to(socketId).emit(MATCH_EVENTS.expired, { message: "Tu n'as pas confirmé à temps." });
            }
            removeRoom(roomId);
            for (const socketId of readySockets) {
                io.to(socketId).emit(MATCH_EVENTS.searching, { since: Date.now(), format, ranked, message: "Ton adversaire n'était pas prêt à temps : on te cherche quelqu'un d'autre." });
                requeue(socketId, format, ranked);
            }
        },
        forfeit: (name) => room.getThread().forfeit(name),
        changed: () => io.to(roomId).emit("infoRoom", room.getInfo()),
    });

    room.getThread().onEmissionFinished(() => {
        room.duel?.gameOver();
        room.duel?.openReady();
    });

    room.duel.openReady();
    return room;
}
