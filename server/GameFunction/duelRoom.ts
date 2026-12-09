import Room from "../Class/Room";
import { DuelLobby, type DuelSeat } from "./duelLobby";
import { getRoom, registerRoom, removeRoom } from "./room";
import { DUEL_KIND_LABEL, MATCH_EVENTS, duelEmission, type DuelFormat } from "../../shared-types/duelMatch";
import { HOST_IDS, RULES_EVENTS } from "../../shared-types/rules";
import { getRatings, recordRankedDuel } from "../function/duelRatingManager";
import { duelOutcome } from "../function/duelOutcome";
import achievementManager from "../function/achievementManager";
import { duelAchievementEntries } from "../function/achievementGame";
import logger from "../utils/logger";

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
    let forfeitLoser: string | null = null;

    room.duel = new DuelLobby(format, ranked, seats, {
        startRules: () => io.to(roomId).emit(RULES_EVENTS.show, { host: HOST_IDS[Math.floor(Math.random() * HOST_IDS.length)] }),
        startGame: () => { void room.getThread().start("", true); },
        expire: (readySockets, idleSockets) => {
            // L'autre a fermé son onglet (revanche) : ce n'est pas à toi qu'on reproche d'avoir traîné.
            const opponentGone = Object.values(room.players).some((p) => !p.connected);
            for (const socketId of idleSockets) {
                io.to(socketId).emit(MATCH_EVENTS.expired, { message: opponentGone ? "Ton adversaire est parti." : "Tu n'as pas confirmé à temps." });
            }
            removeRoom(roomId);
            for (const socketId of readySockets) {
                io.to(socketId).emit(MATCH_EVENTS.searching, { since: Date.now(), format, ranked, message: "Ton adversaire n'était pas prêt à temps : on te cherche quelqu'un d'autre." });
                requeue(socketId, format, ranked);
            }
        },
        forfeit: (name) => {
            forfeitLoser = name;
            room.getThread().forfeit(name);
        },
        changed: () => io.to(roomId).emit("infoRoom", room.getInfo()),
    });

    const userIds = seats.map((seat) => seat.userId).filter((id): id is number => id !== undefined);
    if (ranked && userIds.length === 2) {
        getRatings(userIds, format.kind)
            .then((ratings) => {
                room.duel?.setUserElo(new Map([...ratings].map(([id, r]) => [id, r.elo])));
                io.to(roomId).emit("infoRoom", room.getInfo());
            })
            .catch((error) => logger.error(`[duel ${roomId}] lecture de l'Elo impossible`, error));
    }

    room.getThread().onEmissionFinished((stepRanking) => {
        const lobby = room.duel;
        if (!lobby) return;
        const { winner } = duelOutcome(stepRanking, forfeitLoser);
        const forfeit = forfeitLoser !== null;
        const forfeiter = forfeitLoser;
        forfeitLoser = null;
        lobby.gameOver();
        void finishDuel(stepRanking, winner, forfeit).then((elo) => {
            io.to(roomId).emit(MATCH_EVENTS.result, { winner, forfeit, elo });
            // Revanche : le « Prêt » se rouvre dans le même salon.
            // Salon déjà fermé (adversaire parti) : rien à rouvrir.
            if (getRoom(roomId)) lobby.openReady();
        });
        // Une fois le résultat et l'Elo lancés, et sous garde : les succès ne bloquent jamais le match.
        // Seul le duel classé compte (Thread écarte les salons de duel).
        if (ranked) {
            try {
                const entries = duelAchievementEntries({
                    players: stepRanking.slice(0, 2).map((entry) => ({ name: entry.name, userId: room.players[entry.name]?.userId })),
                    winner,
                    forfeitLoser: forfeiter,
                    correctByPlayer: room.getThread().correctAnswersSnapshot(),
                });
                void achievementManager.incrementMany(entries).catch((error) => logger.error(`[duel ${roomId}] succès non comptés`, error));
            } catch (error) {
                logger.error(`[duel ${roomId}] succès non comptés`, error);
            }
        }
    });

    /** Duel classé : Elo appliqué et historique écrit ; en cas d'échec base, le résultat part quand même, sans Elo. */
    async function finishDuel(stepRanking: { name: string; score: number }[], winner: string | null, forfeit: boolean) {
        if (!ranked) return {};
        const players = stepRanking.slice(0, 2).map((entry) => ({ userId: room.players[entry.name]?.userId, name: entry.name, score: entry.score }));
        if (players.length < 2 || players.some((p) => p.userId === undefined)) return {};
        try {
            const elo = await recordRankedDuel({
                kind: format.kind,
                variant: format.variant,
                players: players as [{ userId: number; name: string; score: number }, { userId: number; name: string; score: number }],
                winnerUserId: winner === null ? null : room.players[winner]?.userId ?? null,
                forfeit,
            });
            const byUser = new Map(players.map((p) => [p.userId as number, elo[p.name].after]));
            room.duel?.setUserElo(byUser);
            return elo;
        } catch (error) {
            logger.error(`[duel ${roomId}] enregistrement de l'Elo impossible`, error);
            return {};
        }
    }

    room.duel.openReady();
    return room;
}
