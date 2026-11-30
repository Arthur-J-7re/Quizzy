import { describe, it, expect } from "vitest";
import { autoStepKind, autoStepSettings, autoStepProblems, autoStepQuestionsNeeded } from "../../shared-types/autoEmission";
import type { Step } from "../../shared-types/emission";

const step = (over: Partial<Step>): Step => ({
    name: "Étape",
    mode: "LIST",
    quizz: "",
    inputCount: 4,
    outputCount: 2,
    resetPoint: false,
    last: false,
    played: false,
    ...over,
});

describe("autoStepKind", () => {
    it("reconnaît les drapeaux de modèle avant le mode", () => {
        expect(autoStepKind(step({ ninePointsStep: true }))).toBe("NINE_POINTS");
        expect(autoStepKind(step({ coupParCoupStep: true }))).toBe("COUP_PAR_COUP");
        expect(autoStepKind(step({ mode: "DUEL", faceAFaceStep: true }))).toBe("FACE_A_FACE");
        expect(autoStepKind(step({ mode: "TIMER", fourInARowStep: true }))).toBe("FOUR_IN_A_ROW");
    });

    it("reprend le mode des étapes libres", () => {
        for (const mode of ["LIST", "DUEL", "GRID", "PICKANDBAN", "TIMER", "TEAM_FORMATION"]) {
            expect(autoStepKind(step({ mode }))).toBe(mode);
        }
    });
});

describe("autoStepSettings", () => {
    it("valeurs par défaut", () => {
        expect(autoStepSettings(step({})).count).toBe(15);
        const grid = autoStepSettings(step({ mode: "GRID", inputCount: 4 }));
        expect(grid.themeCount).toBe(4);
        expect(grid.neutralCount).toBe(4);
    });

    it("les épreuves de modèle ne sont pas modifiables", () => {
        expect(autoStepSettings(step({ ninePointsStep: true, autoCount: 5 })).count).toBe(30);
    });
});

describe("autoStepProblems", () => {
    it("grille trop petite pour les thèmes", () => {
        expect(autoStepProblems(step({ name: "Grid", mode: "GRID", autoThemeCount: 6 }))).toEqual([
            "« Grid » : 6 thèmes × 3 cases = 18 cases, mais la grille n'en compte que 16.",
        ]);
    });

    it("au moins un thème par joueur pour le Timer", () => {
        expect(autoStepProblems(step({ name: "Timer", mode: "TIMER", inputCount: 4, autoThemeCount: 3 }))).toEqual([
            "« Timer » : au moins 4 thèmes (un par joueur).",
        ]);
    });

    it("Pick & Ban : au moins 2 questions par thème", () => {
        expect(autoStepProblems(step({ name: "PB", mode: "PICKANDBAN", autoQuestionsPerTheme: 1 }))).toEqual([
            "« PB » : au moins 2 questions par thème.",
        ]);
    });

    it("étape correcte", () => {
        expect(autoStepProblems(step({}))).toEqual([]);
        expect(autoStepProblems(step({ mode: "GRID" }))).toEqual([]);
    });
});

describe("autoStepQuestionsNeeded", () => {
    it("compte les questions demandées", () => {
        expect(autoStepQuestionsNeeded(step({}))).toBe(15);
        expect(autoStepQuestionsNeeded(step({ mode: "GRID", inputCount: 4 }))).toBe(16);
        expect(autoStepQuestionsNeeded(step({ mode: "TIMER", fourInARowStep: true }))).toBe(60);
        expect(autoStepQuestionsNeeded(step({ mode: "TEAM_FORMATION" }))).toBe(0);
    });
});
