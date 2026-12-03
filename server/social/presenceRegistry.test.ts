import { describe, expect, it } from "vitest";
import { PresenceRegistry } from "./presenceRegistry";

describe("PresenceRegistry", () => {
    it("un compte sans onglet est hors ligne", () => {
        expect(new PresenceRegistry().statusOf(1)).toBe("offline");
    });

    it("signale le passage en ligne, puis hors ligne à la fermeture du dernier onglet", () => {
        const r = new PresenceRegistry();
        expect(r.set(1, "a", "online")).toBe("online");
        expect(r.set(1, "b", "online")).toBeNull();
        expect(r.remove(1, "a")).toBeNull();
        expect(r.statusOf(1)).toBe("online");
        expect(r.remove(1, "b")).toBe("offline");
    });

    it("absent seulement si tous les onglets le sont", () => {
        const r = new PresenceRegistry();
        r.set(1, "a", "online");
        r.set(1, "b", "online");
        expect(r.set(1, "a", "away")).toBeNull();
        expect(r.statusOf(1)).toBe("online");
        expect(r.set(1, "b", "away")).toBe("away");
        expect(r.set(1, "a", "online")).toBe("online");
    });

    it("fermer l'onglet actif d'un compte resté ouvert ailleurs en arrière-plan le passe absent", () => {
        const r = new PresenceRegistry();
        r.set(1, "a", "online");
        r.set(1, "b", "away");
        expect(r.remove(1, "a")).toBe("away");
    });

    it("ignore un onglet inconnu", () => {
        const r = new PresenceRegistry();
        expect(r.remove(1, "x")).toBeNull();
    });

    it("compte les comptes connectés, pas les onglets", () => {
        const r = new PresenceRegistry();
        r.set(1, "a", "online");
        r.set(1, "b", "away");
        r.set(2, "c", "away");
        expect(r.onlineCount()).toBe(2);
        r.remove(2, "c");
        expect(r.onlineCount()).toBe(1);
    });
});
