import { describe, expect, it } from "vitest";
import { hostSettingsSchema } from "./adminSchemas";

const valid = { voice: false, intro: ["  Salut {surnom} !  "], outro: [], nicknames: ["partner"] };

describe("hostSettingsSchema", () => {
    it("accepte des réglages valides et rogne les répliques", () => {
        expect(hostSettingsSchema.parse(valid).intro).toEqual(["Salut {surnom} !"]);
    });

    it("refuse une liste de surnoms vide, une réplique vide ou trop longue, trop de répliques", () => {
        expect(hostSettingsSchema.safeParse({ ...valid, nicknames: [] }).success).toBe(false);
        expect(hostSettingsSchema.safeParse({ ...valid, intro: ["   "] }).success).toBe(false);
        expect(hostSettingsSchema.safeParse({ ...valid, intro: ["x".repeat(201)] }).success).toBe(false);
        expect(hostSettingsSchema.safeParse({ ...valid, outro: Array(21).fill("x") }).success).toBe(false);
        expect(hostSettingsSchema.safeParse({ ...valid, voice: "non" }).success).toBe(false);
    });
});
