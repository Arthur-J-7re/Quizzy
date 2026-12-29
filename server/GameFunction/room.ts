import { randomUUID } from "node:crypto";
import Room from "../Class/Room";
import { sanitizeTeamDraft, teamStepError, TEAM_EVENTS } from "../../shared-types/teams";
import { setTeamCount } from "../function/lobbyTeams";
import User from "../Interface/User";
import { createLimiter } from "../utils/rateLimit";
import createId from "../utils/createId";
import logger from "../utils/logger";
import themeManager from "../function/themeManager";
import { canRoomUse, isThemeEffectivelyPublic } from "../function/publicationStatus";
import { sanitizeAvatar, sanitizeTaunt, TAUNT_ACTIONS } from "../../shared-types/avatar";
import { restrictAvatar } from "../../shared-types/achievements";
import achievementManager from "../function/achievementManager";
import { RULES_EVENTS, sanitizeHost } from "../../shared-types/rules";
import { MATCH_EVENTS } from "../../shared-types/duelMatch";
import { masqueMotRoomError } from "../../shared-types/masqueMot";
import { phareOuestRoomError } from "../../shared-types/phareOuest";

const rooms = new Map<string, Room>();

// Chaque salon vit en mémoire (3 min d'inactivité) : on borne pour qu'un
// client ne puisse pas remplir la RAM du serveur à coups de createRoom.
const MAX_ROOMS = 500;
const MAX_ROOMS_PER_SOCKET = 5;
const MIN_ROOM_PASSWORD = 4;

// Le créateur se reconnaît à son compte, ou pour un invité au socket qui a
// créé le salon — jamais au pseudo, que n'importe qui peut taper.
const isRoomCreator = (room : Room, socket : any) : boolean => room.creatorUserId !== undefined
    ? socket.data?.userId === room.creatorUserId
    : socket.id === room.creatorSocketId;

const create = async (data : any, socket : any, io : any) => {
    socket.data.roomsCreated = (socket.data.roomsCreated ?? 0) + 1;
    if (rooms.size >= MAX_ROOMS || socket.data.roomsCreated > MAX_ROOMS_PER_SOCKET){
        socket.emit("roomCreated", ({success : false, message : "Trop de salons créés, réessayez plus tard."}));
        return;
    }
    // Sans émission on ne peut pas construire de Thread : avant, on émettait
    // quand même roomCreated et le client naviguait vers un salon inexistant.
    if (!data || !data.emission){
        socket.emit("roomCreated", ({success : false, message : "Aucune émission sélectionnée."}));
        return;
    }
    // Diffusés à tous les joueurs à chaque infoRoom : bornés.
    const roomName = String(data.name ?? "").trim().slice(0, 60);
    if (!roomName){
        socket.emit("roomCreated", ({success : false, message : "Il faut un nom pour le salon."}));
        return;
    }
    const isPrivate = Boolean(data.isPrivate);
    const password = String(data.password ?? "");
    // Vide, le salon privé était créé mais personne (pas même l'hôte) ne pouvait y entrer.
    if (isPrivate && (password.length < MIN_ROOM_PASSWORD || password.length > 64)){
        socket.emit("roomCreated", ({success : false, message : `Le mot de passe d'un salon privé doit faire au moins ${MIN_ROOM_PASSWORD} caractères.`}));
        return;
    }
    const maxPlayers = Math.min(Math.max(Math.trunc(Number(data.numberOfParticipantMax)) || 10, 1), 100);
    const masqueMotError = masqueMotRoomError(data.emission, maxPlayers) ?? phareOuestRoomError(data.emission);
    if (masqueMotError){
        socket.emit("roomCreated", ({success : false, message : masqueMotError}));
        return;
    }
    // Un salon en équipes refuse dès la création les modes qui ne s'y jouent pas.
    const teamCount = Math.trunc(Number(data.teamCount)) || 0;
    const teamError = teamCount > 0 && Array.isArray(data.emission?.steps)
        ? data.emission.steps.map((s : any) => teamStepError(s ?? {})).find(Boolean)
        : null;
    if (teamError){
        socket.emit("roomCreated", ({success : false, message : teamError}));
        return;
    }
    const roomId = createRoomId();
    const newRoom = new Room(roomId, roomName, String(data.creator ?? "").trim().slice(0, 30), isPrivate,
        isPrivate ? password : "", data.emission, data.withRef, data.withPresentator, maxPlayers, {},
        deleteRoom
    );
    newRoom.creatorUserId = socket.data?.userId;
    newRoom.creatorSocketId = socket.id;
    if (data.friendDuel === true) newRoom.friendDuel = true;
    if (teamCount > 0) newRoom.lobbyTeams = setTeamCount(newRoom.lobbyTeams, teamCount, []);
    rooms.set(roomId, newRoom);
    socket.emit("roomCreated", ({success : true, roomId : String(roomId)}));
}

