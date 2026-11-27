import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import NinePointsGame, { questionValue, type NinePointsConfig } from "./NinePointsGame";
import type { NinePointsState } from "../../../shared-types/ninePoints";

interface Emission {
    target: string;
    event: string;
    payload: any;
}

/** Faux io : enregistre les émissions au lieu de les envoyer. */
function makeIo() {
    const emissions: Emission[] = [];
    const io: any = {
        to: (target: string) => ({
            emit: (event: string, payload: any) => emissions.push({ target, event, payload }),
        }),
    };
    return { io, emissions };
}

/** 40 questions FREE dont la bonne réponse est "ok". */
const QUESTION_IDS = Array.from({ length: 40 }, (_, i) => i + 1);
const questions: Record<number, any> = Object.fromEntries(
    QUESTION_IDS.map((id) => [id, { question_id: id, mode: "FREE", title: `Question ${id}`, answers: ["ok"] }])
);
const loader = async (ids: number[]) => ids.map((i) => questions[i]).filter(Boolean);

const ANSWER_MS = 7000;
const OPEN_MS = 15000;
const REVEAL_MS = 4000;

describe("questionValue", () => {
    it("cycle 1-2-3 tant que personne n'est qualifié", () => {
        expect([0, 1, 2, 3, 4].map((i) => questionValue(i, 0, 4))).toEqual([1, 2, 3, 1, 2]);
    });

    it("vaut 2 dès un qualifié, 3 quand 2 joueurs en lice", () => {
        expect(questionValue(0, 1, 3)).toBe(2);
        expect(questionValue(0, 2, 2)).toBe(3);
    });
});

