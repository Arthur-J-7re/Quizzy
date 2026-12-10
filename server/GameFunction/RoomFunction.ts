import room from "./room";
import { Socket } from "socket.io";
import logger from "../utils/logger";
import { AVATAR_ACTIONS, TAUNT_ACTIONS, TAUNT_COOLDOWN_MS } from "../../shared-types/avatar";
import { RULES_ACTIONS } from "../../shared-types/rules";
import { TEAM_ACTIONS } from "../../shared-types/teams";
import { ROOM_IDLE_ACTIONS } from "../../shared-types/roomIdle";

export const current: { [name: string |number]: string } = {};


export default function roomSocket (io : any, socket : Socket) {
    socket.on("createRoom",async (data) => {
        logger.debug("création de room");
        await room.create(data, socket, io);
    })

    socket.on("infoRoom", (roomId : string) => {
        logger.debug("demande des infos de la room ", roomId);
        room.getInfo(roomId, socket);
    })

    socket.on("tryConnect", (data)=>{
        room.connect(data, socket, io)
    })

    socket.on("autoConnect",async (data)=>{
        logger.debug(data)
        await room.autoConnect(data, socket, io)
    })

    // Écran /show (grand écran public, sans compte ni pseudo) : rejoint la
    // room en simple spectateur, jamais en tant que joueur.
    socket.on("showJoin", async (data) => {
        if (!data?.room_id) return;
        await room.showJoin(data, socket);
    })

    // Chaque changement rediffuse infoRoom à tout le salon : on espace les
    // appels d'un même socket (clics en rafale dans l'éditeur d'avatar).
    let lastAvatarAt = 0;
    socket.on(AVATAR_ACTIONS.set, (data) => {
        const now = Date.now();
        if (now - lastAvatarAt < 250) return;
        lastAvatarAt = now;
        void room.setAvatar(data, socket, io);
    })

    // Taunt : diffusé à tout le salon (sons + animations chez chacun), donc
    // cadence limitée par socket pour qu'un joueur ne puisse pas spammer.
    let lastTauntAt = 0;
    socket.on(TAUNT_ACTIONS.send, (data) => {
        const now = Date.now();
        if (now - lastTauntAt < TAUNT_COOLDOWN_MS) return;
        lastTauntAt = now;
        room.taunt(data, socket, io);
    })

    // Explication des règles par l'animateur : diffusée au salon, donc cadencée.
    let lastRulesAt = 0;
    socket.on(RULES_ACTIONS.start, (data) => {
        const now = Date.now();
        if (now - lastRulesAt < 1000) return;
        lastRulesAt = now;
        room.showRules(data, socket, io);
    })

    // Équipes du lobby : chaque changement rediffuse le salon, donc cadencé.
    let lastTeamAt = 0;
    const teamAction = (handler : (data : any, socket : any, io : any) => void) => (data : any) => {
        const now = Date.now();
        if (now - lastTeamAt < 150) return;
        lastTeamAt = now;
        handler(data, socket, io);
    };
    socket.on(TEAM_ACTIONS.setup, teamAction(room.teamSetup));
    socket.on(TEAM_ACTIONS.join, teamAction(room.teamJoin));
    socket.on(TEAM_ACTIONS.shuffle, teamAction(room.teamShuffle));
    // Sélection en cours (clic ou frappe) relayée aux coéquipiers : cadence propre.
    let lastDraftAt = 0;
    socket.on(TEAM_ACTIONS.draft, (data) => {
        const now = Date.now();
        if (now - lastDraftAt < 100) return;
        lastDraftAt = now;
        room.teamDraft(data, socket, io);
    });

    socket.on(ROOM_IDLE_ACTIONS.stillHere, (data) => room.stillHere(data, socket, io));

    socket.on("ping", (data)=>{
        room.ping(data, socket, io);
    })

    // Page du salon quittée (le socket, partagé par tout /play, reste ouvert).
    socket.on("leaveRoom", async () => {
        await room.leave(socket, io);
    })

    socket.on("disconnect", () => {
        room.disconnect(socket, io);
    })
}