/** Enregistre un salon construit par le serveur lui-même (duel au hasard). */
export const registerRoom = (build : (id : string, onClose : (id : string) => void) => Room) : Room => {
    const newRoom = build(createRoomId(), deleteRoom);
    rooms.set(String(newRoom.id), newRoom);
    return newRoom;
}

export const removeRoom = (room_id : string) => deleteRoom(room_id);

export const getRoom = (room_id : string) : Room | undefined => rooms.get(room_id);

const createRoomId = () : string => {
    var roomId = createId();
    while (rooms.has(roomId)){
        roomId = createId();
    }
    return roomId;
}

// Hors du salon on ne voit que de quoi afficher l'écran d'accueil : la liste
// des joueurs (et donc les pseudos à usurper) est réservée aux membres.
const getInfo = async (roomId : string, socket : any) => {
    const room = rooms.get(roomId);
    if (!room) return;
    if (!socket.rooms?.has(roomId)){
        // isCreator / isInvited : l'hôte, et l'ami qu'il a invité, n'ont pas à
        // saisir le mot de passe, le client masque le champ.
        const isInvited = socket.data?.userId !== undefined && room.invitedUserIds.has(socket.data.userId);
        socket.emit("infoRoom", { room_id: room.id, name: room.name, isPrivate: room.isPrivate, isCreator: isRoomCreator(room, socket), isInvited });
        return;
    }
    // Seul l'hôte reçoit le mot de passe, pour le donner aux joueurs (jamais dans les diffusions au salon).
    const isHost = room.players[socket.data?.username]?.role === "creator";
    socket.emit("infoRoom", isHost && room.isPrivate ? { ...room.getInfo(), password: room.password } : room.getInfo());
}

// Mot de passe de salon privé (rejoindre ou grand écran) : sans quota, un
// client pouvait l'essayer en boucle. Par IP, comme la connexion HTTP.
// shortcut: en mode ngrok tout arrive via le proxy Vite (même IP) ; quota partagé, acceptable en test.
const passwordFailures = createLimiter({ max: 10, windowMs: 15 * 60_000 });
const TOO_MANY_TRIES = "Trop de mots de passe erronés, réessayez dans quelques minutes.";

const checkRoomPassword = (room : Room, password : string, socket : any) : "ok" | "wrong" | "blocked" => {
    const key = String(socket.handshake?.address ?? socket.id);
    if (!passwordFailures.allowed(key)) return "blocked";
    if (password === room.password) return "ok";
    passwordFailures.hit(key);
    return "wrong";
}