describe("NinePointsGame", () => {
    let io: any;
    let emissions: Emission[];
    let game: NinePointsGame;

    const eventsOf = (event: string) => emissions.filter((e) => e.event === event);
    const lastState = (): NinePointsState => eventsOf("ninePoints:state").at(-1)!.payload;
    const player = (name: string) => lastState().players.find((p) => p.name === name)!;

    const make = (overrides: Partial<NinePointsConfig> = {}) => {
        const g = new NinePointsGame("room1", io, { questions: QUESTION_IDS, qualifyCount: 3, ...overrides }, loader);
        g.setSocketIdResolver((name) => `socket-${name}`);
        return g;
    };

    /** Le joueur buzze, répond juste, puis on laisse passer la révélation. */
    const scores = (name: string) => {
        game.buzz(name);
        game.answer(name, "ok");
        vi.advanceTimersByTime(REVEAL_MS + 10);
    };

    beforeEach(() => {
        vi.useFakeTimers();
        ({ io, emissions } = makeIo());
        game = make();
    });

    afterEach(() => {
        game.dispose();
        vi.useRealTimers();
    });

    it("premier buzz gagne, le second est ignoré", async () => {
        await game.start(["A", "B", "C", "D"]);
        game.buzz("A");
        game.buzz("B");
        expect(lastState().phase).toBe("answering");
        expect(lastState().buzzer).toBe("A");
    });

    it("mauvaise réponse exclut le joueur et rouvre les buzzers", async () => {
        await game.start(["A", "B", "C", "D"]);
        game.buzz("A");
        game.answer("A", "faux");
        expect(lastState().phase).toBe("open");
        expect(lastState().lockedOut).toEqual(["A"]);
        expect(lastState().lastWrong).toEqual({ player: "A", given: "faux" });
        game.buzz("A");
        expect(lastState().phase).toBe("open");
    });

    it("7 s sans réponse comptent comme une erreur", async () => {
        await game.start(["A", "B", "C", "D"]);
        game.buzz("A");
        vi.advanceTimersByTime(ANSWER_MS + 10);
        expect(lastState().lockedOut).toEqual(["A"]);
        expect(lastState().phase).toBe("open");
    });

    it("15 s sans buzz → révélation sans gagnant", async () => {
        await game.start(["A", "B", "C", "D"]);
        vi.advanceTimersByTime(OPEN_MS + 10);
        const reveal = eventsOf("ninePoints:reveal")[0].payload;
        expect(reveal.winner).toBeNull();
        expect(reveal.question.answers).toEqual(["ok"]);
    });

    it("tous les joueurs en lice exclus → révélation immédiate", async () => {
        await game.start(["A", "B", "C", "D"]);
        for (const name of ["A", "B", "C", "D"]) {
            game.buzz(name);
            game.answer(name, "faux");
        }
        expect(eventsOf("ninePoints:reveal")).toHaveLength(1);
        expect(lastState().phase).toBe("reveal");
    });

    it("ignore la réponse d'un joueur qui n'a pas la main", async () => {
        await game.start(["A", "B", "C", "D"]);
        game.buzz("A");
        game.answer("B", "ok");
        expect(player("B").score).toBe(0);
        expect(lastState().buzzer).toBe("A");
    });

    it("bonne réponse : valeur du cycle 1-2-3 et question suivante", async () => {
        await game.start(["A", "B", "C", "D"]);
        expect(lastState().value).toBe(1);
        scores("A");
        expect(player("A").score).toBe(1);
        expect(lastState().index).toBe(1);
        expect(lastState().value).toBe(2);
        scores("A");
        expect(player("A").score).toBe(3);
    });

    it("qualification à 9 puis valeur 2, puis 3 à deux en lice", async () => {
        await game.start(["A", "B", "C", "D"]);
        for (let i = 0; i < 5; i++) scores("A"); // 1+2+3+1+2 = 9
        expect(player("A").qualifiedRank).toBe(1);
        expect(lastState().value).toBe(2);
        game.buzz("A");
        expect(lastState().phase).toBe("open");

        for (let i = 0; i < 5; i++) scores("B"); // 5 × 2 = 10
        expect(player("B").qualifiedRank).toBe(2);
        expect(lastState().value).toBe(3);
    });

    it("fin à qualifyCount qualifiés, classement dans l'ordre de qualification", async () => {
        await game.start(["A", "B", "C", "D"]);
        for (let i = 0; i < 5; i++) scores("A"); // 9
        for (let i = 0; i < 5; i++) scores("B"); // 10, plafonné à 9
        for (let i = 0; i < 3; i++) scores("C"); // 9
        const finished = eventsOf("ninePoints:finished")[0].payload;
        expect(finished.ranking.map((r: any) => r.name)).toEqual(["A", "B", "C", "D"]);
        expect(finished.ranking.map((r: any) => r.score)).toEqual([9, 9, 9, 0]);
        expect(lastState().phase).toBe("finished");
    });

    it("questions épuisées : comblement par points, égalité au premier arrivé", async () => {
        game = make({ questions: [1, 2, 3], qualifyCount: 2 });
        const onFinished = vi.fn();
        game.onFinished(onFinished);
        await game.start(["A", "B", "C"]);
        scores("A"); // 1
        scores("A"); // 3, atteint en premier
        scores("B"); // 3
        expect(onFinished).toHaveBeenCalledTimes(1);
        expect(onFinished.mock.calls[0][0].map((r: any) => r.name)).toEqual(["A", "B", "C"]);
    });

    it("mode présentateur : texte réservé au présentateur, verdict par hostJudge", async () => {
        game = make({ hosted: true, presentatorName: "host" });
        await game.start(["A", "B", "C", "D"]);
        const toRoom = eventsOf("ninePoints:question").find((e) => e.target === "room1")!.payload;
        const toHost = eventsOf("ninePoints:question").find((e) => e.target === "socket-host")!.payload;
        expect(toRoom.question).toBeUndefined();
        expect(toHost.question.title).toBe("Question 1");

        game.buzz("A");
        game.answer("A", "ok");
        expect(player("A").score).toBe(0);
        game.hostJudge("A", "correct", "A");
        expect(player("A").score).toBe(0);
        game.hostJudge("host", "correct", "A");
        expect(player("A").score).toBe(1);
    });

    it("mode présentateur : sans verdict, 7 s comptent comme une erreur", async () => {
        game = make({ hosted: true, presentatorName: "host" });
        await game.start(["A", "B", "C", "D"]);
        game.buzz("A");
        vi.advanceTimersByTime(ANSWER_MS + 10);
        expect(lastState().lockedOut).toEqual(["A"]);
    });

    it("l'état porte la question en cours sans la réponse (plateau monté en retard, reconnexion)", async () => {
        await game.start(["A", "B", "C", "D"]);
        emissions.length = 0;
        game.sendStateTo("B");
        const state = eventsOf("ninePoints:state")[0].payload;
        expect(state.question.title).toBe("Question 1");
        expect(state.question.answers).toBeUndefined();
    });

    it("mode présentateur : l'état n'a pas la question, renvoyée complète au présentateur", async () => {
        game = make({ hosted: true, presentatorName: "host" });
        await game.start(["A", "B", "C", "D"]);
        expect(lastState().question).toBeUndefined();
        emissions.length = 0;
        game.sendStateTo("host");
        const toHost = eventsOf("ninePoints:question").find((e) => e.target === "socket-host")!.payload;
        expect(toHost.question.answers).toEqual(["ok"]);
    });

    it("mode présentateur : un verdict visant un autre joueur que celui qui a la main est ignoré", async () => {
        game = make({ hosted: true, presentatorName: "host" });
        await game.start(["A", "B", "C", "D"]);
        game.buzz("A");
        vi.advanceTimersByTime(ANSWER_MS + 10); // A compté faux, buzzers rouverts
        game.buzz("B");
        game.hostJudge("host", "correct", "A"); // clic tardif destiné à A
        expect(player("B").score).toBe(0);
        expect(lastState().buzzer).toBe("B");
        game.hostJudge("host", "correct", "B");
        expect(player("B").score).toBe(1);
    });

    it("termine dès que les joueurs encore en lice suffisent à remplir les places", async () => {
        game = make({ qualifyCount: 3 });
        const onFinished = vi.fn();
        game.onFinished(onFinished);
        await game.start(["A", "B", "C"]);
        expect(onFinished).toHaveBeenCalledTimes(1);
        expect(eventsOf("ninePoints:question")).toHaveLength(0);
    });

    it("refuse de démarrer sans question exploitable (QCM filtré)", async () => {
        game = new NinePointsGame("room1", io, { questions: [99], qualifyCount: 1 }, async () => [
            { question_id: 99, mode: "QCM", title: "q", answer: 1 },
        ]);
        await game.start(["A"]);
        expect(eventsOf("ninePoints:error")[0].payload.message).toContain("Aucune question");
    });
});
