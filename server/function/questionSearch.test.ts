import { describe, it, expect, vi, beforeEach } from "vitest";

const { find, countDocuments } = vi.hoisted(() => ({
    find: vi.fn(() => ({ skip: () => ({ limit: async () => [] }) })),
    countDocuments: vi.fn(async () => 0),
}));
vi.mock("../Collection/questions", () => ({ QuestionModel: { find, countDocuments } }));
const { searchTagIds } = vi.hoisted(() => ({ searchTagIds: vi.fn(async () => [] as number[]) }));
vi.mock("./tagManager", () => ({ default: { getNameMapForIds: async () => new Map(), lookupTagIds: async () => [], searchTagIds } }));

import questionManager from "./questionManager";

const filterFor = async (query: object) => {
    await questionManager.getFilteredQuestions(7, query);
    return (find.mock.calls.at(-1) as unknown as [Record<string, unknown>])[0];
};

describe("recherche de questions : dossiers", () => {
    beforeEach(() => find.mockClear());

    it("Tous : mes questions et les publiques", async () => {
        expect(await filterFor({ scope: "all" })).toEqual({ $or: [{ creator: 7 }, { status: "approved" }] });
    });

    it("Sans dossier : seulement mes questions sans dossier, jamais celles des autres", async () => {
        expect(await filterFor({ scope: "all", folder_id: "none" })).toEqual({ creator: 7, folder_id: { $exists: false } });
        expect(await filterFor({ scope: "public", folder_id: "none" })).toMatchObject({ creator: 7 });
    });

    it("Un dossier : seulement mes questions de ce dossier", async () => {
        expect(await filterFor({ scope: "all", folder_id: 3 })).toEqual({ creator: 7, folder_id: 3 });
    });
});

describe("recherche de questions : statut", () => {
    beforeEach(() => find.mockClear());

    it("statut non approuvé : seulement mes questions, quel que soit le périmètre", async () => {
        expect(await filterFor({ scope: "all", status: "private" })).toEqual({ creator: 7, status: "private" });
        expect(await filterFor({ scope: "public", status: "rejected" })).toEqual({ creator: 7, status: "rejected" });
    });

    it("statut approuvé : se combine au périmètre", async () => {
        expect(await filterFor({ scope: "mine", status: "approved" })).toEqual({ creator: 7, status: "approved" });
    });
});

describe("recherche de questions : texte", () => {
    beforeEach(() => find.mockClear());

    it("cherche dans l'intitulé et dans les tags dont le nom contient le texte", async () => {
        searchTagIds.mockResolvedValueOnce([4, 9]);
        expect(await filterFor({ scope: "mine", search: "sport" })).toEqual({
            creator: 7,
            $or: [{ title: { $regex: "sport", $options: "i" } }, { tags: { $in: [4, 9] } }],
        });
        expect(searchTagIds).toHaveBeenCalledWith("sport");
    });

    it("garde le périmètre « Toutes » à côté du texte", async () => {
        searchTagIds.mockResolvedValueOnce([4]);
        expect(await filterFor({ scope: "all", search: "sport" })).toEqual({
            $and: [
                { $or: [{ creator: 7 }, { status: "approved" }] },
                { $or: [{ title: { $regex: "sport", $options: "i" } }, { tags: { $in: [4] } }] },
            ],
        });
    });
});

