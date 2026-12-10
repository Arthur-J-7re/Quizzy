import { describe, it, expect, vi } from "vitest";

const fakeIo: any = vi.hoisted(() => ({ to: () => ({ emit: () => {} }) }));
// Évite de charger le vrai server/index.ts (Mongo, listen) via Thread.
vi.mock("../index", () => ({ io: fakeIo }));
vi.mock("../function/themeManager", () => ({ default: {} }));
const recordRankedDuel = vi.hoisted(() => vi.fn(async () => ({ Ana: { before: 1000, after: 1020 }, Bob: { before: 1000, after: 980 } })));
vi.mock("../function/duelRatingManager", () => ({
    getRatings: async (ids: number[]) => new Map(ids.map((id) => [id, { elo: id === 1 ? 1100 : 950, games: 3 }])),
    recordRankedDuel,
}));

// Les accès aux pièces vont chercher Mongo : ici, personne n'a que les pièces libres.
vi.mock("../function/achievementManager", () => ({ default: { getAccess: async () => null, incrementMany: async () => {} } }));

import room, { getRoom } from "./room";
import * as duelRoomModule from "./duelRoom";
import { DEFAULT_MASQUE_MOT_SETTINGS, masqueMotEmission } from "../../shared-types/masqueMot";
import { DEFAULT_PHARE_OUEST_SETTINGS, phareOuestEmission } from "../../shared-types/phareOuest";

let nextId = 0;
function fakeSocket(userId?: number) {
    const received: { event: string; payload: any }[] = [];
    const rooms = new Set<string>();
    return {
        id: `s${++nextId}`,
        data: { userId } as Record<string, any>,
        rooms,
        received,
        emit: (event: string, payload?: any) => received.push({ event, payload }),
        join: async (id: string) => { rooms.add(id); },
        leave: async (id: string) => { rooms.delete(id); },
        to: () => ({ emit: () => {} }),
        last(event: string) {
            return [...received].reverse().find((r) => r.event === event)?.payload;
        },
    };
}

async function createRoom(host: ReturnType<typeof fakeSocket>, creator = "hote") {
    await room.create({ name: "Salon", creator, isPrivate: false, password: "", numberOfParticipantMax: 8, emission: { steps: [] } }, host, fakeIo);
    return host.last("roomCreated").roomId as string;
}

const join = async (socket: ReturnType<typeof fakeSocket>, room_id: string, player: string, resumeToken?: string) => {
    room.connect({ room_id, player, password: "", resumeToken }, socket, fakeIo);
    await new Promise((r) => setTimeout(r, 0));
    return socket.last("connexion");
};

