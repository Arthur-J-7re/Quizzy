import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import CinqEtagesGame, { type CinqEtagesRanking } from "./CinqEtagesGame";
import { ANSWER_GRACE_MS } from "../PhaseTimerEngine";
import {
    CINQ_ETAGES_PICK_MS, CINQ_ETAGES_REVEAL_MS, DEFAULT_CINQ_ETAGES_SETTINGS, cellIndex,
    type CinqEtagesSettings, type CinqEtagesTheme,
} from "../../../shared-types/cinqEtages";

interface Emission { target: string; event: string; payload: any }

function makeIo() {
    const emissions: Emission[] = [];
    const io: any = { to: (target: string) => ({ emit: (event: string, payload: any) => emissions.push({ target, event, payload }) }) };
    return { io, emissions };
}

/** Questions 1-10 : QCM (bonne réponse 2), sauf 1 et 5 en DCC et 10 en libre. */
const question = (id: number): any => {
    if (id === 1 || id === 5) return { question_id: id, mode: "DCC", title: `Q${id}`, carre: ["a", "b", "c", "d"], answer: 2, duo: 3, cash: ["Paris"] };
    if (id === 10) return { question_id: id, mode: "FREE", title: `Q${id}`, answers: ["Lyon"] };
    return { question_id: id, mode: "QCM", title: `Q${id}`, choices: { ans1: "a", ans2: "b", ans3: "c", ans4: "d" }, answer: 2 };
};
const TWO_THEMES: CinqEtagesTheme[] = [
    { title: "Cinéma", questions: [1, 2, 3, 4, 5] },
    { title: "Sport", questions: [6, 7, 8, 9, 10] },
];
const settings: CinqEtagesSettings = { ...DEFAULT_CINQ_ETAGES_SETTINGS, answerMs: 10_000 };
const GOOD = 2;
const BAD = 4;

