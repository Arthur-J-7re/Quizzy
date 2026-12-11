import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type User from "../../Interface/User";

interface Emission {
    target: string;
    event: string;
    payload: any;
}

let emissions: Emission[] = [];
const fakeIo: any = {
    to: (target: string) => ({
        emit: (event: string, payload: any) => emissions.push({ target, event, payload }),
    }),
};

// Hissé par vitest avant les imports : évite de charger le vrai server/index.ts
// (connexion Mongo réelle, server.listen() réel).
vi.mock("../../index", () => ({ io: fakeIo }));

const QUESTION_IDS = [1, 2, 3];
const questions: Record<number, any> = Object.fromEntries(
    QUESTION_IDS.map((id) => [
        id,
        {
            question_id: id,
            mode: "QCM",
            title: `Question ${id}`,
            choices: { ans1: "a", ans2: "b", ans3: "c", ans4: "d" },
            answer: 2,
        },
    ])
);
// Question libre dédiée aux tests d'arbitrage : overrideAnswer ne s'applique
// qu'aux réponses libres (FREE, ou DCC joué en Cash), jamais au QCM.
questions[99] = { question_id: 99, mode: "FREE", title: "Question libre", answers: ["paris"] };

vi.mock("../../function/questionManager", () => ({
    default: {
        getQuestionsByIds: async (ids: number[]) => ids.map((i) => questions[i]).filter(Boolean),
    },
}));

vi.mock("../../function/quizzManager", () => {
    // Quizz du compte 1 (créateur des salons de test), sauf 403 : privé d'un autre compte.
    const getListQuizz = async (id: number) => {
        if (id === 403) return { quizz_id: id, creator: 2, private: true, questions: [1] };
        const quizz = await rawListQuizz(id);
        return quizz && { creator: 1, ...quizz };
    };
    const rawListQuizz = async (id: number): Promise<any> => {
        if (id === 404) return null;
        if (id === 2) return { quizz_id: id, questions: [99], answerDurationMs: 20000 };
        if (id === 9) return { quizz_id: id, mode: "NINE_POINTS", questions: [99] };
        if (id === 15) return { quizz_id: id, mode: "JOKER", questions: [1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 99, 99, 99, 99, 99], choiceCount: 10 };
        if (id === 14) return { quizz_id: id, mode: "JOKER", questions: [1, 2, 3, 1, 2, 3, 1, 2, 3, 99, 99, 99, 99, 99], choiceCount: 9 };
        return { quizz_id: id, questions: [1], answerDurationMs: 20000 };
    };
    return {
        default: {
            getListQuizz,
            // Thread.startList/startDuel passent désormais par ce dispatcher
            // (LIST classique, ou un des discriminators réservés à un
            // blueprint) — cf. quizzManager.getListFamilyQuizz.
            getListFamilyQuizz: getListQuizz,
            getGridQuizz: async () => null,
            getPickAndBanQuizz: async () => null,
            getCinqEtagesQuizz: async (id: number) => id === 50 ? { quizz_id: 50, creator: 1, mode: "CINQETAGES", themes: [{ title: "Cinéma", questions: [1, 2, 3, 99, 1] }] } : null,
            getConqueteQuizz: async (id: number) => id === 60 ? { quizz_id: 60, creator: 1, mode: "CONQUETE", size: 5, cells: Array.from({ length: 25 }, () => ({ question: 1, hint: "indice" })) }
                : id === 61 ? { quizz_id: 61, creator: 1, mode: "CONQUETE", size: 5, cells: [{ question: 1, hint: "indice" }] } : null,
            getTimerQuizz: async () => null,
            // 70 : ancien « 4 à la suite » enregistré avant la règle des 12 questions par thème.
            getTimerOrFourInARowQuizz: async (id: number) => id === 70 ? {
                quizz_id: 70, creator: 1, mode: "FOUR_IN_A_ROW", mysteryThemeId: 1,
                themes: [1, 2, 3, 4].map((n) => ({ theme_id: n, title: `Thème ${n}`, questions: n === 3 ? [1, 2] : Array(12).fill(1) })),
            } : null,
            jokerQuizzPlayabilityError: async (quizz: any) =>
                quizz.questions.length < 15 ? "Ce quizz Joker ne respecte plus la composition : trop peu de questions." : null,
        },
    };
});

const generateAutoEmission = vi.fn();
// Hors vi.fn : vitest compte comme échec une erreur levée par un vi.fn, même rattrapée.
let autoEmissionCrash: Error | null = null;
const autoFillQuestions = vi.fn(async () => ({ questions: [] }));
const drawMasqueMotRounds = vi.fn(async (_count: number): Promise<any> => null);
const getRandomDocWithTags = vi.fn(async (_query: any): Promise<any> => null);
const drawCinqEtagesBoard = vi.fn(async (_opts: any, _deps: any): Promise<any> => ({ ok: false, error: "Pas assez de thèmes pour ce plateau." }));
const drawConqueteBoard = vi.fn(async (_opts: any, _deps: any): Promise<any> => ({ ok: false, error: "Pas assez de questions pour cette grille." }));
vi.mock("../../function/conqueteBoard", () => ({ drawConqueteBoard: (o: any, d: any) => drawConqueteBoard(o, d) }));
vi.mock("../../function/cinqEtagesBoard", () => ({ drawCinqEtagesBoard: (o: any, d: any) => drawCinqEtagesBoard(o, d), mongoCandidates: async () => [] }));
vi.mock("../../function/masqueMotQuestions", () => ({ drawMasqueMotRounds: (n: number) => drawMasqueMotRounds(n) }));
vi.mock("../../function/questionAutoFill", () => ({ autoFillQuestions: (...args: any[]) => (autoFillQuestions as any)(...args) }));

vi.mock("../../function/autoEmission", () => ({
    generateAutoEmission: (...args: any[]) => (autoEmissionCrash ? Promise.reject(autoEmissionCrash) : generateAutoEmission(...args)),
    autoEmissionDeps: () => ({}),
}));

vi.mock("../../function/tagManager", () => ({
    default: {
        lookupTagIds: async () => [],
    },
}));

vi.mock("../../function/getterPlay", () => ({
    default: {
        getRandomDocWithTags: (query: any) => getRandomDocWithTags(query),
    },
}));

// Pas de Mongo : on regarde seulement ce que Thread demande d'incrémenter.
const incrementMany = vi.fn(async (_entries: any[]) => {});
vi.mock("../../function/achievementManager", () => ({ default: { incrementMany: (e: any[]) => incrementMany(e) } }));

// Registre des salons et Elo hors jeu : seul le comptage des succès d'un duel classé est testé ici.
vi.mock("../../GameFunction/room", () => ({ registerRoom: (build: any) => build("duel1", () => {}), getRoom: () => undefined, removeRoom: () => {} }));
vi.mock("../../function/duelRatingManager", () => ({ getRatings: async () => new Map(), recordRankedDuel: async () => ({}) }));

// Imports réels (après les mocks) : on teste le vrai Room/Thread, rien n'est mocké côté prod.
const { default: Room } = await import("../Room");
const { createDuelRoom } = await import("../../GameFunction/duelRoom");

function makePlayer(name: string, role: "creator" | "player", score = 0): User {
    return { name, role, socketId: `socket-${name}`, hasAnswered: false, answer: null, score, life: 0, connected: true };
}

function makeRoom(opts: { steps: any[]; players: Record<string, User>; withPresentator?: boolean; withRef?: boolean; auto?: any }) {
    const room = new Room(
        "room1",
        "Room 1",
        1,
        false,
        "",
        { title: "Émission test", steps: opts.steps, ...(opts.auto ? { auto: opts.auto } : {}) },
        opts.withRef ?? false,
        opts.withPresentator ?? false,
        8,
        opts.players,
        () => {}
    );
    room.creatorUserId = 1;
    return room;
}

