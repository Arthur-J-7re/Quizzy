import { describe, it, expect } from "vitest";
import { sanitizeQuestionForBroadcast, stripAnswerFields } from "./questionSanitizer";

const dcc = {
    question_id: 7, mode: "DCC", title: "En quelle année ?", creator: 3, status: "approved",
    carre: { ans1: "2007", ans2: "2009", ans3: "2011", ans4: "2013" },
    answer: 2, duo: 4, cash: ["2009"],
};

describe("sanitizeQuestionForBroadcast", () => {
    it("DCC : ne diffuse ni la réponse, ni les réponses Cash, ni le leurre du Duo", () => {
        const out = sanitizeQuestionForBroadcast(dcc, { roomId: "r" });
        for (const field of ["answer", "cash", "duo", "creator", "status"]) expect(out).not.toHaveProperty(field);
        // Le Duo reste jouable : les deux choix sont bien là, sans dire lequel est le bon.
        expect(out.duoChoices.map((c: any) => c.id).sort()).toEqual([2, 4]);
    });

    it("retire aussi answers/truth/intrusIndex des autres modes", () => {
        const { safe } = stripAnswerFields({ mode: "FREE", answers: ["paris"], truth: true, intrusIndex: 1, title: "t" });
        expect(safe).toEqual({ mode: "FREE", title: "t" });
    });
});
