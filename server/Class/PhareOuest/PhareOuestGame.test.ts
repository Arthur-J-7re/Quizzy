import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import PhareOuestGame from "./PhareOuestGame";
import { ANSWER_GRACE_MS } from "../PhaseTimerEngine";
import { DEFAULT_PHARE_OUEST_SETTINGS, PHARE_OUEST_REVEAL_MS, type PhareOuestSettings } from "../../../shared-types/phareOuest";

interface Emission { target: string; event: string; payload: any }

function makeIo() {
    const emissions: Emission[] = [];
    const io: any = { to: (target: string) => ({ emit: (event: string, payload: any) => emissions.push({ target, event, payload }) }) };
    return { io, emissions };
}

const question = (id: number) => ({
    question_id: id, mode: "QCM", title: `Question ${id}`,
    choices: { ans1: "a", ans2: "b", ans3: "c", ans4: "d" }, answer: 2,
});
const drawer = (count = 50) => async (excluded: number[]) => {
    for (let id = 1; id <= count; id++) if (!excluded.includes(id)) return question(id);
    return null;
};

const settings: PhareOuestSettings = { ...DEFAULT_PHARE_OUEST_SETTINGS, answerMs: 10_000 };
const GOOD = 2;
const BAD = 4;

describe("PhareOuestGame", () => {
    let io: any;
    let emissions: Emission[];
    let game: PhareOuestGame;
    const eventsOf = (event: string) => emissions.filter((e) => e.event === event).map((e) => e.payload);
    const results = () => eventsOf("phareouest:result");
    const make = (s = settings, draw = drawer()) => {
        game = new PhareOuestGame("room1", io, s, draw);
        game.setSocketIdResolver((n) => `socket-${n}`);
    };

    beforeEach(() => {
        vi.useFakeTimers();
        ({ io, emissions } = makeIo());
        make();
    });
    afterEach(() => {
        game.dispose();
        vi.useRealTimers();
    });

    it("diffuse la question sans sa réponse", async () => {
        await game.start(["A", "B"]);
        const q = eventsOf("phareouest:question")[0];
        expect(q.durationMs).toBe(10_000);
        expect(q.question.answer).toBeUndefined();
    });

    it("résout dès que tous les vivants ont répondu", async () => {
        await game.start(["A", "B"]);
        game.answer("A", { answer: GOOD, action: { kind: "point" } });
        expect(results()).toHaveLength(0);
        game.answer("B", { answer: GOOD, action: { kind: "protect" } });
        const r = results()[0];
        expect(r.players.find((p: any) => p.name === "A").points).toBe(1);
        expect(r.events).toContainEqual({ type: "protect", player: "B" });
        expect(r.question.answer).toBe(GOOD);
    });

    it("résout au chrono, l'absent n'a pas répondu", async () => {
        await game.start(["A", "B"]);
        game.answer("A", { answer: GOOD, action: { kind: "shoot", target: "B" } });
        vi.advanceTimersByTime(10_000 + ANSWER_GRACE_MS);
        const r = results()[0];
        expect(r.players.find((p: any) => p.name === "B").lives).toBe(2);
        expect(r.answers.find((a: any) => a.player === "B")).toMatchObject({ correct: false, given: null });
    });

    it("une seule soumission par question", async () => {
        await game.start(["A", "B", "C"]);
        game.answer("A", { answer: GOOD, action: { kind: "point" } });
        game.answer("A", { answer: BAD, action: { kind: "shoot", target: "B" } });
        vi.advanceTimersByTime(10_000 + ANSWER_GRACE_MS);
        const r = results()[0];
        expect(r.players.find((p: any) => p.name === "A").points).toBe(1);
        expect(r.players.find((p: any) => p.name === "B").lives).toBe(3);
    });

    it("ignore une réponse hors de la phase de question", async () => {
        await game.start(["A", "B"]);
        game.answer("A", { answer: BAD });
        game.answer("B", { answer: BAD });
        game.answer("A", { answer: GOOD, action: { kind: "shoot", target: "B" } });
        expect(results()).toHaveLength(1);
        expect(eventsOf("phareouest:state").at(-1).players.find((p: any) => p.name === "B").lives).toBe(3);
    });

    it("une action avec une mauvaise réponse est ignorée", async () => {
        await game.start(["A", "B"]);
        game.answer("A", { answer: BAD, action: { kind: "shoot", target: "B" } });
        game.answer("B", { answer: BAD });
        expect(results()[0].events).toEqual([]);
    });

    it("enchaîne la question suivante après la pause de résolution", async () => {
        await game.start(["A", "B"]);
        game.answer("A", { answer: GOOD });
        game.answer("B", { answer: GOOD });
        await vi.advanceTimersByTimeAsync(PHARE_OUEST_REVEAL_MS - 1);
        expect(eventsOf("phareouest:question")).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(eventsOf("phareouest:question")).toHaveLength(2);
    });

    it("fin de partie : le résultat d'abord, finished après la pause", async () => {
        make({ ...settings, lives: 1 });
        const finished = vi.fn();
        game.onFinished(finished);
        await game.start(["A", "B"]);
        game.answer("A", { answer: GOOD, action: { kind: "shoot", target: "B" } });
        game.answer("B", { answer: GOOD, action: { kind: "shoot", target: "A" } });
        expect(results()[0].end).toEqual({ kind: "nobody", reason: "allDead" });
        expect(eventsOf("phareouest:finished")).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(PHARE_OUEST_REVEAL_MS);
        expect(eventsOf("phareouest:finished")[0].end).toEqual({ kind: "nobody", reason: "allDead" });
        expect(finished).toHaveBeenCalled();
        expect(eventsOf("phareouest:question")).toHaveLength(1);
    });

    it("plus de questions : personne ne gagne", async () => {
        make(settings, drawer(1));
        await game.start(["A", "B"]);
        game.answer("A", { answer: GOOD });
        game.answer("B", { answer: GOOD });
        await vi.advanceTimersByTimeAsync(PHARE_OUEST_REVEAL_MS);
        expect(eventsOf("phareouest:finished")[0].end).toEqual({ kind: "nobody", reason: "noQuestions" });
    });

    it("aucune question au départ : erreur", async () => {
        make(settings, drawer(0));
        await game.start(["A", "B"]);
        expect(eventsOf("phareouest:error")[0].message).toBe("Aucune question ne correspond aux tags choisis.");
    });

    it("classement : gagnants d'abord, puis par points", async () => {
        make({ ...settings, target: 5, lastStandMin: 1 });
        const finished = vi.fn();
        game.onFinished(finished);
        await game.start(["A", "B", "C"]);
        for (let i = 0; i < 5; i++) {
            game.answer("A", { answer: GOOD });
            game.answer("B", { answer: i < 2 ? GOOD : BAD });
            game.answer("C", { answer: BAD });
            await vi.advanceTimersByTimeAsync(PHARE_OUEST_REVEAL_MS);
        }
        expect(finished).toHaveBeenCalledWith([
            { rank: 1, name: "A", score: 1 },
            { rank: 2, name: "B", score: 0 },
            { rank: 3, name: "C", score: 0 },
        ]);
    });
});
