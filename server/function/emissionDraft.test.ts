import { describe, expect, it } from "vitest";
import { pickCreatedQuizz, type EmissionDraft } from "../../client/src/pages/Emission/emissionDraft";

const draft = (quizzMode: string | null): EmissionDraft => ({
    path: "/emissions/nouvelle", savedAt: 0, stepIndex: 0, quizzMode, maxQuizzIdBefore: 10, historyIdx: 3,
    state: { title: "", isPrivate: true, numberOfPlayers: 4, teams: false, playerThemeEnabled: false, hostModeEnabled: false, steps: [], blueprintId: "", blueprintLockedCount: 0 },
});

describe("pickCreatedQuizz (retour sur l'éditeur d'émission)", () => {
    const list = [
        { quizz_id: 8, mode: "NINE_POINTS", creator: 1 },
        { quizz_id: 12, mode: "NINE_POINTS", creator: 1 },
        { quizz_id: 15, mode: "NINE_POINTS", creator: 2 },
        { quizz_id: 14, mode: "GRID", creator: 1 },
        { quizz_id: 13, mode: "NINE_POINTS", creator: "1" },
    ];
    it("prend le plus récent du bon mode, à moi, créé après le départ", () => {
        expect(pickCreatedQuizz(list, draft("NINE_POINTS"), 1)?.quizz_id).toBe(13);
    });
    it("rien après une annulation (aucun quizz plus récent)", () => {
        expect(pickCreatedQuizz(list, draft("FACE_A_FACE_LIST"), 1)).toBeNull();
    });
    it("rien si la liste n'était pas chargée au départ", () => {
        expect(pickCreatedQuizz(list, { ...draft("NINE_POINTS"), maxQuizzIdBefore: 0 }, 1)).toBeNull();
    });
    it("rien pour une modification", () => {
        expect(pickCreatedQuizz(list, draft(null), 1)).toBeNull();
    });
});
