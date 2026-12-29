import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import ConqueteGame, { type ConqueteRanking } from "./ConqueteGame";
import { ANSWER_GRACE_MS } from "../PhaseTimerEngine";
import {
    CONQUETE_FIRST_PICK_MS, CONQUETE_PICK_MS, CONQUETE_REVEAL_MS, DEFAULT_CONQUETE_SETTINGS, type ConqueteSettings,
} from "../../../shared-types/conquete";

interface Emission { target: string; event: string; payload: any }

function makeIo() {
    const emissions: Emission[] = [];
    const io: any = { to: (target: string) => ({ emit: (event: string, payload: any) => emissions.push({ target, event, payload }) }) };
    return { io, emissions };
}

/** Questions 1-25 : QCM (bonne réponse 2), sauf 1 en DCC, 2 en libre et 3 absente de la base. */
const question = (id: number): any => {
    if (id === 1) return { question_id: id, mode: "DCC", title: `Q${id}`, carre: ["a", "b", "c", "d"], answer: 2, duo: 3, cash: ["Paris"] };
    if (id === 2) return { question_id: id, mode: "FREE", title: `Q${id}`, answers: ["Lyon"] };
    return { question_id: id, mode: "QCM", title: `Q${id}`, choices: { ans1: "a", ans2: "b", ans3: "c", ans4: "d" }, answer: 2 };
};
const CELLS = Array.from({ length: 25 }, (_, i) => ({ question: i + 1, hint: `T${i}` }));
const settings: ConqueteSettings = { ...DEFAULT_CONQUETE_SETTINGS, size: 5, answerMs: 10_000 };
const GOOD = 2;
const BAD = 4;
const CENTER = 12;

