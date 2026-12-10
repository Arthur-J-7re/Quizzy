import { describe, it, expect, vi, beforeEach } from "vitest";

const bank = new Map<number, any>();
const draws: any[] = [];

vi.mock("./getterPlay", () => ({
    default: {
        getRandomDocWithTags: async (options: any) => {
            draws.push(options);
            const doc = [...bank.values()].find((q) => !(options.excludedQuestionIds ?? []).includes(q.question_id)
                && (!options.allowedModes || options.allowedModes.includes(q.mode))
                && (options.wantedTags === undefined || q.tags.some((t: number) => options.wantedTags.includes(t))));
            return doc ?? null;
        },
    },
}));
vi.mock("../Collection/questions", () => ({
    QuestionModel: { findOne: (q: any) => ({ lean: async () => bank.get(q.question_id) ?? null }) },
}));
vi.mock("../Collection/tag", () => ({
    TagModel: { find: () => ({ lean: async () => [{ tag_id: 1, name: "HISTOIRE" }, { tag_id: 2, name: "SPORT" }] }) },
}));

const increment = vi.fn();
vi.mock("./achievementManager", () => ({ default: { increment: (...a: unknown[]) => increment(...a) } }));

import { answerTraining, nextTraining, startTraining, stopTraining } from "./trainingPlay";

const qcm = (id: number, tags: number[]) => ({ question_id: id, mode: "QCM", title: `Q${id}`, tags, choices: { ans1: "a", ans2: "b", ans3: "c", ans4: "d" }, answer: 1 });

describe("trainingPlay", () => {
    beforeEach(() => {
        bank.clear(); draws.length = 0; increment.mockClear();
        bank.set(1, qcm(1, [1]));
        bank.set(2, qcm(2, [2]));
    });

    it("refuse une sélection sans question", async () => {
        await expect(startTraining("guest:a", { tags: [99], formats: ["QCM"] })).rejects.toThrow("Aucune question ne correspond à ces thèmes.");
    });

    it("ne repose jamais une question déjà vue, puis signale la fin avec le récap", async () => {
        const { sessionId } = await startTraining("guest:a", { tags: null, formats: ["QCM", "VF"] });
        const q1: any = await nextTraining(sessionId, "guest:a");
        await answerTraining(sessionId, "guest:a", 1);
        const q2: any = await nextTraining(sessionId, "guest:a");
        expect(q2.question.question_id).not.toBe(q1.question.question_id);
        expect(draws.at(-1).excludedQuestionIds).toContain(q1.question.question_id);
        expect(draws[0].allowedModes).toEqual(["QCM", "VF"]);
        expect(draws[0].wantedTags).toBeUndefined();
        expect(q2).toMatchObject({ durationMs: null, total: null });
        await answerTraining(sessionId, "guest:a", 2);
        const end: any = await nextTraining(sessionId, "guest:a");
        expect(end.exhausted).toBe(true);
        expect(end.recap).toMatchObject({ answered: 2, correct: 1 });
        expect(end.recap.byTag).toEqual(expect.arrayContaining([
            expect.objectContaining({ answered: 1 }),
        ]));
    });

    it("le récap détaille par tag et Arrêter ferme la série", async () => {
        const { sessionId } = await startTraining("guest:a", { tags: [1], formats: ["QCM"] });
        await nextTraining(sessionId, "guest:a");
        const r = await answerTraining(sessionId, "guest:a", 1);
        expect(r).toMatchObject({ correct: true, points: 0, finished: false });
        const recap = await stopTraining(sessionId, "guest:a");
        expect(recap).toEqual({ answered: 1, correct: 1, byTag: [{ tag: "HISTOIRE", answered: 1, correct: 1 }] });
        await expect(nextTraining(sessionId, "guest:a")).rejects.toMatchObject({ status: 404 });
    });

    it("les tags bloqués sont exclus du tirage", async () => {
        await startTraining("guest:a", { tags: null, excludedTags: [2], formats: ["QCM"] });
        expect(draws[0].excludedTags).toEqual([2]);
    });

    it("refuse une série sans format", async () => {
        await expect(startTraining("guest:a", { tags: null, formats: [] })).rejects.toThrow("Choisis au moins un format.");
    });

    it("compte l'entraînement une seule fois par série, jamais pour un invité", async () => {
        const mine = await startTraining("user:5", { tags: null, formats: ["QCM"] });
        await nextTraining(mine.sessionId, "user:5");
        await answerTraining(mine.sessionId, "user:5", 1);
        await nextTraining(mine.sessionId, "user:5");
        await answerTraining(mine.sessionId, "user:5", 1);
        expect(increment.mock.calls).toEqual([[5, "trainings"]]);

        const guest = await startTraining("guest:a", { tags: null, formats: ["QCM"] });
        await nextTraining(guest.sessionId, "guest:a");
        await answerTraining(guest.sessionId, "guest:a", 1);
        expect(increment).toHaveBeenCalledTimes(1);
    });
});
