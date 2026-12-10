import { describe, it, expect } from "vitest";
import { canRoomUse, collectQuizzQuestionIds } from "./publicationStatus";

describe("canRoomUse", () => {
    const isPublic = async () => true;
    const isNotPublic = async () => false;

    it("autorise le contenu du compte créateur du salon, même privé", async () => {
        expect(await canRoomUse({ creator: 7, private: true }, 7, isNotPublic)).toBe(true);
    });

    it("refuse le contenu privé d'un autre compte", async () => {
        expect(await canRoomUse({ creator: 2, private: true }, 7, isPublic)).toBe(false);
    });

    it("refuse un contenu marqué public mais pas réellement publiable", async () => {
        expect(await canRoomUse({ creator: 2, private: false }, 7, isNotPublic)).toBe(false);
    });

    it("autorise un contenu réellement public, y compris pour un invité", async () => {
        expect(await canRoomUse({ creator: 2, private: false }, undefined, isPublic)).toBe(true);
    });

    it("un invité n'hérite pas du contenu d'un compte sans créateur", async () => {
        expect(await canRoomUse({ private: true }, undefined, isPublic)).toBe(false);
    });
});

describe("collectQuizzQuestionIds", () => {
    // Sans cela, la cascade de suppression voyait 0 question et privatisait tout quizz Conquête public.
    it("compte les questions des cases d'un quizz Conquête", () => {
        expect(collectQuizzQuestionIds({ cells: [{ question: 4, hint: "a" }, { question: 9, hint: "b" }] }).sort()).toEqual([4, 9]);
    });
});