describe("CinqEtagesGame", () => {
    let io: any;
    let emissions: Emission[];
    let game: CinqEtagesGame;
    let connected: Set<string>;
    let ranking: CinqEtagesRanking[] | null;
    const eventsOf = (event: string) => emissions.filter((e) => e.event === event).map((e) => e.payload);
    const lastState = () => eventsOf("cinqetages:state").at(-1);
    const make = (opts: { s?: CinqEtagesSettings; themes?: CinqEtagesTheme[]; referee?: boolean } = {}) => {
        game?.dispose();
        game = new CinqEtagesGame("room1", io, { themes: opts.themes ?? TWO_THEMES, settings: opts.s ?? settings, hasReferee: opts.referee ?? false }, {
            getQuestions: async (ids) => ids.map(question),
            isConnected: (n) => connected.has(n),
        });
        game.setSocketIdResolver((n) => `socket-${n}`);
        game.onFinished((r) => { ranking = r; });
    };
    /** Le joueur du tour choisit `cell` et répond `given`, puis la pause passe. */
    const play = (player: string, cell: number, given: unknown) => {
        game.pick(player, cell);
        game.answer(player, given);
        vi.advanceTimersByTime(CINQ_ETAGES_REVEAL_MS);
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

    it("démarre sur le choix du premier joueur", async () => {
        await game.start(["A", "B"]);
        expect(lastState()).toMatchObject({ phase: "pick", turn: "A", order: ["A", "B"], scores: { A: 0, B: 0 } });
        expect(lastState().themes[1]).toEqual({ title: "Sport", played: [false, false, false, false, false] });
    });

    it("annonce le temps de choix restant dans l'état du tour", async () => {
        await game.start(["A", "B"]);
        expect(lastState().remainingMs).toBe(CINQ_ETAGES_PICK_MS);
    });

    it("ignore un choix hors tour, déjà joué, hors plateau ou non entier", async () => {
        await game.start(["A", "B"]);
        game.pick("B", 2);
        game.pick("A", 99);
        game.pick("A", 1.5);
        game.pick("A", "3" as any);
        expect(eventsOf("cinqetages:question")).toHaveLength(0);
        play("A", 2, GOOD);
        game.pick("B", 2);
        expect(eventsOf("cinqetages:question")).toHaveLength(1);
    });

    it("pose la question choisie, sans sa réponse", async () => {
        await game.start(["A", "B"]);
        game.pick("A", cellIndex(1, 3));
        const q = eventsOf("cinqetages:question")[0];
        expect(q).toMatchObject({ player: "A", theme: 1, rung: 3, value: 4, durationMs: 10_000 });
        expect(q.question.answer).toBeUndefined();
        expect(lastState()).toMatchObject({ phase: "question", current: { theme: 1, rung: 3 } });
        expect(lastState().themes[1].played[3]).toBe(true);
    });

    it("donne la valeur du barreau, ignore les réponses des autres", async () => {
        await game.start(["A", "B"]);
        game.pick("A", cellIndex(1, 3));
        game.answer("B", GOOD);
        expect(eventsOf("cinqetages:result")).toHaveLength(0);
        game.answer("A", GOOD);
        expect(eventsOf("cinqetages:result")[0]).toMatchObject({ player: "A", correct: true, points: 4, scores: { A: 4, B: 0 } });
    });

    it("retire la valeur en cas d'erreur avec pénalité, 0 sans", async () => {
        make({ s: { ...settings, penalty: true } });
        await game.start(["A", "B"]);
        play("A", cellIndex(1, 2), BAD);
        expect(eventsOf("cinqetages:result")[0]).toMatchObject({ correct: false, points: -3 });
        play("B", cellIndex(1, 1), BAD);
        expect(eventsOf("cinqetages:result")[1].scores).toEqual({ A: -3, B: -2 });

        make();
        await game.start(["A", "B"]);
        play("A", cellIndex(1, 2), BAD);
        expect(eventsOf("cinqetages:result").at(-1)).toMatchObject({ points: 0 });
    });

    it("accepte une réponse arrivée dans la marge réseau, puis résout sans réponse", async () => {
        await game.start(["A", "B"]);
        game.pick("A", cellIndex(1, 0));
        vi.advanceTimersByTime(10_000 + ANSWER_GRACE_MS / 2);
        game.answer("A", GOOD);
        expect(eventsOf("cinqetages:result")[0]).toMatchObject({ correct: true, points: 1 });

        vi.advanceTimersByTime(CINQ_ETAGES_REVEAL_MS);
        game.pick("B", cellIndex(1, 1));
        vi.advanceTimersByTime(10_000 + ANSWER_GRACE_MS);
        expect(eventsOf("cinqetages:result")[1]).toMatchObject({ player: "B", given: null, correct: false });
    });

    it("choisit le barreau libre le plus bas après 15 s sans choix", async () => {
        await game.start(["A", "B"]);
        vi.advanceTimersByTime(CINQ_ETAGES_PICK_MS);
        expect(eventsOf("cinqetages:question")[0]).toMatchObject({ player: "A", theme: 0, rung: 0 });
    });

    it("saute le tour d'un joueur déconnecté sans consommer de barreau", async () => {
        await game.start(["A", "B"]);
        connected.delete("B");
        play("A", cellIndex(1, 0), GOOD);
        expect(lastState()).toMatchObject({ phase: "pick", turn: "A" });
        expect(lastState().themes.flatMap((t: any) => t.played).filter(Boolean)).toHaveLength(1);
    });

    it("termine la partie si plus personne n'est connecté", async () => {
        await game.start(["A", "B"]);
        connected.clear();
        play("A", cellIndex(1, 0), GOOD);
        expect(eventsOf("cinqetages:finished")).toHaveLength(1);
        expect(ranking?.[0]).toEqual({ rank: 1, name: "A", score: 1 });
    });

    it("attend la fin de la pause avant le tour suivant", async () => {
        await game.start(["A", "B"]);
        game.pick("A", cellIndex(1, 0));
        game.answer("A", GOOD);
        vi.advanceTimersByTime(CINQ_ETAGES_REVEAL_MS - 1);
        expect(lastState().phase).toBe("reveal");
        vi.advanceTimersByTime(1);
        expect(lastState()).toMatchObject({ phase: "pick", turn: "B" });
    });

    it("finit quand il reste moins de barreaux que de joueurs", async () => {
        make({ themes: [TWO_THEMES[1]] });
        await game.start(["A", "B"]);
        play("A", cellIndex(0, 4), "Lyon");
        play("B", cellIndex(0, 3), GOOD);
        play("A", cellIndex(0, 2), BAD);
        expect(eventsOf("cinqetages:finished")).toHaveLength(0);
        play("B", cellIndex(0, 1), GOOD);
        expect(eventsOf("cinqetages:question")).toHaveLength(4);
        expect(eventsOf("cinqetages:finished")[0].scores).toEqual({ A: 5, B: 6 });
        expect(ranking).toEqual([{ rank: 1, name: "B", score: 6 }, { rank: 2, name: "A", score: 5 }]);
    });

    it("sert un DCC en Carré en bas de l'échelle, en Cash en haut, et ramène un Duo au Carré", async () => {
        await game.start(["A", "B"]);
        game.pick("A", cellIndex(0, 0));
        expect(eventsOf("cinqetages:question")[0].question.forcedDccMode).toBe("CARRE");
        game.answer("A", { mode: "DUO", value: GOOD });
        expect(eventsOf("cinqetages:result")[0]).toMatchObject({ correct: true, points: 1 });
        vi.advanceTimersByTime(CINQ_ETAGES_REVEAL_MS);
        game.pick("B", cellIndex(0, 4));
        expect(eventsOf("cinqetages:question")[1].question.forcedDccMode).toBe("CASH");
    });

    it("l'arbitre corrige une réponse libre pendant la pause, pas un QCM", async () => {
        make({ referee: true });
        await game.start(["A", "B"]);
        game.pick("A", cellIndex(1, 4));
        game.answer("A", "Lyonn");
        game.overrideAnswer("A", true);
        const fixed = eventsOf("cinqetages:result").at(-1);
        expect(fixed).toMatchObject({ correct: true, points: 5, scores: { A: 5, B: 0 } });

        vi.advanceTimersByTime(CINQ_ETAGES_REVEAL_MS);
        game.overrideAnswer("A", false);
        game.pick("B", cellIndex(1, 0));
        game.answer("B", BAD);
        game.overrideAnswer("B", true);
        expect(eventsOf("cinqetages:result")).toHaveLength(3);
    });
});
