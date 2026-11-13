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

const questions: Record<number, any> = {
    1: {
        question_id: 1,
        mode: "FACE_A_FACE",
        title: "Portrait interne",
        clues: ["indice difficile", "indice 2", "indice 3", "indice facile"],
        answers: ["napoleon"],
    },
    2: {
        question_id: 2,
        mode: "FACE_A_FACE",
        title: "Portrait interne 2",
        clues: ["a1", "a2", "a3", "a4"],
        answers: ["zola"],
    },
};

const baseConfig: FaceAFaceDuelConfig = {
    questions: [1, 2],
    timePerPlayerMs: 600000,
    clueDurationMs: 12000,
};

describe("FaceAFaceDuelGame", () => {
    let io: any;
    let emissions: Emission[];
    let game: FaceAFaceDuelGame;

    const eventsOf = (event: string) => emissions.filter((e) => e.event === event);
    const lastState = (): DuelState => eventsOf("duel:state").at(-1)!.payload;
    const lastQuestion = () => eventsOf("duel:question").at(-1)!.payload;

    beforeEach(() => {
        vi.useFakeTimers();
        ({ io, emissions } = makeIo());
        game = new FaceAFaceDuelGame("room1", io, baseConfig, async (ids) =>
            ids.map((i) => questions[i]).filter(Boolean)
        );
        game.setSocketIdResolver((name) => `socket-${name}`);
    });

    afterEach(() => {
        game.dispose();
        vi.useRealTimers();
    });

    it("révèle l'indice 1 au démarrage, sans texte de futurs indices", async () => {
        await game.start(["alice", "bob"]);
        expect(lastQuestion().clue).toBe("indice difficile");
        expect(lastQuestion().clueIndex).toBe(0);
        expect(lastQuestion().cluesTotal).toBe(4);
        expect(lastState().cluesRevealed).toBe(1);
    });

    it("révèle l'indice suivant après 12s sans bonne réponse", async () => {
        await game.start(["alice", "bob"]);
        vi.advanceTimersByTime(12000);
        expect(lastQuestion().clue).toBe("indice 2");
        expect(lastState().cluesRevealed).toBe(2);
    });

    it("une mauvaise réponse révèle l'indice suivant immédiatement, sans attendre les 12s", async () => {
        await game.start(["alice", "bob"]);
        game.answer("alice", "faux");
        expect(lastQuestion().clue).toBe("indice 2");
        expect(lastState().cluesRevealed).toBe(2);
    });

    it("bonne réponse dès le 1er indice : 4 points, la main passe à l'adversaire", async () => {
        await game.start(["alice", "bob"]);
        game.answer("alice", "napoleon");

        const result = eventsOf("duel:result")[0].payload;
        expect(result.correct).toBe(true);
        expect(result.points).toBe(4);
        expect(result.nextActivePlayer).toBe("bob");
        // Question suivante : bob a la main.
        expect(lastState().activePlayer).toBe("bob");
    });

    it("bonne réponse après 2 indices révélés : 3 points", async () => {
        await game.start(["alice", "bob"]);
        game.answer("alice", "faux"); // -> indice 2
        game.answer("alice", "napoleon");

        const results = eventsOf("duel:result");
        expect(results[0].payload.points).toBe(3);
    });

    it("épuise les 4 indices sans bonne réponse : 0 point, la main reste au même joueur", async () => {
        await game.start(["alice", "bob"]);
        vi.advanceTimersByTime(12000); // indice 2
        vi.advanceTimersByTime(12000); // indice 3
        vi.advanceTimersByTime(12000); // indice 4
        vi.advanceTimersByTime(12000); // épuisé -> question suivante

        const result = eventsOf("duel:result")[0].payload;
        expect(result.correct).toBe(false);
        expect(result.points).toBe(0);
        expect(result.nextActivePlayer).toBe("alice"); // inchangé
        expect(lastState().activePlayer).toBe("alice");
    });

    it("mode hébergé : seul le présentateur reçoit le texte de l'indice, hostJudge tranche", async () => {
        const hostedConfig: FaceAFaceDuelConfig = { ...baseConfig, hosted: true, presentatorName: "mj" };
        const hostedGame = new FaceAFaceDuelGame("room1", io, hostedConfig, async (ids) =>
            ids.map((i) => questions[i]).filter(Boolean)
        );
        hostedGame.setSocketIdResolver((name) => `socket-${name}`);

        await hostedGame.start(["alice", "bob"]);

        const roomQuestion = eventsOf("duel:question").at(-1)!.payload;
        expect(roomQuestion.clue).toBeUndefined();
        expect(roomQuestion.clueIndex).toBe(0);

        const hostQuestion = eventsOf("duel:hostQuestion").at(-1)!.payload;
        expect(hostQuestion.clue).toBe("indice difficile");

        hostedGame.answer("alice", "quelque chose dit à voix haute"); // ignoré : hosted=true
        expect(eventsOf("duel:result")).toHaveLength(0);

        hostedGame.hostJudge("mj", "correct");
        const result = eventsOf("duel:result")[0].payload;
        expect(result.correct).toBe(true);
        expect(result.points).toBe(4);
        hostedGame.dispose();
    });

    it("le classement final porte les points réellement gagnés, jamais un simple flag victoire (1) comme le Duel classique", async () => {
        // Une seule question : la répondre y met fin au duel (plus rien à poser).
        const singleQuestionConfig: FaceAFaceDuelConfig = { ...baseConfig, questions: [1] };
        const game2 = new FaceAFaceDuelGame("room1", io, singleQuestionConfig, async (ids) =>
            ids.map((i) => questions[i]).filter(Boolean)
        );
        game2.setSocketIdResolver((name) => `socket-${name}`);

        await game2.start(["alice", "bob"]);
        game2.answer("alice", "napoleon"); // bonne réponse dès l'indice 1 : 4 points

        const finished = eventsOf("duel:finished").at(-1)!.payload;
        const alice = finished.ranking.find((r: any) => r.name === "alice");
        const bob = finished.ranking.find((r: any) => r.name === "bob");
        expect(alice.score).toBe(4); // pas 1 : le vrai score, pas un flag victoire
        expect(alice.rank).toBe(1);
        expect(bob.score).toBe(0);
        game2.dispose();
    });
});
