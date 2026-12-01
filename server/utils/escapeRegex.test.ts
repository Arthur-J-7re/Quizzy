import { describe, it, expect } from "vitest";
import escapeRegex from "./escapeRegex";

describe("escapeRegex", () => {
    it("rend littéraux les métacaractères (pas de ReDoS, pas de joker)", () => {
        const pattern = new RegExp(escapeRegex("(a+)+$ .*"));
        expect(pattern.test("(a+)+$ .*")).toBe(true);
        expect(pattern.test("aaaa")).toBe(false);
    });
});