describe("salon : identité des joueurs", () => {
    it("réserve le pseudo du créateur et ne donne le rôle qu'au socket créateur", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);

        const intrus = fakeSocket();
        expect((await join(intrus, room_id, "hote")).success).toBe(false);
        expect(intrus.received.some((r) => r.event === "ownerOfRoom")).toBe(false);

        expect((await join(host, room_id, "hote")).success).toBe(true);
        expect(host.received.some((r) => r.event === "ownerOfRoom")).toBe(true);
    });

    it("le créateur connecté est reconnu par son compte, quel que soit le socket", async () => {
        const host = fakeSocket(42);
        const room_id = await createRoom(host);
        const autreOnglet = fakeSocket(42);
        await join(autreOnglet, room_id, "hote");
        expect(autreOnglet.received.some((r) => r.event === "ownerOfRoom")).toBe(true);
    });

    it("un joueur déconnecté ne peut être repris qu'avec son jeton", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        const alice = fakeSocket();
        const { resumeToken } = await join(alice, room_id, "alice");
        expect(resumeToken).toBeTruthy();
        alice.data.room_id = room_id;
        alice.data.username = "alice";
        room.disconnect(alice, fakeIo);

        const voleur = fakeSocket();
        expect((await join(voleur, room_id, "alice")).success).toBe(false);
        await room.autoConnect({ room_id, username: "alice" }, voleur, fakeIo);
        await room.autoConnect({ room_id, username: "alice", resumeToken: "faux" }, voleur, fakeIo);
        expect(voleur.data.username).toBeUndefined();

        const retour = fakeSocket();
        await room.autoConnect({ room_id, username: "alice", resumeToken }, retour, fakeIo);
        expect(retour.data.username).toBe("alice");
        expect(retour.last("connexion").success).toBe(true);
    });

    it("hors du salon, infoRoom ne révèle pas la liste des joueurs", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        await join(host, room_id, "hote");

        const curieux = fakeSocket();
        await room.getInfo(room_id, curieux);
        expect(curieux.last("infoRoom")).toEqual({ room_id, name: "Salon", isPrivate: false, isCreator: false, isInvited: false });

        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").player.hote).toBeDefined();
    });

    it("le Masque-mot n'existe que dans son salon de 2 places", async () => {
        const host = fakeSocket();
        await room.create({ name: "M", creator: "hote", numberOfParticipantMax: 5, emission: masqueMotEmission(DEFAULT_MASQUE_MOT_SETTINGS) }, host, fakeIo);
        expect(host.last("roomCreated")).toEqual({ success: false, message: "Le Masque-mot se joue dans son propre salon, à deux." });
        await room.create({ name: "M", creator: "hote", numberOfParticipantMax: 2, emission: masqueMotEmission(DEFAULT_MASQUE_MOT_SETTINGS) }, host, fakeIo);
        expect(host.last("roomCreated").success).toBe(true);
    });

    it("Phare Ouest n'existe que dans son propre salon", async () => {
        const host = fakeSocket();
        const single = phareOuestEmission(DEFAULT_PHARE_OUEST_SETTINGS, { wanted: [], blocked: [] });
        await room.create({ name: "P", creator: "hote", numberOfParticipantMax: 6, emission: { ...single, steps: [...single.steps, { mode: "BR" }] } }, host, fakeIo);
        expect(host.last("roomCreated")).toEqual({ success: false, message: "Phare Ouest se joue dans son propre salon." });
        await room.create({ name: "P", creator: "hote", numberOfParticipantMax: 6, emission: single }, host, fakeIo);
        expect(host.last("roomCreated").success).toBe(true);
    });

    it("borne le nombre de salons créés par un même socket", async () => {
        const spam = fakeSocket();
        for (let i = 0; i < 5; i++) await createRoom(spam);
        await room.create({ name: "x", creator: "x", emission: { steps: [] } }, spam, fakeIo);
        expect(spam.last("roomCreated").success).toBe(false);
    });

    it("borne les textes et le nombre de joueurs venus du client", async () => {
        const host = fakeSocket();
        await room.create({ name: "x".repeat(500), creator: "hote", numberOfParticipantMax: 1e9, emission: { steps: [] } }, host, fakeIo);
        const room_id = host.last("roomCreated").roomId;
        await join(host, room_id, "hote");
        await room.getInfo(room_id, host);
        const info = host.last("infoRoom");
        expect(info.name).toHaveLength(60);
        expect(info.numberOfParticipantMax).toBe(100);

        const bavard = fakeSocket();
        expect((await join(bavard, room_id, "p".repeat(31))).success).toBe(false);
    });

    it("/show d'un salon privé : mot de passe, sauf pour un joueur connecté", async () => {
        const host = fakeSocket();
        await room.create({ name: "Privé", creator: "hote", isPrivate: true, password: "secret", emission: { steps: [] } }, host, fakeIo);
        const room_id = host.last("roomCreated").roomId;
        room.connect({ room_id, player: "hote", password: "secret" }, host, fakeIo);
        await new Promise((r) => setTimeout(r, 0));
        const { resumeToken } = host.last("connexion");

        const inconnu = fakeSocket();
        await room.showJoin({ room_id }, inconnu);
        await room.showJoin({ room_id, password: "faux" }, inconnu);
        expect(inconnu.received.filter((r) => r.event === "showDenied")).toHaveLength(2);
        expect(inconnu.rooms.has(room_id)).toBe(false);

        const ecranAvecMdp = fakeSocket();
        await room.showJoin({ room_id, password: "secret" }, ecranAvecMdp);
        expect(ecranAvecMdp.rooms.has(room_id)).toBe(true);

        const ecranDuJoueur = fakeSocket();
        await room.showJoin({ room_id, resumeToken }, ecranDuJoueur);
        expect(ecranDuJoueur.rooms.has(room_id)).toBe(true);

        // Joueur parti : son jeton ne suffit plus, il faut le mot de passe.
        host.data.room_id = room_id;
        host.data.username = "hote";
        room.disconnect(host, fakeIo);
        const ecranApresDepart = fakeSocket();
        await room.showJoin({ room_id, resumeToken }, ecranApresDepart);
        expect(ecranApresDepart.rooms.has(room_id)).toBe(false);
    });

    it("bloque la recherche du mot de passe d'un salon privé par essais répétés", async () => {
        const host = fakeSocket();
        await room.create({ name: "Privé", creator: "hote", isPrivate: true, password: "1234", emission: { steps: [] } }, host, fakeIo);
        const room_id = host.last("roomCreated").roomId;
        const attaquant = Object.assign(fakeSocket(), { handshake: { address: "10.0.0.66" } });
        for (let i = 0; i < 10; i++) await room.showJoin({ room_id, password: `faux${i}` }, attaquant);
        await room.showJoin({ room_id, password: "1234" }, attaquant);
        expect(attaquant.rooms.has(room_id)).toBe(false);
        expect(attaquant.last("showDenied").message).toContain("Trop de mots de passe");
    });

    it("salon privé : mot de passe obligatoire, l'hôte entre sans le retaper et lui seul le voit", async () => {
        const vide = fakeSocket();
        await room.create({ name: "Privé", creator: "hote", isPrivate: true, password: "", emission: { steps: [] } }, vide, fakeIo);
        expect(vide.last("roomCreated").success).toBe(false);

        const host = fakeSocket();
        await room.create({ name: "Privé", creator: "hote", isPrivate: true, password: "K7mPqz", emission: { steps: [] } }, host, fakeIo);
        const room_id = host.last("roomCreated").roomId;
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").isCreator).toBe(true);
        expect((await join(host, room_id, "hote")).success).toBe(true);
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").password).toBe("K7mPqz");

        const alice = fakeSocket();
        room.connect({ room_id, player: "alice", password: "K7mPqz" }, alice, fakeIo);
        await new Promise((r) => setTimeout(r, 0));
        await room.getInfo(room_id, alice);
        expect(alice.last("infoRoom").player.alice).toBeDefined();
        expect(alice.last("infoRoom").password).toBeUndefined();
    });
});

