import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import FaceAFaceDuelGame, { type FaceAFaceDuelConfig } from "./FaceAFaceDuelGame";
import type { DuelState } from "../../../shared-types/duel";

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

const question = (id: number) => ({
    question_id: id,
    mode: "FACE_A_FACE",
    title: `Portrait ${id}`,
    tags: [`Thème ${id}`],
    clues: [`q${id} indice 1`, `q${id} indice 2`, `q${id} indice 3`, `q${id} indice 4`],
    answers: [`rep${id}`],
});
const questions: Record<number, any> = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, question(i)]));

describe("FaceAFaceDuelGame", () => {
    let io: any;
    let emissions: Emission[];
    let game: FaceAFaceDuelGame;

    const eventsOf = (event: string) => emissions.filter((e) => e.event === event);
    const state = (): DuelState => eventsOf("duel:state").at(-1)!.payload;
    const faf = () => state().faceAFace!;
    const buzzAnswer = (who: string, given: string) => {
        game.buzz(who);
        game.answer(who, given);
    };

    const make = async (config: Partial<FaceAFaceDuelConfig> = {}) => {
        game = new FaceAFaceDuelGame(
            "room1",
            io,
            { questions: [1, 2, 3, 4, 5, 6, 7, 8], timePerPlayerMs: 0, ...config },
            async (ids) => ids.map((i) => questions[i]).filter(Boolean)
        );
        game.setSocketIdResolver((name) => `socket-${name}`);
        await game.start(["alice", "bob"]);
    };

    beforeEach(() => {
        vi.useFakeTimers();
        ({ io, emissions } = makeIo());
    });

    afterEach(() => {
        game?.dispose();
        vi.useRealTimers();
    });

    it("commence par montrer le thème au 1er joueur, sans lancer la jauge", async () => {
        await make();
        expect(faf()).toMatchObject({ stage: "choice", chooser: "alice", theme: "Thème 1", hand: null, scores: { alice: 0, bob: 0 }, target: 13 });
        vi.advanceTimersByTime(30000);
        expect(faf().stage).toBe("choice");
    });

    it("seul le joueur qui choisit peut prendre ou laisser la main", async () => {
        await make();
        game.choose("bob", true);
        expect(faf().stage).toBe("choice");
        game.choose("alice", false);
        expect(faf()).toMatchObject({ stage: "clues", hand: "bob", tier: 0, clues: ["q1 indice 1"] });
    });

    it("change de main à chaque palier tant qu'il n'y a pas eu de changement par erreur", async () => {
        await make();
        game.choose("alice", true);
        vi.advanceTimersByTime(5000);
        expect(faf()).toMatchObject({ tier: 1, hand: "bob", clues: ["q1 indice 1", "q1 indice 2"] });
        vi.advanceTimersByTime(5000);
        expect(faf()).toMatchObject({ tier: 2, hand: "alice" });
        vi.advanceTimersByTime(5000);
        expect(faf()).toMatchObject({ tier: 3, hand: "bob" });
    });

    it("une erreur passe la main sans changer de palier, et compte comme le changement du palier suivant", async () => {
        await make();
        game.choose("alice", true);
        vi.advanceTimersByTime(2000);
        buzzAnswer("alice", "faux");
        expect(faf()).toMatchObject({ tier: 0, hand: "bob", clues: ["q1 indice 1"] });
        // à 5 s : déjà 1 changement → pas de changement de main
        vi.advanceTimersByTime(3000);
        expect(faf()).toMatchObject({ tier: 1, hand: "bob" });
        // à 10 s : 1 changement → on change
        vi.advanceTimersByTime(5000);
        expect(faf()).toMatchObject({ tier: 2, hand: "alice" });
    });

    it("le joueur sans la main ne peut pas répondre", async () => {
        await make();
        game.choose("alice", true);
        buzzAnswer("bob", "rep1");
        expect(faf().scores.bob).toBe(0);
        expect(faf().stage).toBe("clues");
    });

    it("une bonne réponse rapporte les points du palier, puis l'autre joueur voit le thème suivant", async () => {
        await make();
        game.choose("alice", true);
        vi.advanceTimersByTime(5000); // palier 2 (3 pts), main à bob
        buzzAnswer("bob", "rep1");
        expect(eventsOf("duel:result").at(-1)!.payload).toMatchObject({ player: "bob", correct: true, points: 3, answer: "rep1" });
        expect(faf()).toMatchObject({ stage: "choice", chooser: "bob", theme: "Thème 2", scores: { alice: 0, bob: 3 } });
    });

    it("20 s sans bonne réponse : 0 point, question suivante", async () => {
        await make();
        game.choose("alice", true);
        vi.advanceTimersByTime(20000);
        expect(eventsOf("duel:result").at(-1)!.payload).toMatchObject({ correct: false, points: 0, answer: "rep1" });
        expect(faf()).toMatchObject({ stage: "choice", chooser: "bob", scores: { alice: 0, bob: 0 } });
    });

    it("le premier à 13 points gagne", async () => {
        await make();
        const finished = vi.fn();
        game.onFinished(finished);
        // alice répond au 1er indice (4 pts) à chaque question : 4, 8, 12, 16
        for (let i = 0; i < 4; i++) {
            game.choose(faf().chooser, faf().chooser === "alice");
            buzzAnswer("alice", `rep${i + 1}`);
        }
        expect(finished).toHaveBeenCalledWith([
            { rank: 1, name: "alice", score: 16 },
            { rank: 2, name: "bob", score: 0 },
        ]);
    });

    it("questions épuisées : meilleur score, et à égalité le dernier à avoir marqué", async () => {
        await make({ questions: [1, 2] });
        const finished = vi.fn();
        game.onFinished(finished);
        game.choose("alice", true);
        buzzAnswer("alice", "rep1"); // alice 4
        game.choose("bob", true);
        buzzAnswer("bob", "rep2"); // bob 4, dernier à marquer
        expect(finished).toHaveBeenCalledWith([
            { rank: 1, name: "bob", score: 4 },
            { rank: 2, name: "alice", score: 4 },
        ]);
    });

    it("sans buzz, la réponse est ignorée ; après le buzz, la jauge s'arrête et 3 s sans réponse valent une erreur", async () => {
        await make();
        game.choose("alice", true);
        game.answer("alice", "rep1");
        expect(faf()).toMatchObject({ stage: "clues", scores: { alice: 0 }, answerMs: 3000 });
        vi.advanceTimersByTime(2000);
        game.buzz("alice");
        expect(faf().stage).toBe("buzzed");
        vi.advanceTimersByTime(2900);
        expect(faf()).toMatchObject({ stage: "buzzed", tier: 0, hand: "alice" });
        vi.advanceTimersByTime(100);
        expect(faf()).toMatchObject({ stage: "clues", tier: 0, hand: "bob" });
        // la jauge reprend : palier 2 à 5 s cumulées, main conservée (déjà 1 changement)
        vi.advanceTimersByTime(3000);
        expect(faf()).toMatchObject({ tier: 1, hand: "bob" });
    });

    describe("mode hébergé", () => {
        beforeEach(async () => {
            await make({ hosted: true, presentatorName: "host" });
        });

        it("les indices ne vont qu'au présentateur, avec la réponse attendue", () => {
            game.choose("alice", true);
            expect(faf().clues).toEqual([]);
            const host = eventsOf("duel:hostQuestion").at(-1)!;
            expect(host.target).toBe("socket-host");
            expect(host.payload).toMatchObject({ clue: "q1 indice 1", clueIndex: 0, activePlayer: "alice", answers: ["rep1"] });
        });

        it("le buzz arrête la jauge, le verdict du présentateur tranche", () => {
            game.choose("alice", true);
            vi.advanceTimersByTime(2000);
            game.buzz("bob");
            expect(faf().stage).toBe("clues");
            game.buzz("alice");
            expect(faf().stage).toBe("buzzed");
            vi.advanceTimersByTime(10000);
            expect(faf().tier).toBe(0);
            game.hostJudge("bob", "wrong");
            expect(faf().stage).toBe("buzzed");
            game.hostJudge("host", "wrong");
            expect(faf()).toMatchObject({ stage: "clues", hand: "bob", tier: 0 });
            vi.advanceTimersByTime(3000);
            expect(faf()).toMatchObject({ tier: 1, hand: "bob" });
            game.buzz("bob");
            game.hostJudge("host", "correct");
            expect(faf().scores.bob).toBe(3);
        });

        it("la réponse tapée par un joueur est ignorée", () => {
            game.choose("alice", true);
            game.answer("alice", "rep1");
            expect(faf().scores.alice).toBe(0);
        });
    });
});
