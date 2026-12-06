import { describe, expect, it } from "vitest";
import { formatIssues, questionSchema } from "./questionSchema.ts";

const base = { title: "Capitale de la France ?", level: 3, tags: ["géographie"] };
const carre = { ans1: "Lyon", ans2: "Paris", ans3: "Brest", ans4: "Nice" };
const seven = ["a", "b", "c", "d", "e", "f", "g"];
const four = ["i1", "i2", "i3", "i4"];

const valid = {
    QCM: { ...base, mode: "QCM", choices: carre, answer: 2 },
    DCC: { ...base, mode: "DCC", carre, answer: 1, duo: 3, cash: ["Paris"] },
    FREE: { ...base, mode: "FREE", answers: ["Paris"] },
    VF: { ...base, mode: "VF", truth: true },
    INTRUS: { ...base, mode: "INTRUS", entries: seven, intrusIndex: 6, qcmTitle: "Lequel n'est pas une ville ?" },
    FACE_A_FACE: { ...base, mode: "FACE_A_FACE", clues: four, answers: ["Paris"] },
};

const ok = (q: unknown) => questionSchema.safeParse(q).success;

describe("questionSchema", () => {
    it.each(Object.entries(valid))("accepte un %s valide", (_mode, q) => {
        expect(ok(q)).toBe(true);
    });

    it("retire les espaces autour de l'intitulé, des tags et des réponses", () => {
        const r = questionSchema.parse({ ...valid.FREE, title: "  Q ?  ", tags: [" géo "], answers: [" Paris "] });
        expect(r).toMatchObject({ title: "Q ?", tags: ["géo"], answers: ["Paris"] });
    });

    it.each([0, 11])("refuse la difficulté %i", (level) => {
        expect(ok({ ...valid.VF, level })).toBe(false);
    });

    it.each([[[]], [["  "]], [["a", "b", "c", "d", "e", "f"]]])("refuse les tags %j", (tags) => {
        expect(ok({ ...valid.VF, tags })).toBe(false);
    });

    it("refuse un QCM avec une proposition vide ou une bonne réponse hors 1-4", () => {
        expect(ok({ ...valid.QCM, choices: { ...carre, ans3: "" } })).toBe(false);
        expect(ok({ ...valid.QCM, answer: 5 })).toBe(false);
    });

    it("refuse un DCC dont le leurre est la bonne réponse", () => {
        const r = questionSchema.safeParse({ ...valid.DCC, duo: 1 });
        expect(r.success).toBe(false);
        expect(formatIssues(r.error!)).toContain("Le leurre du Duo doit être une mauvaise proposition.");
    });

    it("refuse un DCC sans réponse Cash, un Libre avec une réponse vide", () => {
        expect(ok({ ...valid.DCC, cash: [] })).toBe(false);
        expect(ok({ ...valid.FREE, answers: [""] })).toBe(false);
    });

    it("refuse un Intrus à 6 entrées ou à l'index 7", () => {
        expect(ok({ ...valid.INTRUS, entries: seven.slice(0, 6) })).toBe(false);
        expect(ok({ ...valid.INTRUS, intrusIndex: 7 })).toBe(false);
    });

    it("refuse un Face à face à 3 indices et un mode inconnu", () => {
        expect(ok({ ...valid.FACE_A_FACE, clues: four.slice(0, 3) })).toBe(false);
        expect(ok({ ...base, mode: "BUZZ" })).toBe(false);
    });

    it("formatIssues donne le chemin du champ fautif", () => {
        const r = questionSchema.safeParse({ ...valid.QCM, choices: { ...carre, ans3: "" } });
        expect(formatIssues(r.error!)).toContain("choices.ans3");
    });
});