describe("Thread", () => {
    const eventsOf = (event: string) => emissions.filter((e) => e.event === event);

    beforeEach(() => {
        emissions = [];
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe("start()", () => {
        it("refuse si le demandeur n'est pas le créateur", async () => {
            const players = { alice: makePlayer("alice", "player"), bob: makePlayer("bob", "creator") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            await room.getThread().start("alice");
            expect(room.getThread().started).toBe(false);
            room.dispose();
        });

        it("refuse un quizz privé d'un autre compte glissé dans l'émission par le client", async () => {
            const players = { alice: makePlayer("alice", "creator") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 403 }], players });
            await room.getThread().start("alice");
            expect(room.getThread().started).toBe(false);
            // Refusé dès le lobby, avant "Starting game" (sinon le plateau restait en attente).
            expect(eventsOf("emission:error")[0].payload.message).toContain("introuvable");
            expect(eventsOf("Starting game")).toHaveLength(0);
            room.dispose();
        });

        it("refuse dès le lobby une étape Grid enregistrée sans quizz", async () => {
            const players = { alice: makePlayer("alice", "creator") };
            const room = makeRoom({ steps: [{ mode: "GRID", quizz: null, title: "Manche 1" }], players });
            await room.getThread().start("alice");
            expect(room.getThread().started).toBe(false);
            expect(eventsOf("emission:error")[0].payload.message).toContain("Manche 1");
            expect(eventsOf("Starting game")).toHaveLength(0);
            room.dispose();
        });

        it("refuse dès le lobby un 4 à la suite trop court placé plus loin dans l'émission", async () => {
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({
                steps: [{ mode: "LIST", quizz: 1 }, { mode: "TIMER", quizz: 70, fourInARowStep: true, name: "Le 4 à la suite" }],
                players,
            });
            await room.getThread().start("alice");
            expect(room.getThread().started).toBe(false);
            const message = eventsOf("emission:error")[0].payload.message;
            expect(message).toContain("Le 4 à la suite");
            expect(message).toContain("Thème 3");
            expect(eventsOf("Starting game")).toHaveLength(0);
            room.dispose();
        });

        it("refuse de lancer si une étape dynamique n'a pas de thème assigné pour chaque joueur", async () => {
            const players = { alice: makePlayer("alice", "creator") };
            const room = makeRoom({
                steps: [{ mode: "GRID", dynamicThemeStep: true }],
                players,
            });
            await room.getThread().start("alice");
            expect(room.getThread().started).toBe(false);
            expect(eventsOf("emission:error")[0].payload.message).toContain("thème");
            room.dispose();
        });

        it("resetPoint remet les scores à zéro avant de lancer l'étape", async () => {
            const players = {
                alice: makePlayer("alice", "creator", 10),
                bob: makePlayer("bob", "player", 7),
            };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1, resetPoint: true }], players });
            await room.getThread().start("alice");
            expect(players.alice.score).toBe(0);
            expect(players.bob.score).toBe(0);
            room.dispose();
        });
    });

    describe("émission automatique", () => {
        const AUTO = { wantedTags: [], excludedTags: [] };
        const questionIds = () => eventsOf("list:question").map((e) => e.payload.question.question_id);

        beforeEach(() => generateAutoEmission.mockReset());

        it("génère une seule fois et joue les quizz générés étape par étape", async () => {
            vi.useFakeTimers();
            generateAutoEmission.mockResolvedValue({
                ok: true,
                quizzes: [{ mode: "LIST", questions: [1] }, { mode: "LIST", questions: [2] }],
            });
            const players = { alice: makePlayer("alice", "creator") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: "" }, { mode: "LIST", quizz: "" }], players, auto: AUTO });
            const thread = room.getThread();

            await thread.start("alice");
            expect(questionIds()).toEqual([1]);
            thread.answer("alice", 2);
            await vi.advanceTimersByTimeAsync(4000 + 10);
            expect(thread.currentStep).toBe(1);

            await thread.start("alice");
            expect(questionIds()).toEqual([1, 2]);
            expect(generateAutoEmission).toHaveBeenCalledTimes(1);
            room.dispose();
        });

        it("renvoie l'échec au lobby et laisse relancer", async () => {
            generateAutoEmission.mockResolvedValue({ ok: false, error: "X" });
            const players = { alice: makePlayer("alice", "creator") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: "" }], players, auto: AUTO });
            await room.getThread().start("alice");
            expect(eventsOf("emission:error")[0].payload).toEqual({ message: "X" });
            expect(eventsOf("Starting game")).toHaveLength(0);
            expect(room.getThread().started).toBe(false);
            room.dispose();
        });

        it("une erreur pendant la génération est renvoyée au lobby", async () => {
            autoEmissionCrash = new Error("mongo down");
            const players = { alice: makePlayer("alice", "creator") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: "" }], players, auto: AUTO });
            const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
            await room.getThread().start("alice");
            consoleError.mockRestore();
            autoEmissionCrash = null;
            expect(eventsOf("emission:error")[0].payload).toEqual({ message: "Génération de l'émission impossible, réessayez." });
            expect(room.getThread().started).toBe(false);
            room.dispose();
        });

        it("recalcule les étapes sur le nombre réel de joueurs avant de générer", async () => {
            generateAutoEmission.mockResolvedValue({ ok: false, error: "X" });
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player"), carl: makePlayer("carl", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: "", inputCount: 8, outputCount: 2 }, { mode: "LIST", quizz: "", inputCount: 2, outputCount: 1 }], players, auto: AUTO });
            await room.getThread().start("alice");
            const sentSteps = generateAutoEmission.mock.calls[0][0];
            expect(sentSteps.map((s: any) => s.inputCount)).toEqual([3, 2]);
            room.dispose();
        });

        it("une émission classique ne génère rien", async () => {
            const players = { alice: makePlayer("alice", "creator") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            await room.getThread().start("alice");
            expect(generateAutoEmission).not.toHaveBeenCalled();
            room.dispose();
        });
    });

    describe("cycle complet d'une étape LIST", () => {
        it("crédite les scores et termine l'émission sur la dernière étape", async () => {
            vi.useFakeTimers();
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            const thread = room.getThread();

            await thread.start("alice");
            thread.answer("alice", 2); // correct
            thread.answer("bob", 4); // incorrect
            await vi.advanceTimersByTimeAsync(4000 + 10); // reveal -> next -> finish

            expect(players.alice.score).toBe(1);
            expect(players.bob.score).toBe(0);
            const finished = eventsOf("emission:finished")[0].payload;
            expect(finished.ranking[0].name).toBe("alice");
            expect(thread.started).toBe(false);
            room.dispose();
        });

        it("relancer une émission terminée la rejoue depuis le début, scores à zéro", async () => {
            vi.useFakeTimers();
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            const thread = room.getThread();

            await thread.start("alice");
            thread.answer("alice", 2);
            thread.answer("bob", 4);
            await vi.advanceTimersByTimeAsync(4000 + 10);
            expect(eventsOf("emission:finished")).toHaveLength(1);
            expect(players.alice.score).toBe(1);
            room.eliminatePlayer("bob", 0);

            await thread.start("alice");
            expect(thread.started).toBe(true);
            expect(thread.currentStep).toBe(0);
            expect(players.alice.score).toBe(0);
            expect(room.isEliminated("bob")).toBe(false);
            expect(eventsOf("Starting game")).toHaveLength(2);
            room.dispose();
        });

        it("passe à l'étape suivante quand ce n'est pas la dernière", async () => {
            vi.useFakeTimers();
            const players = { alice: makePlayer("alice", "creator") };
            const room = makeRoom({
                steps: [{ mode: "LIST", quizz: 1 }, { mode: "LIST", quizz: 2 }],
                players,
            });
            const thread = room.getThread();

            await thread.start("alice");
            thread.answer("alice", 2);
            await vi.advanceTimersByTimeAsync(4000 + 10);

            expect(thread.currentStep).toBe(1);
            const stepFinished = eventsOf("emission:stepFinished")[0].payload;
            expect(stepFinished.nextStepIndex).toBe(1);
            expect(stepFinished.eliminated).toEqual([]);
            expect(eventsOf("emission:finished")).toHaveLength(0);
            room.dispose();
        });
    });

    describe("avec présentateur", () => {
        it("met le score en attente du bonus/malus au lieu de l'appliquer immédiatement", async () => {
            const players = { mj: makePlayer("mj", "creator"), alice: makePlayer("alice", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players, withPresentator: true });
            const thread = room.getThread();

            await thread.start("mj");
            thread.answer("alice", 2);
            thread.listHostAdvance("mj"); // reveal -> pas d'auto-avance en mode hébergé -> finish() ici (1 seule question)

            expect(players.alice.score).toBe(0); // pas encore crédité
            expect(eventsOf("emission:bonusMalus")).toHaveLength(1);
            room.dispose();
        });

        it("confirmBonusMalus (créateur uniquement) applique le score + les ajustements", async () => {
            const players = { mj: makePlayer("mj", "creator"), alice: makePlayer("alice", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players, withPresentator: true });
            const thread = room.getThread();

            await thread.start("mj");
            thread.answer("alice", 2);
            thread.listHostAdvance("mj");

            expect(thread.confirmBonusMalus("alice", { alice: 5 })).toBe(false); // pas le créateur
            expect(players.alice.score).toBe(0);

            expect(thread.confirmBonusMalus("mj", { alice: 5 })).toBe(true);
            expect(players.alice.score).toBe(1 + 5); // 1 point de bonne réponse + 5 d'ajustement
            room.dispose();
        });
    });

    describe("élimination automatique (outputCount)", () => {
        it("élimine les joueurs hors du quota une fois l'étape terminée", async () => {
            vi.useFakeTimers();
            const players = {
                alice: makePlayer("alice", "creator"),
                bob: makePlayer("bob", "player"),
                carol: makePlayer("carol", "player"),
            };
            const room = makeRoom({
                steps: [{ mode: "LIST", quizz: 1, outputCount: 1 }],
                players,
            });
            const thread = room.getThread();

            await thread.start("alice");
            thread.answer("alice", 2); // seule bonne réponse
            thread.answer("bob", 4);
            thread.answer("carol", 4);
            await vi.advanceTimersByTimeAsync(4000 + 10);

            expect(room.isEliminated("alice")).toBe(false);
            expect(room.isEliminated("bob")).toBe(true);
            expect(room.isEliminated("carol")).toBe(true);
            room.dispose();
        });
    });

    describe("finishStep keepOrder (ordre de qualification)", () => {
        const ranking = [
            { name: "alice", score: 9 },
            { name: "bob", score: 11 },
            { name: "carol", score: 10 },
            { name: "dave", score: 4 },
        ];
        const setup = async () => {
            const players = {
                alice: makePlayer("alice", "creator"),
                bob: makePlayer("bob", "player"),
                carol: makePlayer("carol", "player"),
                dave: makePlayer("dave", "player"),
            };
            const room = makeRoom({
                steps: [{ mode: "LIST", quizz: 1, outputCount: 3 }, { mode: "LIST", quizz: 1 }],
                players,
            });
            const thread: any = room.getThread();
            await thread.start("alice");
            return { room, thread };
        };

        it("keepOrder conserve l'ordre fourni par le moteur", async () => {
            const { room, thread } = await setup();
            thread.finishStep(ranking, { keepOrder: true });
            expect(thread.stepRunner.activePlayersInLastRankingOrder()).toEqual(["alice", "bob", "carol"]);
            expect(room.isEliminated("dave")).toBe(true);
            expect(eventsOf("emission:stepFinished")[0].payload.eliminated).toEqual(["dave"]);
            room.dispose();
        });

        it("sans keepOrder, l'ordre reste trié par score", async () => {
            const { room, thread } = await setup();
            thread.finishStep(ranking);
            expect(thread.stepRunner.activePlayersInLastRankingOrder()).toEqual(["bob", "carol", "alice"]);
            room.dispose();
        });
    });

    describe("départage des ex æquo à la coupe", () => {
        const tiedRanking = () => [{ name: "a", score: 2 }, { name: "b", score: 8 }, { name: "c", score: 8 }];
        const setup = async (withPresentator: boolean, steps: any[] = [{ mode: "LIST", quizz: 1, outputCount: 1 }, { mode: "LIST", quizz: 1 }]) => {
            const players = {
                alice: makePlayer("alice", "creator"),
                a: makePlayer("a", "player"),
                b: makePlayer("b", "player"),
                c: makePlayer("c", "player"),
            };
            const room = makeRoom({ steps, players, withPresentator });
            const thread: any = room.getThread();
            await thread.start("alice");
            emissions = [];
            return { room, thread };
        };

        it("met en pause quand le groupe d'ex æquo chevauche la coupe", async () => {
            const { room, thread } = await setup(true);
            thread.finishStep(tiedRanking());
            thread.confirmBonusMalus("alice", {});
            expect(eventsOf("emission:tieBreak").at(-1)?.payload).toMatchObject({ tied: ["b", "c"], slots: 1, cut: 1 });
            expect(eventsOf("emission:stepFinished")).toHaveLength(0);
            expect(["a", "b", "c"].some((n) => room.isEliminated(n))).toBe(false);
            room.dispose();
        });

        it("resolveTie du créateur élimine les non retenus puis termine l'étape", async () => {
            const { room, thread } = await setup(true);
            thread.finishStep(tiedRanking());
            thread.confirmBonusMalus("alice", {});
            expect(thread.resolveTie("alice", ["c"])).toBe(true);
            expect(room.isEliminated("c")).toBe(false);
            expect(room.isEliminated("b")).toBe(true);
            expect(room.isEliminated("a")).toBe(true);
            expect(eventsOf("emission:stepFinished")).toHaveLength(1);
            room.dispose();
        });

        it("refuse un choix invalide ou hors pause, sans effet", async () => {
            const { room, thread } = await setup(true);
            expect(thread.resolveTie("alice", ["b"])).toBe(false); // hors pause
            thread.finishStep(tiedRanking());
            thread.confirmBonusMalus("alice", {});
            expect(thread.resolveTie("b", ["b"])).toBe(false); // pas le créateur
            for (const bad of [["a"], ["b", "c"], ["b", "b"], "b"]) expect(thread.resolveTie("alice", bad)).toBe(false);
            expect(eventsOf("emission:stepFinished")).toHaveLength(0);
            expect(room.isEliminated("b")).toBe(false);
            room.dispose();
        });

        it("sans présentateur, pas de pause : l'ordre stable tranche", async () => {
            const { room, thread } = await setup(false);
            thread.finishStep(tiedRanking());
            expect(eventsOf("emission:tieBreak")).toHaveLength(0);
            expect(room.isEliminated("c")).toBe(true);
            expect(room.isEliminated("b")).toBe(false);
            room.dispose();
        });

        it("pas d'égalité à la coupe : pas de pause", async () => {
            const { room, thread } = await setup(true);
            thread.finishStep([{ name: "a", score: 2 }, { name: "b", score: 9 }, { name: "c", score: 8 }]);
            thread.confirmBonusMalus("alice", {});
            expect(eventsOf("emission:tieBreak")).toHaveLength(0);
            expect(eventsOf("emission:stepFinished")).toHaveLength(1);
            room.dispose();
        });

        it("dernière étape : emission:finished après le départage", async () => {
            const { room, thread } = await setup(true, [{ mode: "LIST", quizz: 1, outputCount: 1 }]);
            thread.finishStep(tiedRanking());
            thread.confirmBonusMalus("alice", {});
            expect(eventsOf("emission:finished")).toHaveLength(0);
            thread.resolveTie("alice", ["b"]);
            expect(eventsOf("emission:finished")).toHaveLength(1);
            room.dispose();
        });

        it("classement façon moteur (rangs de compétition) : la pause part", async () => {
            const { room, thread } = await setup(true);
            thread.finishStep([{ name: "b", score: 8, rank: 1 }, { name: "c", score: 8, rank: 1 }, { name: "a", score: 2, rank: 3 }]);
            thread.confirmBonusMalus("alice", {});
            expect(eventsOf("emission:tieBreak").at(-1)?.payload).toMatchObject({ tied: ["b", "c"], slots: 1 });
            room.dispose();
        });

        it("le bandeau de fin d'étape place le choisi devant", async () => {
            const { room, thread } = await setup(true);
            thread.finishStep([{ name: "b", score: 8, rank: 1 }, { name: "c", score: 8, rank: 1 }, { name: "a", score: 2, rank: 3 }]);
            thread.confirmBonusMalus("alice", {});
            thread.resolveTie("alice", ["c"]);
            const ranking = eventsOf("emission:stepFinished")[0].payload.ranking;
            expect(ranking.map((e: any) => e.name)).toEqual(["c", "b", "a"]);
            expect(ranking.map((e: any) => e.score)).toEqual([8, 8, 2]);
            room.dispose();
        });

        it("renvoie la pause à la reconnexion", async () => {
            const { room, thread } = await setup(true);
            thread.finishStep(tiedRanking());
            thread.confirmBonusMalus("alice", {});
            emissions = [];
            thread.sendStateTo("a");
            expect(eventsOf("emission:tieBreak")).toHaveLength(1);
            expect(eventsOf("emission:tieBreak")[0].target).not.toBe(String(room.id)); // au seul reconnecté
            room.dispose();
        });

        it("en équipes, l'équipe non retenue sort avec tous ses membres", async () => {
            const players: Record<string, User> = { alice: makePlayer("alice", "creator") };
            for (const n of ["p1", "p2", "p3", "p4"]) players[n] = makePlayer(n, "player");
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1, outputCount: 1 }, { mode: "LIST", quizz: 1 }], players, withPresentator: true });
            room.setTeamCount("alice", 2);
            for (const [i, n] of ["p1", "p2", "p3", "p4"].entries()) room.joinTeam(n, i % 2);
            const thread: any = room.getThread();
            await thread.start("alice");
            const [t1, t2] = room.getTeams();
            thread.finishStep([{ name: t1.id, score: 5 }, { name: t2.id, score: 5 }]);
            thread.confirmBonusMalus("alice", {});
            expect(thread.resolveTie("alice", [t2.id])).toBe(true);
            t1.members.forEach((m: string) => expect(room.isEliminated(m)).toBe(true));
            t2.members.forEach((m: string) => expect(room.isEliminated(m)).toBe(false));
            room.dispose();
        });
    });

    describe("joueurs éliminés", () => {
        it("ne jouent plus les étapes suivantes, ni le duel sans équipes", () => {
            const players = {
                alice: makePlayer("alice", "creator"),
                bob: makePlayer("bob", "player"),
                carol: makePlayer("carol", "player"),
            };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            const thread: any = room.getThread();
            room.eliminatePlayer("alice");

            expect(thread.stepRunner.playingPlayerNames()).toEqual(["bob", "carol"]);
            expect(thread.stepRunner.resolveDuelParticipants()).toEqual(["bob", "carol"]);
            room.dispose();
        });

        it("sont classés après les joueurs en lice, du plus tardif au plus précoce, sans points", () => {
            const players = {
                host: makePlayer("host", "creator"),
                p1: makePlayer("p1", "player", 4),
                p2: makePlayer("p2", "player", 0),
                p3: makePlayer("p3", "player", 1),
                p4: makePlayer("p4", "player", 0),
            };
            const room = makeRoom({
                steps: [{ name: "9 pts", mode: "LIST", quizz: 1 }, { name: "4 à la suite", mode: "LIST", quizz: 1 }, { name: "Face à face", mode: "LIST", quizz: 1 }],
                players,
                withPresentator: true,
            });
            const thread: any = room.getThread();
            room.eliminatePlayer("p4", 0);
            room.eliminatePlayer("p3", 1);
            room.eliminatePlayer("p2", 2);

            expect((thread as any).stepRunner.buildFinalRanking()).toEqual([
                { rank: 1, name: "p1", score: 4 },
                { rank: 2, name: "p2", score: 0, eliminatedAt: "Face à face" },
                { rank: 3, name: "p3", score: 0, eliminatedAt: "4 à la suite" },
                { rank: 4, name: "p4", score: 0, eliminatedAt: "9 pts" },
            ]);
            room.dispose();
        });
    });

    describe("quizz NINE_POINTS", () => {
        it("lance NinePointsGame au lieu de ListGame et transmet le classement dans l'ordre", async () => {
            vi.useFakeTimers();
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 9, outputCount: 1 }], players });
            const thread: any = room.getThread();

            await thread.start("alice");
            expect(emissions.some((e) => e.event === "ninePoints:question")).toBe(true);
            expect(emissions.some((e) => e.event === "list:question")).toBe(false);

            thread.ninePointsBuzz("bob");
            thread.answer("bob", "paris"); // 2 joueurs en lice : vaut 3
            await vi.advanceTimersByTimeAsync(4000 + 10);

            expect(players.bob.score).toBe(3);
            expect(room.isEliminated("alice")).toBe(true);
            expect(room.isEliminated("bob")).toBe(false);
            room.dispose();
        });
    });

    describe("Masque-mot", () => {
        const step = { mode: "MASQUEMOT", masqueMotRounds: 10 };

        it("refuse de démarrer à plus de deux joueurs", async () => {
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player"), carl: makePlayer("carl", "player") };
            const room = makeRoom({ steps: [step], players });
            await room.getThread().start("alice");
            expect(eventsOf("emission:error")[0].payload).toEqual({ message: "Le Masque-mot se joue à deux exactement." });
            room.dispose();
        });

        it("refuse s'il n'y a pas assez de questions courtes", async () => {
            drawMasqueMotRounds.mockResolvedValueOnce(null);
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [step], players });
            await room.getThread().start("alice");
            expect(eventsOf("emission:error")[0].payload).toEqual({ message: "Pas assez de questions courtes pour 10 manches." });
            room.dispose();
        });

        it("lance la partie, le chef du salon émetteur en premier", async () => {
            vi.useFakeTimers();
            const words = ["Capitale", "du", "Japon ?"];
            drawMasqueMotRounds.mockResolvedValueOnce(Array.from({ length: 2 }, (_, i) => ({ question: { question_id: i, mode: "FREE", title: words.join(" "), answers: ["Tokyo"] }, words, theme: null })));
            const players = { bob: makePlayer("bob", "player"), alice: makePlayer("alice", "creator") };
            const room = makeRoom({ steps: [{ ...step, masqueMotRounds: 2 }], players });
            await room.getThread().start("alice");
            expect(eventsOf("masquemot:state")[0]?.payload).toMatchObject({ phase: "masking", emitter: "alice", guesser: "bob" });
            expect(emissions.find((e) => e.event === "masquemot:masking")?.target).toBe("socket-alice");
            room.dispose();
        });
    });

    describe("Phare Ouest", () => {
        const step = { mode: "PHAREOUEST", phareOuestLives: 3 };

        it("refuse de démarrer à un seul joueur", async () => {
            const room = makeRoom({ steps: [step], players: { alice: makePlayer("alice", "creator") } });
            await room.getThread().start("alice");
            expect(eventsOf("emission:error")[0].payload).toEqual({ message: "Phare Ouest se joue à 2 joueurs ou plus." });
            room.dispose();
        });

        it("ne tire que des QCM, réponses libres et Intrus", async () => {
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [step], players });
            await room.getThread().start("alice");
            expect(getRandomDocWithTags.mock.calls[0][0].allowedModes).toEqual(["QCM", "FREE", "INTRUS"]);
            expect(eventsOf("phareouest:error")[0].payload.message).toBe("Aucune question ne correspond aux tags choisis.");
            room.dispose();
        });
    });

    describe("Cinq Étages", () => {
        const players = () => ({ alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") });

        it("refuse un quizz introuvable dès le lobby", async () => {
            const room = makeRoom({ steps: [{ mode: "CINQETAGES", quizz: 404 }], players: players() });
            await room.getThread().start("alice");
            expect(eventsOf("emission:error")[0].payload.message).toContain("quizz Cinq Étages introuvable");
            room.dispose();
        });

        it("refuse un plateau généré impossible à tirer", async () => {
            const room = makeRoom({ steps: [{ mode: "CINQETAGES", cinqEtagesThemes: 4, cinqEtagesWantedTags: ["CINÉMA"] }], players: players() });
            await room.getThread().start("alice");
            expect(drawCinqEtagesBoard.mock.calls.at(-1)?.[0]).toEqual({ themes: 4 });
            expect(eventsOf("emission:error")[0].payload).toEqual({ message: "Pas assez de thèmes pour ce plateau." });
            room.dispose();
        });

        it("joue un quizz Cinq Étages, le chef du salon en premier", async () => {
            vi.useFakeTimers();
            const room = makeRoom({ steps: [{ mode: "CINQETAGES", quizz: 50, cinqEtagesPenalty: true }], players: players() });
            await room.getThread().start("alice");
            expect(eventsOf("cinqetages:state").at(-1)?.payload).toMatchObject({
                phase: "pick", order: ["alice", "bob"], turn: "alice", settings: { penalty: true },
            });
            room.dispose();
        });

        it("joue un plateau généré", async () => {
            vi.useFakeTimers();
            drawCinqEtagesBoard.mockResolvedValueOnce({ ok: true, themes: [{ title: "SPORT", questions: [1, 2, 3, 99, 1] }] });
            const room = makeRoom({ steps: [{ mode: "CINQETAGES" }], players: players() });
            await room.getThread().start("alice");
            expect(eventsOf("cinqetages:state").at(-1)?.payload.themes).toEqual([{ title: "SPORT", played: [false, false, false, false, false] }]);
            room.dispose();
        });
    });

    describe("Conquête", () => {
        const players = () => ({ alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") });

        it("refuse un quizz introuvable dès le lobby", async () => {
            const room = makeRoom({ steps: [{ mode: "CONQUETE", quizz: 404 }], players: players() });
            await room.getThread().start("alice");
            expect(eventsOf("emission:error")[0].payload.message).toContain("quizz Conquête introuvable");
            room.dispose();
        });

        it("refuse une grille générée impossible à tirer", async () => {
            const room = makeRoom({ steps: [{ mode: "CONQUETE", conqueteSize: 6 }], players: players() });
            await room.getThread().start("alice");
            expect(drawConqueteBoard.mock.calls.at(-1)?.[0]).toEqual({ size: 6 });
            expect(eventsOf("emission:error")[0].payload).toEqual({ message: "Pas assez de questions pour cette grille." });
            room.dispose();
        });

        it("joue un quizz Conquête, la taille vient du quizz", async () => {
            vi.useFakeTimers();
            const room = makeRoom({ steps: [{ mode: "CONQUETE", quizz: 60, conqueteSize: 8 }], players: players() });
            await room.getThread().start("alice");
            expect(eventsOf("conquete:state").at(-1)?.payload).toMatchObject({ phase: "pick", turn: "alice", size: 5 });
            room.dispose();
        });

        it("joue une grille générée", async () => {
            vi.useFakeTimers();
            drawConqueteBoard.mockResolvedValueOnce({ ok: true, cells: Array.from({ length: 36 }, () => ({ question: 1, hint: "x" })) });
            const room = makeRoom({ steps: [{ mode: "CONQUETE", conqueteSize: 6 }], players: players() });
            await room.getThread().start("alice");
            expect(eventsOf("conquete:state").at(-1)?.payload).toMatchObject({ phase: "pick", size: 6 });
            room.dispose();
        });

        it("refuse à plus de 10 joueurs dès le lobby", async () => {
            const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`p${i}`, makePlayer(`p${i}`, i === 0 ? "creator" : "player")]));
            const room = makeRoom({ steps: [{ mode: "CONQUETE", quizz: 60 }], players: many });
            await room.getThread().start("p0");
            expect(eventsOf("emission:error")[0].payload.message).toBe("Conquête se joue à 10 joueurs au plus.");
            room.dispose();
        });

        it("en équipes, la limite de 10 compte les équipes et non les joueurs", async () => {
            vi.useFakeTimers();
            const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`p${i}`, makePlayer(`p${i}`, i === 0 ? "creator" : "player")]));
            const room = makeRoom({ steps: [{ mode: "CONQUETE", quizz: 60 }], players: many });
            room.setTeamCount("p0", 3);
            await room.getThread().start("p0");
            expect(eventsOf("emission:error")).toHaveLength(0);
            expect(eventsOf("conquete:state").length).toBeGreaterThan(0);
            room.dispose();
        });

        it("n'envoie pas au moteur un quizz dont les cases ne correspondent pas à la taille", async () => {
            const room = makeRoom({ steps: [{ mode: "CONQUETE", quizz: 61 }], players: players() });
            await room.getThread().start("alice");
            expect(eventsOf("conquete:error")[0].payload.message).toBe("Quizz Conquête introuvable.");
            expect(eventsOf("conquete:state")).toHaveLength(0);
            room.dispose();
        });

        it("en équipes, la réponse d'un membre vaut pour son équipe et l'autre équipe est ignorée", async () => {
            vi.useFakeTimers();
            const room = makeRoom({ steps: [{ mode: "CONQUETE", quizz: 60 }], players: { ...players(), carol: makePlayer("carol", "player"), dave: makePlayer("dave", "player") } });
            room.setTeamCount("alice", 2);
            const thread = room.getThread();
            await thread.start("alice");
            thread.pick("bob", 3); // bob est dans l'autre équipe : ce n'est pas son tour
            expect(eventsOf("conquete:question")).toHaveLength(0);
            thread.pick("carol", 3);
            thread.answer("bob", "x");
            expect(eventsOf("conquete:result")).toHaveLength(0);
            thread.answer("carol", "x");
            expect(eventsOf("conquete:result").at(-1)?.payload.player).toBe("team-rouge");
            room.dispose();
        });

        it("en équipes, le choix d'un membre arrive au moteur sous l'id de son équipe", async () => {
            vi.useFakeTimers();
            const room = makeRoom({ steps: [{ mode: "CONQUETE", quizz: 60 }], players: { ...players(), carol: makePlayer("carol", "player"), dave: makePlayer("dave", "player") } });
            room.setTeamCount("alice", 2);
            const thread = room.getThread();
            await thread.start("alice");
            thread.pick("carol", 3); // carol est dans l'équipe rouge, comme alice : c'est son tour
            expect(eventsOf("conquete:state").at(-1)?.payload.colors["team-rouge"]).toBe(0);
            expect(eventsOf("conquete:question").at(-1)?.payload.player).toBe("team-rouge");
            room.dispose();
        });
    });

    describe("Joker sans quizz (tirage)", () => {
        it("plafonne le nombre de questions demandé par le client", async () => {
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "JOKER", jokerCount: 1e9 }], players });
            await room.getThread().start("alice");
            expect((autoFillQuestions.mock.calls[0] as any[])[0].count).toBe(200);
            room.dispose();
        });
    });

    describe("quizz JOKER", () => {
        it("lance JokerGame au lieu de ListGame", async () => {
            vi.useFakeTimers();
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 15 }], players });
            const thread: any = room.getThread();

            await thread.start("alice");
            const state = emissions.find((e) => e.event === "joker:state");
            expect(state?.payload).toMatchObject({ phase: "joker", round: 1 });
            expect(emissions.some((e) => e.event === "list:question")).toBe(false);
            room.dispose();
        });

        it("refuse un quizz JOKER devenu invalide avec un message visible", async () => {
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 14 }], players });
            const thread: any = room.getThread();

            await thread.start("alice");
            // Refus AVANT "Starting game" : le lobby reste affiché avec le message.
            const error = emissions.find((e) => e.event === "emission:error");
            expect(error?.payload.message).toMatch(/^Ce quizz Joker ne respecte plus la composition/);
            expect(emissions.some((e) => e.event === "Starting game")).toBe(false);
            expect(emissions.some((e) => e.event === "joker:state")).toBe(false);
            room.dispose();
        });
    });

    describe("double clic sur « Commencer la partie »", () => {
        it("ne lance l'étape qu'une seule fois", async () => {
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            const thread: any = room.getThread();

            await Promise.all([thread.start("alice"), thread.start("alice")]);
            expect(emissions.filter((e) => e.event === "Starting game")).toHaveLength(1);
            room.dispose();
        });
    });

    describe("salon à un seul joueur", () => {
        const env = process.env.NODE_ENV;
        afterEach(() => { process.env.NODE_ENV = env; });

        it("refuse de lancer en production", async () => {
            process.env.NODE_ENV = "production";
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: { alice: makePlayer("alice", "creator") } });
            await room.getThread().start("alice");
            expect(emissions.find((e) => e.event === "emission:error")?.payload.message).toMatch(/au moins 2 joueurs/);
            expect(emissions.some((e) => e.event === "Starting game")).toBe(false);
            room.dispose();
        });

        it("lance à deux en production", async () => {
            process.env.NODE_ENV = "production";
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            await room.getThread().start("alice");
            expect(emissions.some((e) => e.event === "Starting game")).toBe(true);
            room.dispose();
        });
    });

    describe("succès : fin de partie", () => {
        const accounts = () => ({
            alice: { ...makePlayer("alice", "creator"), userId: 1 },
            bob: { ...makePlayer("bob", "player"), userId: 2 },
        });
        const playList = async (thread: any) => {
            await thread.start("alice");
            thread.answer("alice", 2); // juste
            thread.answer("bob", 4);
            await vi.advanceTimersByTimeAsync(4000 + 10);
        };

        beforeEach(() => incrementMany.mockClear());

        it("une émission terminée est comptée une fois, bonnes réponses comprises", async () => {
            vi.useFakeTimers();
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: accounts() });
            await playList(room.getThread());
            expect(incrementMany).toHaveBeenCalledTimes(1);
            expect(incrementMany.mock.calls[0][0]).toEqual([
                { userId: 1, counter: "played" }, { userId: 1, counter: "wins" }, { userId: 1, counter: "listWins" }, { userId: 1, counter: "correctAnswers", by: 1 },
                { userId: 2, counter: "played" },
            ]);
            room.dispose();
        });

        it("une relance recompte la nouvelle fin, une seule fois, sans cumuler les bonnes réponses", async () => {
            vi.useFakeTimers();
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: accounts() });
            await playList(room.getThread());
            await playList(room.getThread());
            expect(incrementMany).toHaveBeenCalledTimes(2);
            expect(incrementMany.mock.calls[1][0]).toContainEqual({ userId: 1, counter: "correctAnswers", by: 1 });
            room.dispose();
        });

        it("un joueur parti avant la fin ne compte rien", async () => {
            vi.useFakeTimers();
            const players = { ...accounts(), carol: { ...makePlayer("carol", "player"), userId: 3 } };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            const thread = room.getThread();
            await thread.start("alice");
            thread.answer("alice", 2);
            thread.answer("bob", 4);
            thread.answer("carol", 4);
            players.alice.connected = false;
            await vi.advanceTimersByTimeAsync(4000 + 10);
            expect(incrementMany.mock.calls[0][0]).toEqual([{ userId: 2, counter: "played" }, { userId: 3, counter: "played" }]);
            room.dispose();
        });

        it("l'arbitre qui joue compte sa partie et sa victoire", async () => {
            vi.useFakeTimers();
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: accounts(), withRef: true });
            await playList(room.getThread());
            expect(incrementMany.mock.calls[0][0]).toEqual(expect.arrayContaining([{ userId: 1, counter: "played" }, { userId: 1, counter: "wins" }]));
            room.dispose();
        });

        it("un joueur mis KO par le moteur puis parti compte sa partie", async () => {
            vi.useFakeTimers();
            const players = { ...accounts(), carol: { ...makePlayer("carol", "player"), userId: 3 } };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            const thread: any = room.getThread();
            await thread.start("alice");
            // Même chemin qu'un moteur BR : résultat diffusé au salon avec les éliminés.
            thread.gameIo.to(String(room.id)).emit("br:result", { index: 0, answers: [], eliminated: ["carol"] });
            thread.answer("alice", 2);
            thread.answer("bob", 4);
            thread.answer("carol", 4);
            players.carol.connected = false;
            await vi.advanceTimersByTimeAsync(4000 + 10);
            expect(incrementMany.mock.calls[0][0]).toContainEqual({ userId: 3, counter: "played" });
            room.dispose();
        });

        it("une correction d'arbitre remplace le verdict de la même question", async () => {
            vi.useFakeTimers();
            const players = accounts();
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 2 }], players, withRef: true });
            const thread = room.getThread();
            await thread.start("alice");
            thread.answer("alice", "paris");
            thread.answer("bob", "lyon");
            thread.refereeOverride("alice", "bob", true);
            thread.refereeOverride("alice", "alice", false);
            await vi.advanceTimersByTimeAsync(20000);
            expect(thread.correctAnswersSnapshot()).toEqual({ bob: 1 });
            room.dispose();
        });

        it("en équipe, la bonne réponse va au membre qui l'a envoyée", async () => {
            vi.useFakeTimers();
            const players = {
                ...accounts(),
                carol: { ...makePlayer("carol", "player"), userId: 3 },
                dave: { ...makePlayer("dave", "player"), userId: 4 },
            };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            room.setTeamCount("alice", 2);
            const thread = room.getThread();
            await thread.start("alice");
            const [rouge, bleu] = room.getTeams();
            thread.answer(rouge.members[1], 2);
            thread.answer(bleu.members[0], 4);
            await vi.advanceTimersByTimeAsync(4000 + 10);
            expect(thread.correctAnswersSnapshot()).toEqual({ [rouge.members[1]]: 1 });
            const entries = incrementMany.mock.calls[0][0];
            expect(entries.filter((e: any) => e.counter === "teamWins")).toHaveLength(2);
            room.dispose();
        });

        it("rien pour un duel entre amis, un Masque-mot ni un salon de duel", async () => {
            const friend = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: accounts() });
            friend.friendDuel = true;
            await friend.getThread().start("", true);
            friend.getThread().forfeit("bob");

            const duel = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: accounts() });
            duel.duel = { toInfo: () => null } as any;
            await duel.getThread().start("", true);
            duel.getThread().forfeit("bob");

            const masque = makeRoom({ steps: [{ mode: "MASQUEMOT" }], players: accounts() });
            (masque.getThread() as any).stepRunner.finishStep([{ name: "alice", score: 1 }, { name: "bob", score: 0 }], { keepOrder: true });

            expect(eventsOf("emission:finished")).toHaveLength(3);
            expect(incrementMany).not.toHaveBeenCalled();
            [friend, duel, masque].forEach((r) => r.dispose());
        });

        it("un relevé de résultat qui lève n'empêche pas l'envoi de l'événement", () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: accounts() });
            const thread: any = room.getThread();
            thread.recordResult = () => { throw new Error("boom"); };
            thread.gameIo.to("room1").emit("list:result", { index: 0, answers: [{ player: "alice", correct: true }] });
            expect(eventsOf("list:result")).toHaveLength(1);
            room.dispose();
        });

        it("une fin de partie qui lève côté succès appelle quand même onEmissionFinished", () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: accounts() });
            const thread: any = room.getThread();
            thread.stepRunner.onFinalRanking = () => { throw new Error("boom"); };
            const seen: any[] = [];
            thread.onEmissionFinished((r: any) => seen.push(r));
            thread.stepRunner.finishStep([{ name: "alice", score: 1 }, { name: "bob", score: 0 }], { keepOrder: true });
            expect(seen).toHaveLength(1);
            room.dispose();
        });

        describe("Phare Ouest : vainqueurs du moteur", () => {
            const end = (payload: any) => {
                const room = makeRoom({ steps: [{ mode: "PHAREOUEST" }], players: accounts() });
                const thread: any = room.getThread();
                thread.gameIo.to("room1").emit("phareouest:finished", payload);
                thread.stepRunner.finishStep([{ name: "alice", score: 0 }, { name: "bob", score: 0 }], { keepOrder: true });
                room.dispose();
                return incrementMany.mock.calls[0][0].filter((e: any) => e.counter === "wins");
            };

            it("personne ne gagne : aucune victoire", () => {
                expect(end({ end: { kind: "nobody", reason: "noQuestions" }, players: [] })).toEqual([]);
            });

            it("vainqueurs désignés : eux seuls", () => {
                expect(end({ end: { kind: "winners", winners: ["bob"] }, players: [] })).toEqual([{ userId: 2, counter: "wins" }]);
            });
        });

        describe("duel classé", () => {
            const duelRoom = () => {
                const seats: any = [{ socketId: "socket-alice", userId: 1 }, { socketId: "socket-bob", userId: 2 }];
                const room = createDuelRoom({ kind: "POINTS", variant: 15 } as any, true, seats, fakeIo, () => {});
                Object.assign(room.players, accounts());
                return room;
            };
            const finish = (room: any, ranking: { name: string; score: number }[]) =>
                room.getThread().stepRunner.finishStep(ranking, { keepOrder: true });

            it("gagnant : partie, victoire et duel classé ; perdant : partie", () => {
                const room = duelRoom();
                finish(room, [{ name: "alice", score: 3 }, { name: "bob", score: 1 }]);
                expect(incrementMany).toHaveBeenCalledTimes(1);
                expect(incrementMany.mock.calls[0][0]).toEqual([
                    { userId: 1, counter: "played" }, { userId: 1, counter: "wins" }, { userId: 1, counter: "rankedDuelWins" },
                    { userId: 2, counter: "played" },
                ]);
                room.duel?.dispose();
            });

            it("le forfaiteur ne compte rien", () => {
                const room = duelRoom();
                room.getThread()["stepRunner"].started = true;
                (room.duel as any).hooks.forfeit("bob");
                expect(incrementMany.mock.calls[0][0]).toEqual([
                    { userId: 1, counter: "played" }, { userId: 1, counter: "wins" }, { userId: 1, counter: "rankedDuelWins" },
                ]);
                room.duel?.dispose();
            });

            it("match nul : une partie pour les deux", () => {
                const room = duelRoom();
                finish(room, [{ name: "alice", score: 2 }, { name: "bob", score: 2 }]);
                expect(incrementMany.mock.calls[0][0]).toEqual([{ userId: 1, counter: "played" }, { userId: 2, counter: "played" }]);
                room.duel?.dispose();
            });
        });
    });

    describe("duel au hasard (sans chef)", () => {
        it("un lancement système ignore le créateur", async () => {
            const players = { ana: makePlayer("ana", "player"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            await room.getThread().start("", true);
            expect(room.getThread().started).toBe(true);
            room.dispose();
        });

        it("forfait : le présent gagne même avec moins de points", async () => {
            const players = { ana: makePlayer("ana", "player", 0), bob: makePlayer("bob", "player", 5) };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            await room.getThread().start("", true);
            room.getThread().forfeit("bob");
            const finished = emissions.find((e) => e.event === "emission:finished");
            expect(finished?.payload.ranking[0].name).toBe("ana");
            room.dispose();
        });

        it("onEmissionFinished reçoit le classement de la dernière étape", async () => {
            const players = { ana: makePlayer("ana", "player"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            const seen: any[] = [];
            room.getThread().onEmissionFinished((ranking) => seen.push(ranking));
            await room.getThread().start("", true);
            room.getThread().forfeit("bob");
            expect(seen).toEqual([[{ name: "ana", score: 1 }, { name: "bob", score: 0 }]]);
            room.dispose();
        });

        it("forfait sans partie en cours : sans effet", () => {
            const players = { ana: makePlayer("ana", "player"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            room.getThread().forfeit("bob");
            expect(emissions.some((e) => e.event === "emission:finished")).toBe(false);
            room.dispose();
        });
    });

    describe("quizz JOKER — nombre de joueurs", () => {
        it("refuse de lancer à un seul joueur, depuis le lobby", async () => {
            const players = { alice: makePlayer("alice", "creator") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 15 }], players });
            const thread: any = room.getThread();

            await thread.start("alice");
            expect(emissions.find((e) => e.event === "emission:error")?.payload.message).toBe("Il faut au moins 2 joueurs pour Joker en folie.");
            expect(emissions.some((e) => e.event === "Starting game")).toBe(false);
            room.dispose();
        });
    });

    describe("TEAM_FORMATION", () => {
        it("apparie par extrémités du classement et enchaîne sans écran bonus/malus", async () => {
            // "mj" est un créateur/présentateur séparé, exclu de playingPlayerNames :
            // les 4 joueurs restants (compte pair) forment 2 paires par extrémités.
            const players = {
                mj: makePlayer("mj", "creator"),
                alice: makePlayer("alice", "player", 30),
                bob: makePlayer("bob", "player", 20),
                carol: makePlayer("carol", "player", 10),
                dave: makePlayer("dave", "player", 0),
            };
            const room = makeRoom({
                steps: [{ mode: "TEAM_FORMATION", teamSize: 2 }, { mode: "LIST", quizz: 1 }],
                players,
                withPresentator: true, // même avec présentateur : pas de score à réviser ici
            });
            const thread = room.getThread();

            await thread.start("mj");

            // Classement décroissant [alice,bob,carol,dave] -> extrémités : (alice,dave) et (bob,carol).
            const teams = room.getTeams();
            expect(teams).toHaveLength(2);
            expect(teams.find((t) => t.members.includes("alice"))!.members).toContain("dave");
            expect(teams.find((t) => t.members.includes("bob"))!.members).toContain("carol");
            expect(eventsOf("emission:bonusMalus")).toHaveLength(0);
            expect(thread.currentStep).toBe(1);
            room.dispose();
        });
    });

    describe("salon inactif", () => {
        it("prévient le salon au bout de 3 min, ferme une minute plus tard sans réaction", () => {
            vi.useFakeTimers();
            const onClose = vi.fn();
            const room = new Room("room1", "Room 1", 1, false, "", { steps: [] }, false, false, 8, {}, onClose);
            vi.advanceTimersByTime(180_000 - 1);
            expect(eventsOf("room:idleWarning")).toHaveLength(0);
            vi.advanceTimersByTime(1);
            expect(eventsOf("room:idleWarning")[0]).toMatchObject({ target: "room1", payload: { closesInMs: 60_000 } });

            room.touch(); // quelqu'un réagit : le salon reste ouvert
            expect(eventsOf("room:idleCleared")).toHaveLength(1);
            vi.advanceTimersByTime(60_000);
            expect(onClose).not.toHaveBeenCalled();

            vi.advanceTimersByTime(120_000 + 60_000);
            expect(eventsOf("room:idleWarning")).toHaveLength(2);
            expect(eventsOf("room:closed")).toHaveLength(1);
            expect(onClose).toHaveBeenCalledWith("room1");
            room.dispose();
            vi.useRealTimers();
        });
    });

    describe("salon en équipes", () => {
        const four = () => ({
            alice: makePlayer("alice", "creator"),
            bob: makePlayer("bob", "player"),
            carol: makePlayer("carol", "player"),
            dave: makePlayer("dave", "player"),
        });

        it("refuse de lancer avec une seule équipe garnie", async () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: four() });
            room.setTeamCount("alice", 2);
            for (const name of ["alice", "bob", "carol", "dave"]) room.joinTeam(name, 0);
            await room.getThread().start("alice");
            expect(room.getThread().started).toBe(false);
            expect(eventsOf("emission:error").at(-1)?.payload.message).toBe("Il faut au moins 2 équipes avec des joueurs.");
            room.dispose();
        });

        it("refuse un mode qui ne se joue pas en équipes", async () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }, { mode: "BR", quizz: 1 }], players: four() });
            room.setTeamCount("alice", 2);
            await room.getThread().start("alice");
            expect(room.getThread().started).toBe(false);
            expect(eventsOf("emission:error").at(-1)?.payload.message).toBe("Ce mode ne se joue pas en équipes.");
            room.dispose();
        });

        it("forme les équipes du lobby au lancement, avec leurs couleurs", async () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: four() });
            room.setTeamCount("alice", 2);
            await room.getThread().start("alice");
            const teams = room.getTeams();
            expect(teams.map((t) => t.id)).toEqual(["team-rouge", "team-bleu"]);
            expect(teams[0]).toMatchObject({ name: "Équipe rouge", color: "#ef4444" });
            expect(teams.flatMap((t) => t.members).sort()).toEqual(["alice", "bob", "carol", "dave"]);
            room.dispose();
        });

        it("une émission relancée reforme les équipes, scores à zéro", async () => {
            vi.useFakeTimers();
            const players = four();
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players });
            room.setTeamCount("alice", 2);
            const thread = room.getThread();
            await thread.start("alice");
            for (const name of Object.keys(players)) thread.answer(name, 2);
            await vi.advanceTimersByTimeAsync(4000 + 10);
            expect(thread.started).toBe(false);
            room.addTeamScore("team-rouge", 50);

            await thread.start("alice");
            expect(room.getTeams()).toHaveLength(2);
            expect(room.getTeams().every((t) => t.score === 0)).toBe(true);
            room.dispose();
            vi.useRealTimers();
        });

        it("seul le chef règle les équipes, et plus rien ne bouge une fois lancé", async () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: four() });
            room.setTeamCount("bob", 2);
            expect(room.lobbyTeams.count).toBe(0);
            room.setTeamCount("alice", 2);
            const before = { ...room.lobbyTeams.assignments };
            room.shuffleTeams("bob");
            expect(room.lobbyTeams.assignments).toEqual(before);
            await room.getThread().start("alice");
            room.joinTeam("bob", 1 - before.bob);
            expect(room.lobbyTeams.assignments.bob).toBe(before.bob);
            room.dispose();
        });

        it("un salon sans équipes reste individuel", async () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: four() });
            expect(room.getInfo().lobbyTeams.count).toBe(0);
            await room.getThread().start("alice");
            expect(room.getTeams()).toHaveLength(0);
            room.dispose();
        });

        // Répartition à l'arrivée : alice→rouge, bob→bleu, carol→rouge, dave→bleu.
        const teamRoom = (steps: any[] = [{ mode: "LIST", quizz: 1 }]) => {
            const players = four();
            const room = makeRoom({ steps, players });
            room.setTeamCount("alice", 2);
            return { room, thread: room.getThread(), players };
        };

        it("la réponse d'un membre compte pour son équipe, une seule par équipe", async () => {
            const { room, thread } = teamRoom();
            await thread.start("alice");
            thread.answer("carol", 2);
            thread.answer("alice", 1); // second membre de l'équipe rouge : ignoré
            const state = eventsOf("list:state").at(-1)!.payload;
            expect(state.answeredNames).toEqual(["team-rouge"]);
            room.dispose();
        });

        it("le classement porte les équipes et crédite leur score", async () => {
            vi.useFakeTimers();
            const { room, thread } = teamRoom();
            await thread.start("alice");
            thread.answer("carol", 2);
            thread.answer("dave", 1);
            await vi.advanceTimersByTimeAsync(4000 + 10);
            const rouge = room.getTeams().find((t) => t.id === "team-rouge")!;
            const bleu = room.getTeams().find((t) => t.id === "team-bleu")!;
            expect(rouge.score).toBeGreaterThan(0);
            expect(bleu.score).toBe(0);
            room.dispose();
            vi.useRealTimers();
        });

        it("le classement de fin d'émission range les équipes, pas leurs membres", async () => {
            const { room, thread, players } = teamRoom();
            room.formTeams(room.lobbyTeamsFor(Object.keys(players)));
            room.addTeamScore("team-bleu", 3);
            room.addTeamScore("team-rouge", 1);
            expect(thread.stepRunner.buildFinalRanking()).toEqual([
                { rank: 1, name: "team-bleu", score: 3 },
                { rank: 2, name: "team-rouge", score: 1 },
            ]);
            room.dispose();
        });

        it("une équipe est connectée tant qu'un de ses membres l'est", () => {
            const { room, thread, players } = teamRoom();
            room.formTeams(room.lobbyTeamsFor(Object.keys(players)));
            players.alice.connected = false;
            expect(thread.isActorConnected("team-rouge")).toBe(true);
            players.carol.connected = false;
            expect(thread.isActorConnected("team-rouge")).toBe(false);
            expect(thread.socketsOf("team-bleu").sort()).toEqual(["socket-bob", "socket-dave"]);
            room.dispose();
        });

        it("le Timer garde la réponse du joueur, pas de son équipe", () => {
            const { room, thread, players } = teamRoom();
            room.formTeams(room.lobbyTeamsFor(Object.keys(players)));
            const timer = { answer: vi.fn() };
            (thread as any).timer = timer;
            thread.answer("alice", 1);
            expect(timer.answer).toHaveBeenCalledWith("alice", 1);
            room.dispose();
        });

        it("la sélection d'un membre ne part qu'à ses coéquipiers, pendant la partie", async () => {
            const { room, thread } = teamRoom();
            expect(thread.teammateSockets("alice")).toEqual([]);
            await thread.start("alice");
            expect(thread.teammateSockets("alice")).toEqual(["socket-carol"]);
            room.dispose();
        });

        it("les jokers sont joués et buzzés au nom de l'équipe", () => {
            const { room, thread, players } = teamRoom();
            room.formTeams(room.lobbyTeamsFor(Object.keys(players)));
            const joker = { useJoker: vi.fn(), buzz: vi.fn() };
            (thread as any).joker = joker;
            thread.jokerUse("carol", "block", "team-bleu");
            thread.jokerBuzz("dave");
            expect(joker.useJoker).toHaveBeenCalledWith("team-rouge", "block", "team-bleu");
            expect(joker.buzz).toHaveBeenCalledWith("team-bleu");
            room.dispose();
        });

        it("sans équipes, chaque joueur reste son propre acteur", () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: four() });
            const thread = room.getThread();
            expect(thread.actorOf("alice")).toBe("alice");
            expect(thread.playingActors()).toEqual(["alice", "bob", "carol", "dave"]);
            expect(thread.teammateSockets("alice")).toEqual([]);
            room.dispose();
        });

        it("le présentateur n'est placé dans aucune équipe", () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: four(), withPresentator: true });
            room.setTeamCount("alice", 2);
            expect(room.lobbyTeams.assignments.alice).toBeUndefined();
            room.dispose();
        });
    });

    describe("formTeams", () => {
        it("accepte des équipes de toute taille et leur donne une couleur", () => {
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players: {} });
            room.formTeams([{ members: ["x", "y", "z"] }, { members: ["w"], name: "Les W" }]);
            const [a, b] = room.getTeams();
            expect(a).toMatchObject({ members: ["x", "y", "z"], color: "#ef4444", name: "x & y & z", score: 0 });
            expect(b).toMatchObject({ members: ["w"], color: "#3b82f6", name: "Les W" });
            room.dispose();
        });
    });

    describe("dissolveTeamsAfter", () => {
        it("dissout les équipes et remet les scores individuels à zéro", async () => {
            vi.useFakeTimers();
            const players = { alice: makePlayer("alice", "creator", 3), bob: makePlayer("bob", "player", 5) };
            const room = makeRoom({
                steps: [{ mode: "TEAM_FORMATION", teamSize: 2 }, { mode: "LIST", quizz: 1, dissolveTeamsAfter: true }],
                players,
            });
            const thread = room.getThread();

            await thread.start("alice"); // TEAM_FORMATION : forme l'équipe et avance, ne lance rien d'autre
            expect(room.getTeams()).toHaveLength(1);
            expect(thread.started).toBe(false); // il faut relancer explicitement l'étape suivante

            await thread.start("alice"); // lance réellement l'étape LIST (dissolveTeamsAfter)
            thread.answer("alice", 2);
            thread.answer("bob", 2);
            await vi.advanceTimersByTimeAsync(4000 + 10);

            expect(room.getTeams()).toHaveLength(0);
            expect(players.alice.score).toBe(0);
            expect(players.bob.score).toBe(0);
            room.dispose();
        });
    });

    describe("participants du duel", () => {
        it("prend les 2 membres de l'équipe en tête quand des équipes existent", async () => {
            // Même disposition que le test TEAM_FORMATION : classement décroissant
            // [alice,bob,carol,dave] -> équipes (alice,dave) puis (bob,carol),
            // formées dans cet ordre. `formTeams` initialise le score de CHAQUE
            // équipe à 0 (jamais recopié depuis le score individuel) : à égalité
            // 0-0 juste après TEAM_FORMATION, `resolveDuelParticipants` retient
            // la première équipe formée, (alice,dave) — comportement actuel
            // capturé tel quel, pas une propriété qu'on cherche à garantir.
            const players = {
                mj: makePlayer("mj", "creator"),
                alice: makePlayer("alice", "player", 30),
                bob: makePlayer("bob", "player", 20),
                carol: makePlayer("carol", "player", 10),
                dave: makePlayer("dave", "player", 0),
            };
            const room = makeRoom({
                steps: [{ mode: "TEAM_FORMATION", teamSize: 2 }, { mode: "DUEL", quizz: 1, duelTimePerPlayerMs: 1000 }],
                players,
                withPresentator: true,
            });
            const thread = room.getThread();
            await thread.start("mj"); // TEAM_FORMATION : forme les équipes et avance, ne lance rien d'autre
            await thread.start("mj"); // lance réellement l'étape DUEL

            const duelState = eventsOf("duel:state")[0]?.payload;
            expect(duelState).toBeDefined();
            const names = duelState.players.map((p: any) => p.name);
            expect(names.sort()).toEqual(["alice", "dave"]);
            room.dispose();
        });
    });

    describe("étape Grid dynamique (thème par joueur)", () => {
        it("construit la grille à partir des thèmes assignés dans le salon, pas d'un quizz de bibliothèque", async () => {
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({
                steps: [{ mode: "GRID", dynamicThemeStep: true, gridWidth: 2, gridHeight: 2, gridCellsPerTheme: 2 }],
                players,
            });
            const thread = room.getThread();

            const theme = (id: number, title: string) => ({ theme_id: id, title, questions: [1, 2, 3] });
            expect(thread.assignPlayerTheme("alice", "alice", 0, theme(10, "Cinéma"))).toBe(true);
            expect(thread.assignPlayerTheme("alice", "bob", 0, theme(20, "Histoire"))).toBe(true);

            await thread.start("alice");
            expect(thread.started).toBe(true);
            const memo = eventsOf("grid:memorize")[0];
            expect(memo).toBeDefined();
            expect(memo.payload.state.cells).toHaveLength(4);
            room.dispose();
        });
    });

    describe("permissions réservées au créateur", () => {
        it("assignPlayerTheme/eliminatePlayer/resetScores/setShowView refusent un non-créateur", async () => {
            const players = { alice: makePlayer("alice", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({ steps: [{ mode: "LIST", quizz: 1 }], players, withPresentator: true });
            const thread = room.getThread();

            expect(thread.assignPlayerTheme("bob", "alice", 0, { theme_id: 1, title: "x", questions: [] })).toBe(false);
            expect(thread.eliminatePlayer("bob", "alice")).toBe(false);
            expect(thread.resetScores("bob")).toBe(false);
            expect(thread.setShowView("bob", "results")).toBe(false);

            expect(thread.eliminatePlayer("alice", "bob")).toBe(true);
            expect(room.isEliminated("bob")).toBe(true);
            room.dispose();
        });
    });

    describe("dispatch vers le moteur actif", () => {
        it("sendStateTo/answer/refereeOverride atteignent le moteur LIST réellement construit", async () => {
            // "mj" présentateur+arbitre séparé (exclu de playingPlayerNames) :
            // bob est seul à jouer, donc sa réponse fait passer directement en
            // phase "reveal" (sans attendre un 2e joueur), où overrideAnswer agit.
            const players = { mj: makePlayer("mj", "creator"), bob: makePlayer("bob", "player") };
            const room = makeRoom({
                steps: [{ mode: "LIST", quizz: 2 }], // quizz 2 -> question FREE (nécessaire à overrideAnswer)
                players,
                withRef: true,
                withPresentator: true,
            });
            const thread = room.getThread();

            await thread.start("mj");
            thread.sendStateTo("bob");
            expect(eventsOf("list:state").some((e) => e.target === "socket-bob")).toBe(true);

            thread.answer("bob", "mauvaise réponse"); // incorrect
            expect(eventsOf("list:result")[0].payload.answers.find((a: any) => a.player === "bob").correct).toBe(false);

            thread.refereeOverride("mj", "bob", true);
            expect(eventsOf("list:result").at(-1)!.payload.answers.find((a: any) => a.player === "bob").correct).toBe(true);
            room.dispose();
        });
    });
});
