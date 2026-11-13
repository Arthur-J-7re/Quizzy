import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import FourInARowTimerGame, { type FourInARowConfig } from "./FourInARowTimerGame";
import type { TimerState } from "../../../shared-types/timer";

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

const questions: Record<number, any> = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => i + 1).map((id) => [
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

const config: FourInARowConfig = {
    turnDurationMs: 100000,
    qualificationOrder: ["alice", "bob", "carol"],
    themes: [
        { theme_id: 10, title: "Cinéma", questions: [1, 2, 3, 4, 5, 6] },
        { theme_id: 20, title: "Histoire", questions: [11, 12, 13, 14, 15, 16] },
        { theme_id: 30, title: "Sport", questions: [21, 22, 23, 24, 25, 26] },
        { theme_id: 40, title: "???", mystery: true, questions: [31, 32, 33, 34, 35, 36] },
    ],
    scoring: { correctPoints: 0, wrongPoints: 0, streakBonus: { everyN: 1, bonusPoints: 0 } },
};

describe("FourInARowTimerGame", () => {
    let io: any;
    let emissions: Emission[];
    let game: FourInARowTimerGame;

    const eventsOf = (event: string) => emissions.filter((e) => e.event === event);
    const lastState = (): TimerState => {
        const states = eventsOf("timer:state");
        return states[states.length - 1].payload;
    };

    beforeEach(() => {
        ({ io, emissions } = makeIo());
        game = new FourInARowTimerGame("room1", io, config, async (ids) =>
            ids.map((i) => questions[i]).filter(Boolean)
        );
        game.setSocketIdResolver((name) => `socket-${name}`);
    });

    afterEach(() => {
        game.dispose();
        vi.useRealTimers();
    });

    it("ouvre la phase de choix dans l'ordre de qualification, thème mystère masqué", async () => {
        const startPromise = game.start(["alice", "bob", "carol"]);

        expect(lastState().phase).toBe("themeChoice");
        expect(lastState().themeChoice!.picker).toBe("alice");
        const mysteryOption = lastState().themeChoice!.options.find((o) => o.theme_id === 40)!;
        expect(mysteryOption.title).toBeNull();

        // Pas son tour : ignoré.
        game.pickTheme("bob", 20);
        expect(lastState().themeChoice!.picker).toBe("alice");

        game.pickTheme("alice", 10);
        expect(lastState().themeChoice!.picker).toBe("bob");
        expect(lastState().themeChoice!.options.map((o) => o.theme_id).sort()).toEqual([20, 30, 40]);

        game.pickTheme("bob", 40); // choisit le mystère
        expect(lastState().themeChoice!.picker).toBe("carol");

        game.pickTheme("carol", 20);
        await startPromise;

        // Le thème 30 ("Sport") n'a été choisi par personne.
        expect(lastState().phase).toBe("turn");
        expect(lastState().currentPlayer).toBe("alice"); // même ordre que la qualification
    });

    it("score = plus long streak atteint pendant le tour, pas un cumul", async () => {
        const startPromise = game.start(["alice", "bob", "carol"]);
        game.pickTheme("alice", 10);
        game.pickTheme("bob", 20);
        game.pickTheme("carol", 30);
        await startPromise;

        expect(lastState().currentPlayer).toBe("alice");
        game.answer("alice", 2); // bonne : streak 1 -> +1
        game.answer("alice", 2); // bonne : streak 2 -> +1
        game.answer("alice", 4); // mauvaise : streak reset à 0
        game.answer("alice", 2); // bonne : streak 1 (< meilleur 2, pas de point)
        game.answer("alice", 2); // bonne : streak 2 (= meilleur, pas de point)
        game.answer("alice", 2); // bonne : streak 3 (> meilleur 2) -> +1

        expect(lastState().players.find((p) => p.name === "alice")!.score).toBe(3);
    });

    it("atteindre 4 d'affilée termine le tour immédiatement, sans attendre le chrono", async () => {
        const startPromise = game.start(["alice", "bob", "carol"]);
        game.pickTheme("alice", 10);
        game.pickTheme("bob", 20);
        game.pickTheme("carol", 30);
        await startPromise;

        game.answer("alice", 2);
        game.answer("alice", 2);
        game.answer("alice", 2);
        expect(eventsOf("timer:turnEnd")).toHaveLength(0);

        game.answer("alice", 2); // 4e d'affilée : le tour s'arrête tout de suite

        expect(eventsOf("timer:turnEnd")).toHaveLength(1);
        expect(lastState().players.find((p) => p.name === "alice")!.score).toBe(4);
        expect(lastState().currentPlayer).toBe("bob");
    });
});
