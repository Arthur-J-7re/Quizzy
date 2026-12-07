import { describe, it, expect } from "vitest";
import { folderUpdate, parseFolderMove } from "./folderUpdate";

describe("dossier lors d'une modification", () => {
    it("clé absente : le dossier reste tel quel (formulaire de modification)", () => {
        expect(folderUpdate("folder_id", undefined, { title: "Q" })).toEqual({ $set: { title: "Q" } });
    });

    it("null : retire du dossier", () => {
        expect(folderUpdate("folder_id", null, { title: "Q" })).toEqual({ $set: { title: "Q" }, $unset: { folder_id: "" } });
        expect(folderUpdate("folder", "", { title: "T" })).toEqual({ $set: { title: "T" }, $unset: { folder: "" } });
    });

    it("valeur : range dans ce dossier", () => {
        expect(folderUpdate("folder_id", 4, { title: "Q" })).toEqual({ $set: { title: "Q", folder_id: 4 } });
        expect(folderUpdate("folder", "GRID", {})).toEqual({ $set: { folder: "GRID" } });
    });
});

describe("rangement de questions dans un dossier", () => {
    it("accepte des ids entiers et un dossier (ou null), refuse le reste", () => {
        expect(parseFolderMove({ question_ids: [3, 4], folder_id: 5 })).toEqual({ ids: [3, 4], folder_id: 5 });
        expect(parseFolderMove({ question_ids: [3], folder_id: null })).toEqual({ ids: [3], folder_id: null });
        expect(parseFolderMove({ question_ids: [], folder_id: 5 })).toBeNull();
        expect(parseFolderMove({ question_ids: ["x"], folder_id: 5 })).toBeNull();
        expect(parseFolderMove({ question_ids: [3], folder_id: "5" })).toBeNull();
        expect(parseFolderMove({ question_ids: Array(201).fill(1), folder_id: 5 })).toBeNull();
    });
});
