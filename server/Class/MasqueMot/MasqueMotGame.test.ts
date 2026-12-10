import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
const increment = vi.fn();
vi.mock("../../function/achievementManager", () => ({ default: { increment: (...a: unknown[]) => increment(...a) } }));

import MasqueMotGame from "./MasqueMotGame";
import { DEFAULT_MASQUE_MOT_SETTINGS, MASQUE_MOT_EVENTS as E, type MasqueMotSettings } from "../../../shared-types/masqueMot";

interface Sent { target: string; event: string; payload: any }

const ROUNDS = [
    {
        question: { question_id: 1, mode: "FREE", title: "Combien y a-t-il de tortues ninja ?", answers: ["4", "quatre"] },
        words: ["Combien", "y", "a-t-il", "de", "tortues", "ninja ?"],
        theme: "Dessins animés",
    },
    {
        question: { question_id: 2, mode: "QCM", title: "Qui a réalisé Pulp Fiction ?", choices: { ans1: "Tarantino", ans2: "b", ans3: "c", ans4: "d" }, answer: 1 },
        words: ["Qui", "a", "réalisé", "Pulp", "Fiction ?"],
        theme: null,
    },
];

let sent: Sent[];
let finished: ReturnType<typeof vi.fn>;

function setup(settings: Partial<MasqueMotSettings> = {}) {
    sent = [];
    const io: any = { to: (target: string) => ({ emit: (event: string, payload: any) => sent.push({ target, event, payload }) }) };
    const game = new MasqueMotGame("room", io, { ...DEFAULT_MASQUE_MOT_SETTINGS, rounds: 2, ...settings }, ROUNDS);
    game.setSocketIdResolver((name) => ({ A: "sA", B: "sB" } as Record<string, string>)[name]);
    finished = vi.fn();
    game.onFinished(finished);
    game.start(["A", "B"], [11, 22]);
    return game;
}

const to = (target: string, event?: string) => sent.filter((s) => s.target === target && (!event || s.event === event));
const last = (target: string, event: string) => to(target, event).at(-1)?.payload;
const visibleTo = (target: string) => JSON.stringify([...to(target), ...to("room")].map((s) => s.payload));

