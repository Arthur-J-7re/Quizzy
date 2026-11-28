import { describe, it, expect, vi } from "vitest";

const aggregate = vi.fn(async (_pipeline: any[]) => []);
vi.mock("../Collection/questions", () => ({ QuestionModel: { aggregate: (p: any[]) => aggregate(p) } }));

import getterPlay from "./getterPlay";

describe("getRandomDocWithTags", () => {
    it("en partie, ne tire que des questions publiques approuvées", async () => {
        await getterPlay.getRandomDocWithTags({});
        expect(aggregate.mock.calls[0][0][0].$match.status).toBe("approved");
    });
});