describe("ConqueteGame", () => {
    let io: any;
    let emissions: Emission[];
    let game: ConqueteGame;
    let connected: Set<string>;
    let ranking: ConqueteRanking[] | null;
    const eventsOf = (event: string) => emissions.filter((e) => e.event === event).map((e) => e.payload);
    const lastState = () => eventsOf("conquete:state").at(-1);
    const make = (opts: { s?: ConqueteSettings; referee?: boolean; missing?: number[]; random?: () => number } = {}) => {
        game?.dispose();
        game = new ConqueteGame("room1", io, { size: 5, cells: CELLS, settings: opts.s ?? settings, hasReferee: opts.referee ?? false }, {
            getQuestions: async (ids) => ids.filter((i) => !opts.missing?.includes(i)).map(question),
            isConnected: (n) => connected.has(n),
            random: opts.random,
        });
        game.setSocketIdResolver((n) => `socket-${n}`);
        game.onFinished((r) => { ranking = r; });
    };
    const play = (player: string, cell: number, given: unknown) => {
        game.pick(player, cell);
        game.answer(player, given);
        vi.advanceTimersByTime(CONQUETE_REVEAL_MS);
    };

    beforeEach(() => {
        vi.useFakeTimers();
        ({ io, emissions } = makeIo());
        connected = new Set(["A", "B"]);
        ranking = null;
        make();
    });
    afterEach(() => {
        game.dispose();
        vi.useRealTimers();
    });

    it("démarre sur le choix du premier joueur, avec grille et couleurs", async () => {
        await game.start(["A", "B"]);
        const s = lastState();
        expect(s).toMatchObject({ phase: "pick", turn: "A", size: 5, colors: { A: 0, B: 1 }, remainingMs: CONQUETE_FIRST_PICK_MS });
        expect(s.cells).toHaveLength(25);
        expect(s.cells[7]).toEqual({ hint: "T7", owner: null, gray: false });
    });

    it("ignore un choix hors tour, hors grille, non entier ou sur une case prise", async () => {
        await game.start(["A", "B"]);
        for (const [who, c] of [["B", 3], ["A", 25], ["A", -1], ["A", 1.5], ["A", "3"]] as const) game.pick(who, c as any);
        expect(eventsOf("conquete:question")).toHaveLength(0);
        play("A", CENTER, GOOD);
        game.pick("B", CENTER);
        game.pick("B", 7);
        expect(eventsOf("conquete:question")).toHaveLength(1);
    });

    it("refuse une case grise, pose la question sans réponse", async () => {
        await game.start(["A", "B"]);
        play("A", 20, BAD);
        game.pick("B", 20);
        expect(eventsOf("conquete:question")).toHaveLength(1);
        game.pick("B", 22);
        const q = eventsOf("conquete:question")[1];
        expect(q).toMatchObject({ player: "B", cell: 22, durationMs: 10_000 });
        expect(q.question.answer).toBeUndefined();
        expect(lastState()).toMatchObject({ phase: "question", current: 22 });
    });

    it("colorie la case et ses voisines sur une bonne réponse, grise sur une mauvaise", async () => {
        await game.start(["A", "B"]);
        game.pick("A", CENTER);
        game.answer("A", GOOD);
        const r = eventsOf("conquete:result")[0];
        expect(r.painted.sort((a: number, b: number) => a - b)).toEqual([7, 11, 12, 13, 17]);
        expect(r.counts.A).toBe(5);
        expect(lastState().correct).toEqual({ A: 1, B: 0 });
        expect(lastState().cells[7]).toEqual({ hint: null, owner: "A", gray: false });
        vi.advanceTimersByTime(CONQUETE_REVEAL_MS);
        play("B", 0, BAD);
        expect(eventsOf("conquete:result")[1]).toMatchObject({ player: "B", correct: false, painted: [] });
        expect(lastState().cells[0]).toEqual({ hint: null, owner: null, gray: true });
    });

    it("force le DCC en Carré ou Cash et ramène un Duo au mode forcé", async () => {
        await game.start(["A", "B"]);
        game.pick("A", 0);
        expect(eventsOf("conquete:question")[0].question.forcedDccMode).toBe("CARRE");
        game.answer("A", { mode: "DUO", value: GOOD });
        expect(eventsOf("conquete:result")[0]).toMatchObject({ correct: true });
        make({ s: { ...settings, dcc: "CASH" } });
        await game.start(["A", "B"]);
        game.pick("A", 0);
        expect(eventsOf("conquete:question").at(-1).question.forcedDccMode).toBe("CASH");
    });

    it("accepte une réponse dans la marge réseau, grise la case sans réponse", async () => {
        await game.start(["A", "B"]);
        game.pick("A", CENTER);
        vi.advanceTimersByTime(10_000 + ANSWER_GRACE_MS / 2);
        game.answer("A", GOOD);
        expect(eventsOf("conquete:result")[0]).toMatchObject({ correct: true });
        vi.advanceTimersByTime(CONQUETE_REVEAL_MS);
        game.pick("B", 0);
        vi.advanceTimersByTime(10_000 + ANSWER_GRACE_MS);
        expect(eventsOf("conquete:result")[1]).toMatchObject({ player: "B", given: null, correct: false });
        expect(lastState().cells[0].gray).toBe(true);
    });

    it("tire une case libre sans choix : 60 s au premier tour de la partie, 15 s ensuite", async () => {
        make({ random: () => 0 });
        await game.start(["A", "B"]);
        vi.advanceTimersByTime(CONQUETE_FIRST_PICK_MS - 1);
        expect(eventsOf("conquete:question")).toHaveLength(0);
        vi.advanceTimersByTime(1);
        expect(eventsOf("conquete:question")[0]).toMatchObject({ player: "A", cell: 0 });
        game.answer("A", BAD);
        vi.advanceTimersByTime(CONQUETE_REVEAL_MS);
        expect(lastState()).toMatchObject({ phase: "pick", turn: "B", remainingMs: CONQUETE_PICK_MS });
    });

    it("recouvre les cases d'un autre : ses comptes baissent", async () => {
        await game.start(["A", "B"]);
        play("A", CENTER, GOOD);
        play("B", 14, GOOD);
        const r = eventsOf("conquete:result")[1];
        expect(r.counts).toEqual({ A: 4, B: 4 });
    });

    it("saute un joueur déconnecté, finit si tous le sont", async () => {
        await game.start(["A", "B"]);
        connected.delete("B");
        play("A", CENTER, GOOD);
        expect(lastState()).toMatchObject({ phase: "pick", turn: "A" });
        connected.clear();
        play("A", 0, GOOD);
        expect(eventsOf("conquete:finished")).toHaveLength(1);
        expect(ranking?.[0]).toMatchObject({ rank: 1, name: "A" });
    });

    it("finit quand la grille est prise, classement cases puis bonnes réponses", async () => {
        await game.start(["A", "B"]);
        // A prend le centre en croix, B grise le reste tour à tour.
        play("A", CENTER, GOOD);
        const free = () => lastState().cells.flatMap((c: any, i: number) => (c.owner === null && !c.gray ? [i] : []));
        while (free().length) {
            const who = lastState().turn;
            play(who, free()[0], BAD);
        }
        expect(eventsOf("conquete:finished")).toHaveLength(1);
        expect(ranking?.map((r) => [r.rank, r.name, r.score])).toEqual([[1, "A", 5], [2, "B", 0]]);
    });

    it("grise la case et passe au suivant si la question est introuvable", async () => {
        make({ missing: [4] });
        await game.start(["A", "B"]);
        game.pick("A", 3);
        expect(eventsOf("conquete:question")).toHaveLength(0);
        expect(lastState()).toMatchObject({ phase: "pick", turn: "B" });
        expect(lastState().cells[3].gray).toBe(true);
    });

    it("l'arbitre corrige une réponse libre pendant la pause, pas un QCM", async () => {
        make({ referee: true });
        await game.start(["A", "B"]);
        game.pick("A", 1); // question 2, libre
        game.answer("A", "Lyonn");
        expect(lastState().cells[1].gray).toBe(true);
        game.overrideAnswer("A", true);
        const fixed = eventsOf("conquete:result").at(-1);
        expect(fixed).toMatchObject({ correct: true, counts: { A: 4, B: 0 } });
        expect(fixed.painted).toContain(1);
        expect(lastState().correct.A).toBe(1);

        game.overrideAnswer("A", false);
        expect(lastState().cells[1]).toEqual({ hint: null, owner: null, gray: true });
        expect(lastState().cells[0].owner).toBeNull();
        expect(lastState().correct.A).toBe(0);

        vi.advanceTimersByTime(CONQUETE_REVEAL_MS);
        game.pick("B", CENTER);
        game.answer("B", BAD);
        const n = eventsOf("conquete:result").length;
        game.overrideAnswer("B", true);
        expect(eventsOf("conquete:result")).toHaveLength(n);
    });

    it("ignore la correction sans arbitre", async () => {
        await game.start(["A", "B"]);
        game.pick("A", 1);
        game.answer("A", "Lyonn");
        game.overrideAnswer("A", true);
        expect(eventsOf("conquete:result")).toHaveLength(1);
    });
});