describe("MasqueMotGame", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it("l'émetteur reçoit les mots, le devineur non", () => {
        setup();
        expect(last("sA", E.masking)).toMatchObject({ round: 1, total: 2, words: ROUNDS[0].words });
        expect(visibleTo("sB")).not.toContain("tortues");
        expect(last("room", E.state)).toMatchObject({ phase: "masking", emitter: "A", guesser: "B", theme: null });
    });

    it("reveal : seules les cases visibles partent chez le devineur, les cases vides sont masquées", () => {
        const game = setup();
        game.reveal("A", [0, 4, 4, 99, -1, 1.5, "x"]);
        const revealed = last("sB", E.revealed);
        expect(revealed.slots).toEqual(["Combien", null, null, null, "tortues", null, null, null, null, null]);
        expect(revealed.answer).toBeUndefined();
        game.reveal("A", "pas un tableau");
        expect(to("sB", E.revealed)).toHaveLength(1);
    });

    it("l'émetteur reçoit la réponse seulement après reveal", () => {
        const game = setup();
        expect(visibleTo("sA")).not.toContain("quatre");
        expect(to("sA", E.revealed)).toHaveLength(0);
        game.reveal("A", [0]);
        expect(last("sA", E.revealed).answer).toBe("4");
    });

    it("bonne réponse : 100 − 10 × mots affichés", () => {
        const game = setup();
        game.reveal("A", [0, 4]);
        game.answer("B", "Quatre");
        expect(last("room", E.result)).toMatchObject({ correct: true, points: 80, score: 80, given: "Quatre", correctAnswer: "4", visible: [0, 4] });
    });

    it("actions hors rôle ou hors phase ignorées", () => {
        const game = setup();
        game.reveal("B", [0]);
        game.answer("B", "4");
        expect(to("sB", E.revealed)).toHaveLength(0);
        game.reveal("A", [0]);
        game.answer("A", "4");
        expect(to("room", E.result)).toHaveLength(0);
        game.answer("B", "faux");
        game.answer("B", "4");
        expect(to("room", E.result)).toHaveLength(1);
        expect(last("room", E.result).correct).toBe(false);
    });

    it("la manche suivante attend un clic de l'un des deux", () => {
        const game = setup();
        game.reveal("A", [0]);
        game.answer("B", "4");
        vi.advanceTimersByTime(60_000);
        expect(last("room", E.state).phase).toBe("reveal");
        game.next("B");
        expect(last("room", E.state)).toMatchObject({ phase: "masking", round: 2, emitter: "B", guesser: "A" });
        expect(last("sB", E.masking).words).toEqual(ROUNDS[1].words);
        game.next("A");
        expect(last("room", E.state).round).toBe(2);
        expect(last("room", E.state).phase).toBe("masking");
    });

    it("temps du devineur écoulé : réponse vide, 0 point", () => {
        const game = setup({ guessMs: 15_000 });
        game.reveal("A", [0]);
        vi.advanceTimersByTime(15_600);
        expect(last("room", E.result)).toMatchObject({ correct: false, given: "", points: 0 });
    });

    it("temps de l'émetteur écoulé : tous les mots visibles", () => {
        setup({ maskMs: 30_000 });
        vi.advanceTimersByTime(32_600);
        expect(last("sB", E.revealed).slots.slice(0, 6)).toEqual(ROUNDS[0].words);
    });

    it("reconnexion : état du rôle seulement", () => {
        const game = setup();
        sent = [];
        game.sendStateTo("B");
        expect(sent.map((s) => `${s.target}:${s.event}`)).toEqual(["sB:" + E.state]);
        sent = [];
        game.sendStateTo("A");
        expect(sent.map((s) => `${s.target}:${s.event}`)).toEqual(["sA:" + E.state, "sA:" + E.masking]);
        game.reveal("A", [1]);
        sent = [];
        game.sendStateTo("B");
        expect(last("sB", E.revealed).slots[1]).toBe("y");
        expect(last("sB", E.revealed).answer).toBeUndefined();
    });

    it("partenaire parti : pause puis arrêt après 30 s", () => {
        const game = setup();
        game.setPresence("B", false);
        expect(last("room", E.state).paused).toBe(true);
        vi.advanceTimersByTime(29_000);
        expect(finished).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1_000);
        expect(last("room", E.aborted)).toEqual({ message: "B est parti : partie arrêtée." });
        expect(finished).toHaveBeenCalledTimes(1);
    });

    it("retour avant 30 s : reprise avec le temps restant", () => {
        const game = setup({ guessMs: 15_000 });
        game.reveal("A", [0]);
        vi.advanceTimersByTime(5_000);
        game.setPresence("B", false);
        vi.advanceTimersByTime(20_000);
        expect(to("room", E.result)).toHaveLength(0);
        game.setPresence("B", true);
        expect(last("room", E.state).paused).toBe(false);
        vi.advanceTimersByTime(10_599);
        expect(to("room", E.result)).toHaveLength(0);
        vi.advanceTimersByTime(1);
        expect(last("room", E.result).given).toBe("");
        expect(to("room", E.aborted)).toHaveLength(0);
    });

    it("thème affiché seulement si l'option est active", () => {
        setup({ showTheme: true });
        expect(last("room", E.state).theme).toBe("Dessins animés");
    });

    it("fin : finished puis finishWith avec le même score pour les deux", () => {
        const game = setup();
        game.reveal("A", []);
        game.answer("B", "quatre");
        game.next("A");
        game.reveal("B", [3, 4]);
        game.answer("A", "tarantino");
        game.next("B");
        expect(last("room", E.finished)).toMatchObject({ score: 180 });
        expect(last("room", E.finished).rounds).toHaveLength(2);
        expect(finished).toHaveBeenCalledWith([{ rank: 1, name: "A", score: 180 }, { rank: 1, name: "B", score: 180 }]);
    });

    describe("succès", () => {
        // Même question répétée : on joue n manches, `wrong` en rate une.
        function play(n: number, wrong = -1, ids: [number | undefined, number | undefined] = [11, 22]) {
            increment.mockClear();
            const io: any = { to: () => ({ emit: () => {} }) };
            const game = new MasqueMotGame("room", io, { ...DEFAULT_MASQUE_MOT_SETTINGS, rounds: n }, Array(n).fill(ROUNDS[0]));
            game.onFinished(() => {});
            game.start(["A", "B"], ids);
            for (let i = 0; i < n; i++) {
                const [emitter, guesser] = i % 2 === 0 ? ["A", "B"] : ["B", "A"];
                game.reveal(emitter, [0]);
                game.answer(guesser, i === wrong ? "faux" : "4");
                game.next(emitter);
            }
            return game;
        }

        it("10 manches toutes trouvées : parties et perfect pour les deux comptes", () => {
            play(10);
            expect(increment.mock.calls).toEqual([[11, "masqueMotPlayed"], [11, "masqueMotPerfect"], [22, "masqueMotPlayed"], [22, "masqueMotPerfect"]]);
        });

        it("9 manches trouvées ou une manche ratée : pas de perfect", () => {
            play(9);
            expect(increment.mock.calls).toEqual([[11, "masqueMotPlayed"], [22, "masqueMotPlayed"]]);
            play(10, 3);
            expect(increment.mock.calls).toEqual([[11, "masqueMotPlayed"], [22, "masqueMotPlayed"]]);
        });

        it("avec un invité ou deux fois le même compte : rien ; partie interrompue : rien", () => {
            play(2, -1, [11, undefined]);
            expect(increment).not.toHaveBeenCalled();
            play(2, -1, [11, 11]);
            expect(increment).not.toHaveBeenCalled();
            increment.mockClear();
            const game = setup();
            game.setPresence("B", false);
            vi.advanceTimersByTime(30_000);
            expect(increment).not.toHaveBeenCalled();
        });
    });
});
