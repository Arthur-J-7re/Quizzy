import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import JokerGame, { type JokerConfig } from "./JokerGame";
import { JOKER_ANSWER_MS, JOKER_PHASE_MS, JOKER_QCM_MS, JOKER_REVEAL_MS, type JokerState } from "../../../shared-types/joker";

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

/** 1-4 : QCM (bonne réponse 2), 5-6 : FREE (bonne réponse "ok"). */
const questions: Record<number, any> = {
    ...Object.fromEntries([1, 2, 3, 4].map((id) => [id, { question_id: id, mode: "QCM", title: `QCM ${id}`, tags: [`Thème ${id}`], answer: 2 }])),
    ...Object.fromEntries([5, 6].map((id) => [id, { question_id: id, mode: "FREE", title: `Libre ${id}`, tags: [], answers: ["ok"] }])),
};
const loader = async (ids: number[]) => ids.map((i) => questions[i]).filter(Boolean);

describe("JokerGame", () => {
    let io: any;
    let emissions: Emission[];
    let game: JokerGame;

    const eventsOf = (event: string) => emissions.filter((e) => e.event === event);
    /** Dernier état reçu par `name` (diffusion au salon ou envoi personnel). */
    const stateFor = (name: string): JokerState =>
        emissions.filter((e) => e.event === "joker:state" && (e.target === "room1" || e.target === `socket-${name}`)).at(-1)!.payload;
    const state = (): JokerState => emissions.filter((e) => e.event === "joker:state" && e.target === "room1").at(-1)!.payload;
    const player = (name: string) => state().players.find((p) => p.name === name)!;
    const lastReveal = () => Object.fromEntries(eventsOf("joker:reveal").at(-1)!.payload.results.map((r: any) => [r.name, r]));

    const make = async (overrides: Partial<JokerConfig> = {}, players = ["A", "B", "C"]) => {
        game = new JokerGame("room1", io, { questions: [1, 2, 3, 4, 5, 6], choiceCount: 4, random: () => 0.99, ...overrides }, loader);
        game.setSocketIdResolver((name) => `socket-${name}`);
        await game.start(players);
    };
    /** Question entière sans réponse ni joker : phase joker, chrono, reveal. */
    const skipQuestion = (round: 1 | 2 | 3) => {
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        vi.advanceTimersByTime(round === 3 ? 15000 : JOKER_QCM_MS);
        vi.advanceTimersByTime(JOKER_REVEAL_MS);
    };

    beforeEach(() => {
        vi.useFakeTimers();
        ({ io, emissions } = makeIo());
    });

    afterEach(() => {
        game?.dispose();
        vi.useRealTimers();
    });

    it("refuse de démarrer avec un seul joueur", async () => {
        await make({}, ["A"]);
        expect(eventsOf("joker:error").at(-1)!.payload).toEqual({ message: "Il faut au moins 2 joueurs pour Joker en folie." });
        expect(eventsOf("joker:state")).toHaveLength(0);
    });

    it("phase joker : tag affiché sans la question pendant 8 s, puis manche 1", async () => {
        await make();
        expect(state()).toMatchObject({ phase: "joker", round: 1, index: 0, total: 6, tag: "Thème 1" });
        expect(state().question).toBeUndefined();
        expect(player("A").hand).toEqual({ block: 1, steal: 1, x2: 1 });
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        expect(state()).toMatchObject({ phase: "question", round: 1 });
        expect(state().question).toMatchObject({ question_id: 1 });
        expect((state().question as any).answer).toBeUndefined();
    });

    it("un seul joker par joueur et par question, jamais un joker absent de la main ni sur soi-même", async () => {
        await make();
        game.useJoker("A", "x2");
        game.useJoker("A", "block", "B");
        expect(stateFor("A").myPlay).toEqual({ player: "A", joker: "x2" });
        game.useJoker("B", "block", "B");
        expect(stateFor("B").myPlay).toBeUndefined();
        expect(state().plays).toEqual([]);
        skipQuestion(1);
        // x2 consommé à la question 1 : plus dans la main
        expect(player("A").hand.x2).toBe(0);
        game.useJoker("A", "x2");
        expect(stateFor("A").myPlay).toBeUndefined();
    });

    it("un seul steal par question : le second est refusé, le joueur peut jouer autre chose", async () => {
        await make();
        game.useJoker("A", "steal", "B");
        game.useJoker("C", "steal", "B");
        expect(stateFor("C").myPlay).toBeUndefined();
        expect(state().stealTaken).toBe(true);
        game.useJoker("C", "x2");
        expect(stateFor("C").myPlay).toEqual({ player: "C", joker: "x2" });
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        expect(player("C").hand).toEqual({ block: 1, steal: 1, x2: 1 });
        expect(state().plays).toEqual([{ player: "A", joker: "steal", target: "B" }, { player: "C", joker: "x2" }]);
    });

    it("manche 1 : +1 par bonne réponse, reveal dès que tout le monde a répondu", async () => {
        await make();
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        game.answer("A", 2);
        game.answer("B", 4);
        game.answer("C", 2);
        expect(lastReveal()).toMatchObject({ A: { total: 1 }, B: { total: 0 }, C: { total: 1 } });
        expect(player("A").score).toBe(1);
    });

    it("manche 2 : 3-2-1 dans l'ordre d'arrivée, −1 pour une mauvaise réponse", async () => {
        await make();
        skipQuestion(1);
        skipQuestion(1);
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        expect(state().round).toBe(2);
        game.answer("B", 2);
        game.answer("C", 4);
        game.answer("A", 2);
        expect(lastReveal()).toMatchObject({ B: { total: 3 }, A: { total: 2 }, C: { total: -1 } });
    });

    it("block : la cible ne répond pas et son joker lui est rendu", async () => {
        await make();
        game.useJoker("B", "x2");
        game.useJoker("A", "block", "B");
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        expect(player("B")).toMatchObject({ blocked: true, hand: { x2: 1 } });
        game.answer("B", 2);
        expect(player("B").answered).toBe(false);
        game.answer("A", 2);
        game.answer("C", 2);
        expect(lastReveal().B).toMatchObject({ total: 0, cancelled: "x2" });
        expect(player("A").hand.block).toBe(0);
    });

    it("manche 3 : exclusion après erreur, −1 au délai dépassé, +4 et reveal à la bonne réponse", async () => {
        await make();
        for (const round of [1, 1, 2, 2] as const) skipQuestion(round);
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        expect(state()).toMatchObject({ round: 3, phase: "question" });
        game.buzz("B");
        game.buzz("A");
        expect(state()).toMatchObject({ phase: "answering", buzzer: "B" });
        game.answer("B", "faux");
        expect(state()).toMatchObject({ phase: "question", lockedOut: ["B"] });
        game.buzz("B");
        expect(state().buzzer).toBeNull();
        game.buzz("A");
        vi.advanceTimersByTime(JOKER_ANSWER_MS);
        expect(state().lockedOut).toEqual(["B", "A"]);
        game.buzz("C");
        game.answer("C", "ok");
        expect(lastReveal()).toMatchObject({ A: { total: -1 }, B: { total: -1 }, C: { total: 4 } });
    });

    it("manche 3 : reveal immédiat quand tout le monde est exclu", async () => {
        await make();
        for (const round of [1, 1, 2, 2] as const) skipQuestion(round);
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        for (const name of ["A", "B", "C"]) {
            game.buzz(name);
            game.answer(name, "faux");
        }
        expect(state().phase).toBe("reveal");
    });

    it("recharge après la 5e question : les derniers ex æquo reçoivent un joker au hasard", async () => {
        await make();
        for (const round of [1, 1, 2, 2] as const) skipQuestion(round);
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        game.buzz("A");
        game.answer("A", "ok");
        // random = 0.99 → x2
        expect(player("A").hand.x2).toBe(1);
        expect(player("B").hand.x2).toBe(2);
        expect(player("C").hand.x2).toBe(2);
    });

    it("fin de partie : classement par score, égalité = même rang", async () => {
        await make();
        const finished = vi.fn();
        game.onFinished(finished);
        vi.advanceTimersByTime(JOKER_PHASE_MS);
        game.answer("A", 2);
        game.answer("B", 2);
        game.answer("C", 4);
        vi.advanceTimersByTime(JOKER_REVEAL_MS);
        for (const round of [1, 2, 2, 3, 3] as const) skipQuestion(round);
        const ranking = [
            { rank: 1, name: "A", score: 1 },
            { rank: 1, name: "B", score: 1 },
            { rank: 3, name: "C", score: 0 },
        ];
        expect(finished).toHaveBeenCalledWith(ranking);
        expect(eventsOf("joker:finished").at(-1)!.payload).toEqual({ ranking });
    });
});