const connect = (data: any, socket: any, io : any) => {
    const room = rooms.get(data?.room_id);
    if (!room){
        socket.emit("connexion", ({success : false, message: "No room with this id."}));
        return;
    }
    // Duel au hasard : seuls les deux joueurs appariés entrent, sans mot de passe.
    if (room.duel){
        if (!room.duel.isSeat(socket.id, socket.data?.userId)){
            socket.emit("connexion", ({success : false, message : "Ce duel est réservé à ses deux joueurs."}));
            return;
        }
        joinRoom(socket, data, io);
        return;
    }
    // L'hôte entre dans son propre salon sans retaper le mot de passe, comme
    // un ami qu'il a invité depuis la bulle d'amis.
    const invited = socket.data?.userId !== undefined && room.invitedUserIds.has(socket.data.userId);
    if (isRoomCreator(room, socket) || invited){
        joinRoom(socket, data, io);
        return;
    }
    const password = String(data.password ?? "");
    if (password.length > 0){
        if (!room.isPrivate){
            socket.emit("connexion",({success : false, message: "This room doesn't need a password."}))
        }
        else {
            const check = checkRoomPassword(room, password, socket);
            if (check === "ok") joinRoom(socket, data, io);
            else socket.emit("connexion", ({success: false, message: check === "blocked" ? TOO_MANY_TRIES : "Mauvais mot de passe."}));
        }
    }
    else {
        if (room.isPrivate){
            socket.emit("connexion", ({success:false, message : "This room need a password."}))
        } else {
            joinRoom(socket,data, io);
        }
    }
}

/**
 * Reprendre la place d'un joueur exige de prouver qu'on est lui : le jeton
 * secret remis à son arrivée, ou le même compte connecté. Le pseudo seul ne
 * suffit plus (il est visible de tous les membres du salon).
 */
const canResume = (player : User, socket : any, resumeToken : unknown) : boolean =>
    (typeof resumeToken === "string" && resumeToken.length > 0 && resumeToken === player.resumeToken)
    || (socket.data?.userId !== undefined && player.userId === socket.data.userId);

const bindSocket = async (socket : any, room : Room, name : string, io : any) => {
    // Le client garde le même socket d'un salon à l'autre (tout /play) : sans
    // ça, il restait abonné à l'ancien et recevait aussi sa partie.
    if (socket.data.room_id && socket.data.room_id !== room.id) await leave(socket, io);
    socket.data.room_id = room.id;
    socket.data.username = name;
    await socket.join(room.id);
}

const resumePlayer = async (socket : any, io : any, room : Room, player : User) => {
    if (player.connected && player.socketId === socket.id) return; // déjà en place
    if (player.connected && player.socketId !== socket.id){
        // Un socket actif tient déjà ce pseudo : pas question de le lui voler.
        socket.emit("connexion", ({success : false, message : "Ce nom est déjà utilisé dans ce salon."}));
        return;
    }
    player.socketId = socket.id;
    player.connected = true;
    await bindSocket(socket, room, player.name, io);
    logger.debug(player.name, "reconnecté à la room ", room.id);
    room.duel?.playerBack(player.name);
    room.getThread().masqueMotPresence(player.name, true);
    io.to(room.id).emit("infoRoom", room.getInfo());
    socket.emit("connexion", ({success : true, resumeToken : player.resumeToken}));
    if (player.role === "creator"){
        socket.emit("ownerOfRoom");
    }
    // Reprise en cours de partie : le serveur renvoie l'état courant.
    room.getThread().sendStateTo(player.name);
}

// Reprise silencieuse au chargement de la page : sans preuve valable, on ne
// dit rien et le client affiche simplement le formulaire pour rejoindre.
const autoConnect = async (data:any, socket: any, io : any) => {
    const room = rooms.get(data?.room_id);
    const player = room?.players[String(data?.username ?? "")];
    if (!room || !player || !canResume(player, socket, data?.resumeToken)) return;
    await resumePlayer(socket, io, room, player);
}

/** Avatar validé, puis ramené aux pièces auxquelles le compte (ou l'invité) a droit. */
const allowedAvatar = async (raw : unknown, userId : number | undefined) => {
    const avatar = sanitizeAvatar(raw);
    return avatar ? restrictAvatar(avatar, await achievementManager.getAccess(userId)) : undefined;
}