describe("salon : avatars", () => {
    const avatar = { color: 3, shape: 1, eyes: 2, mouth: 4, accessory: 5, pattern: 2 };

    it("garde l'avatar valide envoyé à l'arrivée, ignore un avatar invalide", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        room.connect({ room_id, player: "hote", password: "", avatar }, host, fakeIo);
        await new Promise((r) => setTimeout(r, 0));
        const alice = fakeSocket();
        room.connect({ room_id, player: "alice", password: "", avatar: { ...avatar, color: 99 } }, alice, fakeIo);
        await new Promise((r) => setTimeout(r, 0));

        await room.getInfo(room_id, host);
        const players = host.last("infoRoom").player;
        expect(players.hote.avatar).toEqual(avatar);
        expect(players.alice.avatar).toBeNull();
    });

    it("un avatar enregistré avant les motifs reste valide, sans motif", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        // Tel qu'enregistré avant l'ajout des motifs : sans clé `pattern`.
        const ancien: Record<string, number> = { ...avatar };
        delete ancien.pattern;
        room.connect({ room_id, player: "hote", password: "", avatar: ancien }, host, fakeIo);
        await new Promise((r) => setTimeout(r, 0));

        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").player.hote.avatar).toEqual({ ...ancien, pattern: 0 });
    });

    it("seul le joueur lié au socket peut changer son avatar, et seulement pour un avatar valide", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        await join(host, room_id, "hote");

        await room.setAvatar({ avatar: { ...avatar, eyes: -1 } }, host, fakeIo);
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").player.hote.avatar).toBeNull();

        await room.setAvatar({ avatar }, host, fakeIo);
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").player.hote.avatar).toEqual(avatar);

        const intrus = fakeSocket();
        intrus.data.room_id = room_id;
        intrus.data.username = "hote";
        await room.setAvatar({ avatar: { ...avatar, color: 0 } }, intrus, fakeIo);
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").player.hote.avatar).toEqual(avatar);
    });
});

describe("salon : pièces d'avatar", () => {
    it("un invité ne garde pas la couronne, ni à l'entrée ni par player:setAvatar", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        const couronne = { color: 0, shape: 0, eyes: 0, mouth: 0, accessory: 2, pattern: 0 };
        room.connect({ room_id, player: "hote", password: "", avatar: couronne }, host, fakeIo);
        await new Promise((r) => setTimeout(r, 0));
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").player.hote.avatar.accessory).toBe(0);

        await room.setAvatar({ avatar: { ...couronne, color: 3 } }, host, fakeIo);
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").player.hote.avatar).toEqual({ ...couronne, color: 3, accessory: 0 });
    });
});

