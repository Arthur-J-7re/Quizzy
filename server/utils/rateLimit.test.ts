import { describe, it, expect } from "vitest";
import { createLimiter } from "./rateLimit";

describe("createLimiter", () => {
    it("bloque au-delà du quota puis rouvre à la fenêtre suivante", () => {
        const limiter = createLimiter({ max: 2, windowMs: 1000 });
        limiter.hit("a", 0); limiter.hit("a", 10);
        expect(limiter.allowed("a", 20)).toBe(false);
        expect(limiter.allowed("b", 20)).toBe(true);
        expect(limiter.allowed("a", 1001)).toBe(true);
    });
});