const createUser = async (socket: any, data : any, io : any, room : Room, role : string, avatar : Awaited<ReturnType<typeof allowedAvatar>>) => {
    const name = String(data.player ?? "").trim();
    if (!name) return;
    if (name.length > 30){
        socket.emit("connexion", ({success : false, message : "Le pseudo ne peut pas dépasser 30 caractères."}));
        return;
    }

    const existing = room.players[name];
    if (existing){
        if (!canResume(existing, socket, data.resumeToken)){
            socket.emit("connexion", ({success : false, message : "Ce nom est déjà utilisé dans ce salon."}));
            return;
        }
        await resumePlayer(socket, io, room, existing);
        return;
    }

    const newUser : User = {
        name : name,
        role : role,
        socketId : socket.id,
        userId : socket.data?.userId,
        resumeToken : randomUUID(),
        hasAnswered : false,
        answer : "",
        score : 0,
        life : 0,//à changer ici
        connected : true,
        avatar,
    };
    room.addPlayer(newUser);
    room.touch();
    // Laissez-passer d'invitation à usage unique : consommé une fois entré (une
    // reprise passe par resumeToken), pas avant, pour qu'un échec (pseudo pris,
    // salon plein) ne le brûle pas.
    if (newUser.userId !== undefined) room.invitedUserIds.delete(newUser.userId);
    await bindSocket(socket, room, name, io);
    socket.to(room.id).emit("aPlayerHasJoined", ({name : name}))
    // Sans ce rafraîchissement, la liste des joueurs restait figée pour les
    // clients déjà connectés ("aPlayerHasJoined" ne fait qu'une alerte).
    io.to(room.id).emit("infoRoom", room.getInfo())
    socket.emit("connexion", ({success : true, resumeToken : newUser.resumeToken}))
    // Un joueur qui rejoint après le lancement doit recevoir l'état courant.
    room.getThread().sendStateTo(name)
}

const joinRoom = async (socket : any, data : any, io : any) => {
    // Lu avant tout contrôle : un await entre « pseudo libre / salon non plein » et addPlayer
    // laisserait deux connexions simultanées prendre le même pseudo ou dépasser la capacité.
    const avatar = await allowedAvatar(data?.avatar, socket.data?.userId);
    const room = rooms.get(data.room_id);
    if (!room) return;
    const isCreator = isRoomCreator(room, socket);
    const name = String(data.player ?? "").trim();
    const existing = room.players[name];
    if (!isCreator && !existing && name === String(room.creator)){
        // Pseudo annoncé du créateur : réservé tant qu'il n'est pas arrivé.
        socket.emit("connexion", ({success : false, message : "Ce nom est réservé à l'hôte du salon."}));
        return;
    }
    if (isCreator){
        if (!existing) room.creator = name;
        await createUser(socket, data, io, room, "creator", avatar);
        socket.emit("ownerOfRoom");
    } else if (existing || Object.keys(room.getPlayers()).length < room.numberOfParticipantMax){
        await createUser(socket,data,io,room,"player",avatar);
        if (room.duel && room.players[name]?.socketId === socket.id){
            room.duel.bindName(socket.id, socket.data?.userId, name);
            io.to(room.id).emit("infoRoom", room.getInfo());
        }
    } else {
        socket.emit("connexion", ({success : false, message : "Le salon est plein."}))
    }
}

/**
 * Changement d'avatar d'un joueur déjà dans le salon (lobby ou partie) : on
 * n'accepte que le joueur lié à ce socket, et un avatar valide — jamais de
 * donnée libre rediffusée telle quelle aux autres.
 */
const setAvatar = async (data : any, socket : any, io : any) => {
    const room = rooms.get(socket.data?.room_id);
    const player = room?.players[socket.data?.username];
    if (!room || !player || player.socketId !== socket.id) return;
    const avatar = await allowedAvatar(data?.avatar, socket.data?.userId);
    // Le joueur a pu partir pendant la lecture des accès.
    if (!avatar || player.socketId !== socket.id) return;
    player.avatar = avatar;
    io.to(room.id).emit("infoRoom", room.getInfo());
}

/** Joueur lié à ce socket dans son salon (jamais le pseudo du payload). */
const boundPlayer = (socket : any) => {
    const room = rooms.get(socket.data?.room_id);
    const name = socket.data?.username;
    const player = room?.players[name];
    if (!room || !player || player.socketId !== socket.id) return null;
    return { room, name };
}