describe("salon : connexions simultanées", () => {
    it("deux connexions sous le même pseudo : une seule réussit", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        const a = fakeSocket(), b = fakeSocket();
        await Promise.all([a, b].map((s) => (room.connect({ room_id, player: "meme", password: "" }, s, fakeIo), null)));
        await new Promise((r) => setTimeout(r, 10));
        const results = [a, b].map((s) => s.last("connexion")?.success);
        expect(results.filter(Boolean)).toHaveLength(1);
    });
});

describe("salon : équipes", () => {
    it("crée un salon en équipes ; les arrivants sont répartis, seul le chef règle, chacun rejoint", async () => {
        const host = fakeSocket();
        await room.create({ name: "Salon", creator: "hote", isPrivate: false, password: "", numberOfParticipantMax: 8, emission: { steps: [] }, teamCount: 2 }, host, fakeIo);
        const room_id = host.last("roomCreated").roomId as string;
        await join(host, room_id, "hote");
        const ana = fakeSocket();
        await join(ana, room_id, "ana");
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").lobbyTeams).toEqual({ count: 2, assignments: { hote: 0, ana: 1 } });

        room.teamSetup({ count: 4 }, ana, fakeIo);
        room.teamShuffle({}, ana, fakeIo);
        room.teamJoin({ index: 0 }, ana, fakeIo);
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").lobbyTeams).toEqual({ count: 2, assignments: { hote: 0, ana: 0 } });

        // Un socket qui n'est pas celui du joueur ne peut pas agir à sa place.
        const intrus = fakeSocket();
        intrus.data.room_id = room_id;
        intrus.data.username = "hote";
        room.teamSetup({ count: 0 }, intrus, fakeIo);
        room.teamSetup({ count: 3 }, host, fakeIo);
        await room.getInfo(room_id, host);
        expect(host.last("infoRoom").lobbyTeams.count).toBe(3);
    });

    it("relaie la sélection d'un joueur à ses seuls coéquipiers, pendant la partie", async () => {
        const host = fakeSocket();
        await room.create({ name: "Salon", creator: "hote", isPrivate: false, password: "", numberOfParticipantMax: 8, emission: { steps: [] }, teamCount: 2 }, host, fakeIo);
        const room_id = host.last("roomCreated").roomId as string;
        await join(host, room_id, "hote");
        const [ana, bob, cleo] = [fakeSocket(), fakeSocket(), fakeSocket()];
        await join(ana, room_id, "ana");
        await join(bob, room_id, "bob"); // hote, bob → rouge ; ana, cleo → bleu
        await join(cleo, room_id, "cleo");
        const sent: { to: unknown; event: string; payload: any }[] = [];
        const io: any = { to: (to: unknown) => ({ emit: (event: string, payload: any) => sent.push({ to, event, payload }) }) };

        room.teamDraft({ title: "Q1", value: 2 }, ana, io);
        expect(sent).toHaveLength(0); // pas encore de partie

        const r = getRoom(room_id)!;
        r.formTeams(r.lobbyTeamsFor(["hote", "ana", "bob", "cleo"]));
        (r.getThread() as any).started = true;
        room.teamDraft({ title: "Q1", value: { evil: true } }, ana, io);
        room.teamDraft({ title: "Q1", value: 2 }, ana, io);
        expect(sent).toEqual([{ to: [cleo.id], event: "team:draft", payload: { from: "ana", title: "Q1", value: 2 } }]);
    });

    it("refuse un salon en équipes pour Phare Ouest", async () => {
        const host = fakeSocket();
        await room.create({ name: "Salon", creator: "hote", isPrivate: false, password: "", numberOfParticipantMax: 8, emission: phareOuestEmission(DEFAULT_PHARE_OUEST_SETTINGS, { wanted: [], blocked: [] }), teamCount: 2 }, host, fakeIo);
        expect(host.last("roomCreated").success).toBe(false);
    });
});

describe("salon : taunts", () => {
    it("relaie au salon un taunt valide du joueur lié au socket, ignore le reste", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        await join(host, room_id, "hote");

        const sent: { event: string; payload: any }[] = [];
        const io = { to: () => ({ emit: (event: string, payload: any) => sent.push({ event, payload }) }) };

        room.taunt({ kind: 1 }, host, io);
        room.taunt({ kind: 999 }, host, io);
        room.taunt({ kind: "Message libre" }, host, io);
        const intrus = fakeSocket();
        intrus.data.room_id = room_id;
        intrus.data.username = "hote";
        room.taunt({ kind: 0 }, intrus, io);

        expect(sent).toEqual([{ event: "player:taunted", payload: { name: "hote", kind: 1 } }]);
    });
});

