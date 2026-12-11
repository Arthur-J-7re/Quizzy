import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import { StepSchema } from "./step";

const StepModel = mongoose.model("StepTest", StepSchema);

describe("StepSchema", () => {
    it("conserve les réglages Cinq Étages et Conquête", () => {
        const o: any = new StepModel({
            type: "CONQUETE", conqueteSize: 6, conqueteAnswerMs: 20000, conqueteDcc: "AUTO", conqueteWantedTags: ["a"], conqueteBlockedTags: ["b"],
            cinqEtagesThemes: 4, cinqEtagesAnswerMs: 15000, cinqEtagesPenalty: true, cinqEtagesDcc: "CARRE", cinqEtagesWantedTags: ["c"], cinqEtagesBlockedTags: [],
        }).toObject();
        expect(o).toMatchObject({ conqueteSize: 6, conqueteAnswerMs: 20000, conqueteDcc: "AUTO", conqueteWantedTags: ["a"], conqueteBlockedTags: ["b"],
            cinqEtagesThemes: 4, cinqEtagesAnswerMs: 15000, cinqEtagesPenalty: true, cinqEtagesDcc: "CARRE", cinqEtagesWantedTags: ["c"] });
    });

    it("conserve les marqueurs d'étape des modèles (9 points, Face à face, Coup par coup, 4 à la suite)", () => {
        const o: any = new StepModel({
            mode: "LIST", ninePointsStep: true, faceAFaceStep: true, coupParCoupStep: true, fourInARowStep: true, minQuestionsRequired: 30,
        }).toObject();
        expect(o).toMatchObject({ ninePointsStep: true, faceAFaceStep: true, coupParCoupStep: true, fourInARowStep: true, minQuestionsRequired: 30 });
    });
});