/** Réglages d'équipes du lobby : chaque changement rediffuse le salon. */
const teamSetup = (data : any, socket : any, io : any) => {
    const bound = boundPlayer(socket);
    if (!bound) return;
    bound.room.touch();
    if (bound.room.setTeamCount(bound.name, Number(data?.count))) io.to(bound.room.id).emit("infoRoom", bound.room.getInfo());
}

const teamJoin = (data : any, socket : any, io : any) => {
    const bound = boundPlayer(socket);
    if (!bound) return;
    bound.room.touch();
    if (bound.room.joinTeam(bound.name, Number(data?.index))) io.to(bound.room.id).emit("infoRoom", bound.room.getInfo());
}

const teamShuffle = (_data : any, socket : any, io : any) => {
    const bound = boundPlayer(socket);
    if (!bound) return;
    bound.room.touch();
    if (bound.room.shuffleTeams(bound.name)) io.to(bound.room.id).emit("infoRoom", bound.room.getInfo());
}

/** Réponse à l'avertissement d'inactivité : le salon reste ouvert. */
const stillHere = (_data : any, socket : any, _io : any) => {
    boundPlayer(socket)?.room.touch();
}

/** Réponse commune : la sélection en cours part aux coéquipiers seulement. */
const teamDraft = (data : any, socket : any, io : any) => {
    const bound = boundPlayer(socket);
    const draft = sanitizeTeamDraft(data);
    if (!bound || !draft) return;
    const targets = bound.room.getThread().teammateSockets(bound.name);
    if (targets.length > 0) io.to(targets).emit(TEAM_EVENTS.draft, { from: bound.name, ...draft });
}

/** Taunt d'un joueur, relayé tel quel au salon (index validé, cadence limitée par RoomFunction). */
const taunt = (data : any, socket : any, io : any) => {
    const room = rooms.get(socket.data?.room_id);
    const name = socket.data?.username;
    const player = room?.players[name];
    const kind = sanitizeTaunt(data?.kind);
    if (!room || !player || kind === null || player.socketId !== socket.id) return;
    io.to(room.id).emit(TAUNT_ACTIONS.received, { name, kind });
}

/**
 * Le chef du salon demande à un animateur d'expliquer les règles avant de lancer :
 * relayé à tout le salon, tant que la partie (ou l'étape) n'a pas démarré.
 */
const showRules = (data : any, socket : any, io : any) => {
    const room = rooms.get(socket.data?.room_id);
    const player = room?.players[socket.data?.username];
    if (!room || !player || player.socketId !== socket.id || player.role !== "creator") return;
    if (room.getThread().started || room.duel) return;
    // Refus avant les règles : sinon tout le salon écoute l'animateur pour rien.
    const alone = room.getThread().aloneError();
    if (alone) {
        socket.emit("emission:error", { message: alone });
        return;
    }
    // Id d'une liste fixe : un id inconnu retombe sur Quizzy, l'animateur par défaut.
    io.to(room.id).emit(RULES_EVENTS.show, { host: sanitizeHost(data?.host) });
}

const start = async (room_id : string, username : string) => {
    const room = rooms.get(room_id);
    // Duel au hasard : c'est le lobby (les deux « Prêt ») qui lance, jamais un joueur.
    if (!room || room.duel) return;
    room.touch();
    await room.getThread().start(username);
}

/**
 * Rejoint le salon en simple spectateur (`/show`, grand écran) : le socket
 * rejoint la room Socket.IO comme n'importe quel joueur (pour recevoir les
 * diffusions), mais aucun `User` n'est créé — jamais aucune action de jeu ne
 * pourra lui être attribuée (cf. `socket.data.username` jamais posé ici).
 */