describe("salon : règles expliquées par un animateur", () => {
    it("seul le chef du salon déclenche l'explication, relayée à tout le salon", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        await join(host, room_id, "hote");
        const alice = fakeSocket();
        await join(alice, room_id, "alice");

        const sent: { event: string; payload: any }[] = [];
        const io = { to: () => ({ emit: (event: string, payload: any) => sent.push({ event, payload }) }) };

        room.showRules({ host: "pina" }, alice, io);
        expect(sent).toHaveLength(0);
        room.showRules({ host: "pina" }, host, io);
        expect(sent).toEqual([{ event: "rules:show", payload: { host: "pina" } }]);
    });

    it("un animateur inconnu retombe sur Quizzy, l'animateur par défaut", async () => {
        const host = fakeSocket();
        const room_id = await createRoom(host);
        await join(host, room_id, "hote");

        const sent: { event: string; payload: any }[] = [];
        const io = { to: () => ({ emit: (event: string, payload: any) => sent.push({ event, payload }) }) };

        room.showRules({ host: "<script>" }, host, io);
        room.showRules(undefined, host, io);
        expect(sent.map((s) => s.payload)).toEqual([{ host: "quizzy" }, { host: "quizzy" }]);
    });
});


describe("salon : invitations de la bulle d'amis", () => {
    it("seul un membre invite ; l'invitation du chef ouvre le salon privé sans mot de passe", async () => {
        const host = fakeSocket(1);
        await room.create({ name: "Privé", creator: "hote", isPrivate: true, password: "secret", emission: { steps: [] } }, host, fakeIo);
        const room_id = host.last("roomCreated").roomId as string;
        await join(host, room_id, "hote");

        // Inconnu du salon : pas d'invitation possible, salon inexistant non plus.
        expect(room.inviteToRoom(room_id, 99, 2)).toBeNull();
        expect(room.inviteToRoom("NOPE", 1, 2)).toBeNull();

        // Sans invitation, le mot de passe reste exigé.
        const sansInvitation = fakeSocket(3);
        expect((await join(sansInvitation, room_id, "carole")).success).toBe(false);

        expect(room.inviteToRoom(room_id, 1, 2)).toEqual({ room_id, name: "Privé", isPrivate: true, pass: true });
        const ami = fakeSocket(2);
        // L'écran d'entrée de l'invité masque le champ mot de passe.
        await room.getInfo(room_id, ami);
        expect(ami.last("infoRoom").isInvited).toBe(true);
        expect((await join(ami, room_id, "bob")).success).toBe(true);

        // Laissez-passer à usage unique : revenir sous un autre pseudo redemande le mot de passe.
        const amiRevient = fakeSocket(2);
        await room.getInfo(room_id, amiRevient);
        expect(amiRevient.last("infoRoom").isInvited).toBe(false);
        expect((await join(amiRevient, room_id, "bob2")).success).toBe(false);

        // Un joueur (pas le chef) invite, mais ne donne pas de laissez-passer.
        expect(room.inviteToRoom(room_id, 2, 3)).toEqual({ room_id, name: "Privé", isPrivate: true, pass: false });
        expect((await join(fakeSocket(3), room_id, "carole")).success).toBe(false);
    });
});


describe("salon : changer de salon avec le même socket", () => {
    it("quitte l'ancien salon en entrant dans un nouveau, ou sur leaveRoom", async () => {
        const host = fakeSocket();
        const A = await createRoom(host, "moi");
        await join(host, A, "moi");
        const B = await createRoom(host, "moi");
        await join(host, B, "moi");
        // Sinon le socket reçoit encore les diffusions (et la partie) du salon A.
        expect(host.rooms.has(A)).toBe(false);
        expect(host.rooms.has(B)).toBe(true);

        await room.leave(host, fakeIo);
        expect(host.rooms.has(B)).toBe(false);
        expect(host.data.room_id).toBeUndefined();
    });
});

