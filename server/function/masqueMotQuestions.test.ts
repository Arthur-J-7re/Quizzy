import { describe, it, expect, vi, beforeEach } from "vitest";

let pool: any[] = [];
const find = vi.fn((_filter: unknown) => ({ lean: async () => pool }));
vi.mock("../Collection/questions", () => ({ QuestionModel: { find: (f: unknown) => find(f) } }));
vi.mock("./tagManager", () => ({ default: { getNameMapForIds: async () => new Map([[7, "Cinéma"]]) } }));

import { drawMasqueMotRounds } from "./masqueMotQuestions";

const q = (id: number, title: string, tags: number[] = []) => ({ question_id: id, title, mode: "QCM", tags });

describe("tirage des questions du Masque-mot", () => {
    beforeEach(() => { find.mockClear(); });

    it("ne garde que les questions de 10 mots au plus, sans doublon", async () => {
        pool = [q(1, "Qui a réalisé Pulp Fiction ?"), q(2, "Capitale du Japon ?"), q(3, "Combien de pattes a une araignée ?"),
            q(4, "un deux trois quatre cinq six sept huit neuf dix onze")];
        const rounds = await drawMasqueMotRounds(3);
        expect(rounds?.map((r) => r.question.question_id).sort()).toEqual([1, 2, 3]);
        expect(rounds?.[0].words.length).toBeLessThanOrEqual(10);
    });

    it("filtre sur approved et QCM/FREE/DCC", async () => {
        pool = [q(1, "a b"), q(2, "c d")];
        await drawMasqueMotRounds(2);
        expect(find).toHaveBeenCalledWith(expect.objectContaining({ status: "approved", mode: { $in: ["QCM", "FREE", "DCC"] } }));
    });

    it("renvoie null s'il n'y a pas assez de questions", async () => {
        pool = [q(1, "a b"), q(2, "c d")];
        expect(await drawMasqueMotRounds(3)).toBeNull();
    });

    it("thème = nom du premier tag", async () => {
        pool = [q(1, "a b", [7, 9])];
        expect((await drawMasqueMotRounds(1))?.[0].theme).toBe("Cinéma");
        pool = [q(1, "a b")];
        expect((await drawMasqueMotRounds(1))?.[0].theme).toBeNull();
    });
});