const showJoin = async (data : any, socket : any) => {
    const room_id = String(data?.room_id ?? "");
    const room = rooms.get(room_id);
    if (!room){
        socket.emit("infoRoom", null);
        return;
    }
    // Salon privé : mot de passe, sauf pour un joueur du salon actuellement
    // connecté (le grand écran ouvert depuis son navigateur ou son compte).
    if (room.isPrivate){
        const password = String(data?.password ?? "");
        const isConnectedPlayer = Object.values(room.players).some((p) => p.connected && canResume(p, socket, data?.resumeToken));
        if (!isConnectedPlayer){
            const check = password ? checkRoomPassword(room, password, socket) : "wrong";
            if (check !== "ok"){
                const message = check === "blocked" ? TOO_MANY_TRIES : password ? "Mauvais mot de passe." : "Ce salon est privé : mot de passe requis.";
                socket.emit("showDenied", { message });
                return;
            }
        }
    }
    await socket.join(room_id);
    socket.emit("infoRoom", room.getInfo());
    room.getThread().sendPublicStateTo(socket.id);
}

const gridPick = (room_id : string, username : string, index : number) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().pick(username, index);
}

/**
 * Passthrough générique de réponse : Thread.answer() la transmet au moteur
 * actif (Grid ou Pick & Ban), qui ignore l'appel si ce n'est pas son tour.
 */
const gameAnswer = (room_id : string, username : string, answer : unknown) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().answer(username, answer);
}

/** Réservé au présentateur : verdict manuel sur la réponse Timer en cours. */
const timerHostJudge = (room_id : string, username : string, verdict : "correct" | "wrong" | "skip") => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().timerHostJudge(username, verdict);
}

/** Quizz "Face à Face" hébergé uniquement : verdict manuel sur la réponse donnée à voix haute. */
const duelHostJudge = (room_id : string, username : string, verdict : "correct" | "wrong") => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().duelHostJudge(username, verdict);
}

/** Quizz "Face à Face" : prendre ou laisser la main sur le thème affiché. */
const duelChoose = (room_id : string, username : string, start : boolean) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().duelChoose(username, start);
}

/** Quizz "Face à Face" hébergé : le joueur qui a la main buzze. */
const duelBuzz = (room_id : string, username : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().duelBuzz(username);
}

/** Mode équipe : n'importe quel membre du duo attendu réclame le tour de manche 1. */
const timerClaimTurn = (room_id : string, username : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().timerClaimTurn(username);
}

/** Quizz "4 à la suite" uniquement : choix d'un thème par le joueur dont c'est le tour. */
const timerPickTheme = (room_id : string, username : string, theme_id : number) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().timerPickTheme(username, theme_id);
}

const pbDraftPick = (room_id : string, username : string, theme_id : number) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().pbDraftPick(username, theme_id);
}

const pbDraftGive = (room_id : string, username : string, theme_id : number) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().pbDraftGive(username, theme_id);
}

const pbDraftBan = (room_id : string, username : string, theme_id : number) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().pbDraftBan(username, theme_id);
}

const pbChoose = (room_id : string, username : string, theme_id : number) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().pbChoose(username, theme_id);
}

/** Réservé à l'arbitre : inverse le verdict d'un joueur sur une réponse libre. */
const refereeOverride = (room_id : string, requester : string, target : string, correct : boolean) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().refereeOverride(requester, target, correct);
}

const refereeValidate = (room_id : string, requester : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().refereeValidate(requester);
}

/** Quizz "9 points gagnants" : buzz d'un joueur (arbitré par NinePointsGame). */
const ninePointsBuzz = (room_id : string, username : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().ninePointsBuzz(username);
}

/** Réservé au présentateur (vérifié côté NinePointsGame.hostJudge) : verdict sur la réponse orale. */
const ninePointsHostJudge = (room_id : string, username : string, verdict : "correct" | "wrong", target : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().ninePointsHostJudge(username, verdict, target);
}

/** Mode "Joker en folie" : joker choisi pendant la phase joker (validé par JokerGame). */
const jokerUse = (room_id : string, username : string, joker : "block" | "steal" | "x2", target? : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().jokerUse(username, joker, target);
}

/** Mode "Joker en folie" : buzz en manche 3 (arbitré par JokerGame). */
const jokerBuzz = (room_id : string, username : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().jokerBuzz(username);
}

/** Réservé au présentateur : lance la question suivante (mode LIST hébergé). */
const listHostAdvance = (room_id : string, username : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().listHostAdvance(username);
}

/** Réservé au présentateur : lance la question suivante (mode Points hébergé). */
const pointsHostAdvance = (room_id : string, username : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().pointsHostAdvance(username);
}