describe("salon de duel au hasard", () => {
    const { createDuelRoom } = duelRoomModule;

    it("refuse un socket hors des deux sièges", async () => {
        const s1 = fakeSocket(), s2 = fakeSocket(), intrus = fakeSocket();
        const duel = createDuelRoom({ kind: "POINTS", variant: 20 }, false, [{ socketId: s1.id }, { socketId: s2.id }], fakeIo, () => {});
        expect((await join(intrus, String(duel.id), "Zoe"))).toEqual({ success: false, message: "Ce duel est réservé à ses deux joueurs." });
        expect((await join(s1, String(duel.id), "Ana")).success).toBe(true);
        expect((await join(s2, String(duel.id), "Bob")).success).toBe(true);
    });

    it("startGame et rules:start sont ignorés : pas de chef", async () => {
        const s1 = fakeSocket(), s2 = fakeSocket();
        const duel = createDuelRoom({ kind: "POINTS", variant: 20 }, false, [{ socketId: s1.id }, { socketId: s2.id }], fakeIo, () => {});
        await join(s1, String(duel.id), "Ana");
        await join(s2, String(duel.id), "Bob");
        const sent: any[] = [];
        room.showRules({ host: "pina" }, s1, { to: () => ({ emit: (...a: any[]) => sent.push(a) }) });
        await room.start(String(duel.id), "Ana");
        expect(sent).toHaveLength(0);
        expect(duel.getThread().started).toBe(false);
    });

    it("expose l'état du lobby dans infoRoom", async () => {
        const s1 = fakeSocket(), s2 = fakeSocket();
        const duel = createDuelRoom({ kind: "BR", variant: 3 }, false, [{ socketId: s1.id }, { socketId: s2.id }], fakeIo, () => {});
        await join(s1, String(duel.id), "Ana");
        expect(duel.getInfo().duel).toMatchObject({ format: { kind: "BR", variant: 3 }, ranked: false, ready: [] });
        expect(duel.getInfo().duel?.readyEndsAt).toBeGreaterThan(Date.now());
    });

    it("duel classé : Elo de chacun dans le lobby, puis enregistré et diffusé en fin de partie", async () => {
        const sent: { target: string; event: string; payload: any }[] = [];
        const io: any = { to: (target: string) => ({ emit: (event: string, payload: any) => sent.push({ target, event, payload }) }) };
        const s1 = fakeSocket(1), s2 = fakeSocket(2);
        const duel = createDuelRoom({ kind: "POINTS", variant: 20 }, true, [{ socketId: s1.id, userId: 1 }, { socketId: s2.id, userId: 2 }], io, () => {});
        await join(s1, String(duel.id), "Ana");
        await join(s2, String(duel.id), "Bob");
        await new Promise((r) => setTimeout(r, 0));
        expect(duel.getInfo().duel?.elo).toEqual({ Ana: 1100, Bob: 950 });

        (duel.getThread() as any).stepRunner.onEmissionFinished([{ name: "Ana", score: 12 }, { name: "Bob", score: 8 }]);
        await new Promise((r) => setTimeout(r, 0));
        expect(recordRankedDuel).toHaveBeenCalledWith({ kind: "POINTS", variant: 20, forfeit: false, winnerUserId: 1,
            players: [{ userId: 1, name: "Ana", score: 12 }, { userId: 2, name: "Bob", score: 8 }] });
        expect(sent.find((e) => e.event === "match:result")?.payload).toEqual({ winner: "Ana", forfeit: false,
            elo: { Ana: { before: 1000, after: 1020 }, Bob: { before: 1000, after: 980 } } });
        expect(duel.getInfo().duel?.elo).toEqual({ Ana: 1020, Bob: 980 });
    });

    it("duel libre : résultat sans Elo, rien d'enregistré", async () => {
        recordRankedDuel.mockClear();
        const sent: { event: string; payload: any }[] = [];
        const io: any = { to: () => ({ emit: (event: string, payload: any) => sent.push({ event, payload }) }) };
        const s1 = fakeSocket(1), s2 = fakeSocket();
        const duel = createDuelRoom({ kind: "BR", variant: 3 }, false, [{ socketId: s1.id, userId: 1 }, { socketId: s2.id }], io, () => {});
        await join(s1, String(duel.id), "Ana");
        await join(s2, String(duel.id), "Bob");
        (duel.getThread() as any).stepRunner.onEmissionFinished([{ name: "Bob", score: 1 }, { name: "Ana", score: 0 }]);
        await new Promise((r) => setTimeout(r, 0));
        expect(recordRankedDuel).not.toHaveBeenCalled();
        expect(sent.find((e) => e.event === "match:result")?.payload).toEqual({ winner: "Bob", forfeit: false, elo: {} });
    });
});
