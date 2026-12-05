import { describe, it, expect } from "vitest";
import { eloAfter, kFactor, ELO_START } from "./elo";

describe("Elo façon échecs (FIDE)", () => {
    it("part de 1000", () => expect(ELO_START).toBe(1000));
    it("victoire entre égaux, nouveaux joueurs : +20", () => expect(eloAfter(1000, 1000, 1, 0)).toBe(1020));
    it("défaite entre égaux, joueur établi : −10", () => expect(eloAfter(1000, 1000, 0, 30)).toBe(990));
    it("battre plus fort rapporte plus", () => expect(eloAfter(1000, 1400, 1, 0)).toBe(1036));
    it("perdre contre plus faible coûte plus", () => expect(eloAfter(1400, 1000, 0, 30)).toBe(1382));
    it("égalité : +0", () => expect(eloAfter(1200, 1000, 0.5, 3)).toBe(1200));
    it("K passe de 40 à 20 au 30e duel", () => {
        expect(kFactor(29)).toBe(40);
        expect(kFactor(30)).toBe(20);
    });
});