const masqueMotReveal = (room_id : string, username : string, visible : unknown) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().masqueMotReveal(username, visible);
}

const masqueMotSync = (room_id : string, username : string) => {
    rooms.get(room_id)?.getThread().masqueMotSync(username);
}

const masqueMotNext = (room_id : string, username : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().masqueMotNext(username);
}

/** Réservé au présentateur : lance la question suivante (mode BR hébergé). */
const brHostAdvance = (room_id : string, username : string) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().brHostAdvance(username);
}

/** Réservé au présentateur : choisit ce que l'écran `/show` affiche. */
const setShowView = (room_id : string, username : string, view : "live" | "results" | "scoreboard") => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    room.getThread().setShowView(username, view);
}

/**
 * Réservé au créateur du salon : associe un thème à un joueur pour une étape
 * "dynamique" précise de l'émission. Le thème est résolu en base à partir de
 * son id plutôt que de faire confiance au contenu envoyé par le client —
 * sinon un client bricolé pourrait injecter ses propres questions dans la
 * partie.
 */
const assignPlayerTheme = async (room_id : string, requester : string, target : string, stepIndex : number, theme_id : number, socket : any) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();

    const found = await themeManager.getThemeById(theme_id);
    const theme = found && await canRoomUse(found, room.creatorUserId, isThemeEffectivelyPublic) ? found : null;
    if (!theme) {
        socket?.emit("emission:error", { message: "Ce thème n'existe pas." });
        return;
    }

    const ok = room.getThread().assignPlayerTheme(requester, target, stepIndex, theme);
    if (!ok) {
        socket?.emit("emission:error", { message: "Assignation refusée (droits insuffisants ou joueur inconnu)." });
    }
}

/**
 * Réservé au présentateur : valide (avec d'éventuels ajustements bonus/malus)
 * le score de l'épreuve qui vient de se terminer, et fait passer l'émission
 * à la suite.
 */
const confirmBonusMalus = (room_id : string, requester : string, adjustments : Record<string, number>, socket : any) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    const ok = room.getThread().confirmBonusMalus(requester, adjustments);
    if (!ok) {
        socket?.emit("emission:error", { message: "Validation refusée (droits insuffisants ou aucune épreuve en attente)." });
    }
}

/** Réservé au présentateur : choisit les qualifiés parmi les ex æquo à la coupe. */
const resolveTie = (room_id : string, requester : string, qualified : unknown, socket : any) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    const ok = room.getThread().resolveTie(requester, qualified);
    if (!ok) {
        socket?.emit("emission:error", { message: "Départage refusé (droits insuffisants, choix invalide ou aucune égalité en attente)." });
    }
}

/** Réservé au créateur du salon : élimine un joueur des futures épreuves à thème. */
const eliminatePlayer = (room_id : string, requester : string, target : string, socket : any) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    const ok = room.getThread().eliminatePlayer(requester, target);
    if (!ok) {
        socket?.emit("emission:error", { message: "Élimination refusée (droits insuffisants ou joueur inconnu)." });
    }
}

/** Réservé au présentateur : remet à zéro les scores cumulés à la demande. */
const resetScores = (room_id : string, requester : string, socket : any) => {
    const room = rooms.get(room_id);
    if (!room) return;
    room.touch();
    const ok = room.getThread().resetScores(requester);
    if (!ok) {
        socket?.emit("emission:error", { message: "Réinitialisation refusée (droits insuffisants)." });
    }
}

/**
 * Marque le joueur comme déconnecté sans le retirer du salon, pour permettre
 * une reprise ultérieure (score conservé). Sans ce handler, `connected`
 * restait à `true` indéfiniment et rien ne distinguait "ce pseudo est encore
 * activement joué" de "ce pseudo est libre pour une reconnexion".
 */
