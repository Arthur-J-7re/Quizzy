import { describe, it, expect, vi, beforeEach } from "vitest";

const { find, countDocuments } = vi.hoisted(() => ({
    find: vi.fn(() => ({ skip: () => ({ limit: async () => [] }) })),
    countDocuments: vi.fn(async () => 0),
}));
vi.mock("../Collection/questions", () => ({ QuestionModel: { find, countDocuments } }));
vi.mock("./tagManager", () => ({ default: { getNameMapForIds: async () => new Map(), lookupTagIds: async () => [] } }));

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
