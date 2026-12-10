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
});