const disconnect = (socket : any, io : any) => {
    const room_id = socket.data?.room_id;
    const username = socket.data?.username;
    if (!room_id || !username) return;
    const room = rooms.get(room_id);
    if (!room) return;
    const player = room.players[username];
    // Si un autre socket a entre-temps repris ce pseudo (reconnexion), on ne
    // doit pas écraser son état "connected" avec la déconnexion de l'ancien.
    if (player && player.socketId === socket.id){
        player.connected = false;
        room.duel?.playerLeft(username, room.getThread().started);
        room.getThread().masqueMotPresence(username, false);
        // Arbitre parti en pleine correction : elle se termine avec les verdicts affichés.
        room.getThread().refereeValidate(username);
        io.to(room_id).emit("infoRoom", room.getInfo());
    }
}

/**
 * Le joueur quitte la page du salon (ou en rejoint un autre) sans fermer son
 * socket : comme une déconnexion (reprise possible avec son jeton), et le
 * socket cesse de recevoir les diffusions du salon.
 */
const leave = async (socket : any, io : any) => {
    const room_id = socket.data?.room_id;
    if (!room_id) return;
    disconnect(socket, io);
    // Duel au hasard entre deux parties : sans adversaire, plus de revanche possible.
    const duelRoom = rooms.get(room_id);
    if (duelRoom?.duel?.playedOnce && !duelRoom.getThread().started){
        socket.to(room_id).emit(MATCH_EVENTS.expired, { message: "Ton adversaire est parti." });
        deleteRoom(room_id);
    }
    await socket.leave(room_id);
    delete socket.data.room_id;
    delete socket.data.username;
}

/**
 * Invitation depuis la bulle d'amis : seul un membre du salon (avec un
 * compte) peut y inviter. Une invitation du chef sert de laissez-passer pour
 * un salon privé ; celle d'un autre joueur laisse le mot de passe à saisir.
 */
const inviteToRoom = (roomId : string, inviterUserId : number, inviteeUserId : number)
    : { room_id : string, name : string, isPrivate : boolean, pass : boolean } | null => {
    const room = rooms.get(roomId);
    if (!room) return null;
    const isCreator = room.creatorUserId === inviterUserId;
    const isMember = isCreator || Object.values(room.players).some((p) => p.userId === inviterUserId);
    if (!isMember) return null;
    const pass = room.isPrivate && isCreator;
    if (pass) room.invitedUserIds.add(inviteeUserId);
    return { room_id: room.id, name: room.name, isPrivate: room.isPrivate, pass };
}

const deleteRoom = (room_id : string) => {
    const room = rooms.get(room_id);
    room?.getThread().dispose();
    room?.duel?.dispose();
    room?.dispose();
    rooms.delete(room_id);
}

const ping = async (_data : any, socket :any, _io : any) => {
    const { room_id, username } = socket.data ?? {};
    if (!room_id || !username || !rooms.has(room_id)) return;
    socket.to(room_id).emit("ping", ({name : username}));
}

/*const getDccMode = async (room_id : string, username : string) =>{
    const room = rooms[room_id];
    if (room){
        const retour = room.thread.getDccMode(username)
        logger.debug("le mode est",retour);
        return retour
    }
}

const setDccMode = async (room_id :string, username:string, mode: string) => {
    const room = rooms[room_id];
    if (room){
        room.thread.setDccMode(username, mode)
    }
}/**/


export default {create, getInfo, connect,ping,start, inviteToRoom, autoConnect, disconnect, leave, showJoin, setAvatar, taunt, showRules, teamSetup, teamJoin, teamShuffle, teamDraft, stillHere,
    gridPick, gridAnswer: gameAnswer, timerHostJudge, timerClaimTurn, timerPickTheme, duelHostJudge, duelChoose, duelBuzz,
    pbDraftPick, pbDraftGive, pbDraftBan, pbChoose,
    assignPlayerTheme, eliminatePlayer, confirmBonusMalus, resolveTie, resetScores,
    listHostAdvance, ninePointsBuzz, ninePointsHostJudge, jokerUse, jokerBuzz, pointsHostAdvance, brHostAdvance, masqueMotReveal, masqueMotNext, masqueMotSync, refereeOverride, refereeValidate, setShowView,
    /*getDccMode, setDccMode, getGameMode*/};