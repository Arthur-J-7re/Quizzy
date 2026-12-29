import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import BrGame, { REFEREE_REVIEW_MS, type BrConfig } from "./BrGame";
import type { BrState } from "../../../shared-types/br";

interface Emission {
    target: string;
    event: string;
    payload: any;
}

function makeIo() {
    const emissions: Emission[] = [];
    const io: any = {
        to: (target: string) => ({
            emit: (event: string, payload: any) => emissions.push({ target, event, payload }),
        }),
    };
    return { io, emissions };
}

const QUESTION_IDS = [1, 2, 3, 4, 5];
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

function makeDrawer(pool: number[] = QUESTION_IDS) {
    return async (excludedIds: number[]) => {
        const nextId = pool.find((id) => !excludedIds.includes(id));
        return nextId ? questions[nextId] : null;
    };
}

const config: BrConfig = {
    numberOfLife: 2,
    answerDurationMs: 3000,
};

describe("BrGame", () => {
    let io: any;
    let emissions: Emission[];
    let game: BrGame;

    const eventsOf = (event: string) => emissions.filter((e) => e.event === event);
    const lastState = (): BrState => {
        const states = eventsOf("br:state");
        return states[states.length - 1].payload;
    };

    beforeEach(() => {
        ({ io, emissions } = makeIo());
        game = new BrGame("room1", io, config, makeDrawer());
        game.setSocketIdResolver((name) => `socket-${name}`);
    });

    afterEach(() => {
        game.dispose();
        vi.useRealTimers();
    });

    it("refuse de démarrer sans joueur", async () => {
        await game.start([]);
        expect(eventsOf("br:error")[0].payload.message).toContain("au moins un joueur");
    });

    it("une mauvaise réponse coûte une vie, une bonne n'en coûte aucune", async () => {
        await game.start(["alice", "bob"]);
        game.answer("alice", 2); // correct
        game.answer("bob", 4); // incorrect

        const result = eventsOf("br:result")[0].payload;
        expect(result.answers.find((a: any) => a.player === "alice").livesLost).toBe(0);
        expect(result.answers.find((a: any) => a.player === "bob").livesLost).toBe(1);
        expect(lastState().players.find((p) => p.name === "bob")!.lives).toBe(1);
        expect(lastState().players.find((p) => p.name === "bob")!.alive).toBe(true);
    });

    it("élimine un joueur tombé à 0 vie et il ne répond plus aux manches suivantes", async () => {
        vi.useFakeTimers();
        await game.start(["alice", "bob"]);
        game.answer("alice", 2);
        game.answer("bob", 4); // bob: 2 -> 1 vie
        await vi.advanceTimersByTimeAsync(4000 + 10);

        game.answer("alice", 2);
        game.answer("bob", 4); // bob: 1 -> 0 vie, éliminé
        const result = eventsOf("br:result")[1].payload;
        expect(result.eliminated).toEqual(["bob"]);
        expect(lastState().players.find((p) => p.name === "bob")!.alive).toBe(false);
    });

    it("termine dès qu'il reste un seul survivant, classement en fonction de l'ordre d'élimination", async () => {
        vi.useFakeTimers();
        await game.start(["alice", "bob"]);
        // 2 mauvaises réponses de suite éliminent bob (2 vies).
        game.answer("alice", 2);
        game.answer("bob", 4);
        await vi.advanceTimersByTimeAsync(4000 + 10);
        game.answer("alice", 2);
        game.answer("bob", 4);

        const finished = eventsOf("br:finished").at(-1)!.payload;
        expect(finished.ranking[0].name).toBe("alice");
        expect(finished.ranking[0].score).toBe(1);
        expect(finished.ranking[1].name).toBe("bob");
        expect(finished.ranking[1].score).toBe(0);
        expect(lastState().phase).toBe("finished");
    });

    it("mode présentateur : n'avance qu'à l'appel de hostAdvance", async () => {
        const hostedConfig: BrConfig = { ...config, hosted: true, presentatorName: "mj" };
        const hostedGame = new BrGame("room1", io, hostedConfig, makeDrawer());
        hostedGame.setSocketIdResolver((name) => `socket-${name}`);

        await hostedGame.start(["alice", "bob"]);
        hostedGame.answer("alice", 2);
        hostedGame.answer("bob", 2);
        expect(eventsOf("br:question")).toHaveLength(1);

        hostedGame.hostAdvance("mj");
        await Promise.resolve();
        await Promise.resolve();
        expect(eventsOf("br:question")).toHaveLength(2);
        hostedGame.dispose();
    });

    describe("arbitre : panneau de correction", () => {
        const free = { question_id: 1, mode: "FREE", title: "Q1", answers: ["paris"] };
        const lives = (name: string) => lastState().players.find((p) => p.name === name)!.lives;
        const startRef = async (question: any, numberOfLife = 2) => {
            vi.useFakeTimers();
            game.dispose();
            game = new BrGame("room1", io, { numberOfLife, answerDurationMs: 3000, hasReferee: true, refereeName: "ref" }, async () => question);
            game.setSocketIdResolver((name) => `socket-${name}`);
            await game.start(["alice", "bob"]);
        };

        it("montre les verdicts du serveur à tous, sans toucher aux vies avant la validation", async () => {
            await startRef(free);
            game.answer("alice", "lyon");
            game.answer("bob", "paris");
            expect(eventsOf("br:review")[0]).toMatchObject({
                target: "room1",
                payload: { question: { answers: ["paris"] }, answers: [{ player: "alice", given: "lyon", correct: false }, { player: "bob", correct: true }] },
            });
            expect(eventsOf("br:result")).toHaveLength(0);
            expect(lastState().phase).toBe("review");
            expect(lives("alice")).toBe(2);
            game.validateReview();
            expect(eventsOf("br:result")).toHaveLength(1);
            expect(lives("alice")).toBe(1);
            game.validateReview();
            expect(lives("alice")).toBe(1);
        });

        it("arbitre déconnecté : pas de panneau, résultat direct", async () => {
            vi.useFakeTimers();
            game.dispose();
            game = new BrGame("room1", io, { numberOfLife: 2, answerDurationMs: 3000, hasReferee: true, refereeName: "ref", isRefereeConnected: () => false }, async () => free);
            await game.start(["alice", "bob"]);
            game.answer("alice", "lyon");
            game.answer("bob", "paris");
            expect(eventsOf("br:review")).toHaveLength(0);
            expect(lives("alice")).toBe(1);
        });

        it("applique les corrections dans les deux sens, y compris une élimination décisive", async () => {
            await startRef(free, 1);
            game.answer("alice", "lyon");
            game.answer("bob", "paris");
            game.overrideAnswer("alice", true);
            expect(eventsOf("br:review").at(-1)!.payload.answers[0].correct).toBe(true);
            game.overrideAnswer("bob", false);
            game.validateReview();
            expect(eventsOf("br:result")[0].payload.eliminated).toEqual(["bob"]);
            game.overrideAnswer("bob", true);
            expect(lives("bob")).toBe(0);
        });

        it("sans validation, applique les verdicts du serveur au bout du délai", async () => {
            await startRef(free);
            game.answer("alice", "lyon");
            game.answer("bob", "paris");
            await vi.advanceTimersByTimeAsync(REFEREE_REVIEW_MS - 1);
            expect(eventsOf("br:result")).toHaveLength(0);
            await vi.advanceTimersByTimeAsync(1);
            expect(lives("alice")).toBe(1);
        });

        it("pas de correction pour un QCM, ni si personne n'a répondu ; renvoyée à la reconnexion", async () => {
            await startRef(questions[1]);
            game.answer("alice", 1);
            game.answer("bob", 2);
            expect(eventsOf("br:review")).toHaveLength(0);
            expect(eventsOf("br:result")).toHaveLength(1);
            emissions.length = 0;
            await startRef(free);
            await vi.advanceTimersByTimeAsync(4000);
            expect(eventsOf("br:review")).toHaveLength(0);
            await startRef(free);
            game.answer("alice", "lyon");
            await vi.advanceTimersByTimeAsync(4000);
            game.sendStateTo("bob");
            expect(eventsOf("br:review").at(-1)).toMatchObject({ target: "socket-bob", payload: { answers: [{ player: "alice" }, { player: "bob", given: null }] } });
        });
    });
});
