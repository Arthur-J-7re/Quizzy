import { describe, it, expect } from "vitest";
import { MatchQueue, type QueueEntry } from "./matchQueue";

const e = (socketId: string, extra: Partial<QueueEntry> = {}): QueueEntry =>
    ({ socketId, format: { kind: "POINTS", variant: 20 }, ranked: false, since: 0, ...extra });

describe("MatchQueue", () => {
    it("apparie deux joueurs du même format", () => {
        const q = new MatchQueue();
        expect(q.enqueue(e("a"))).toBeNull();
        expect(q.enqueue(e("b"))?.map((x) => x.socketId)).toEqual(["a", "b"]);
        expect(q.size()).toBe(0);
    });

    it("n'apparie pas des variantes ou des files différentes", () => {
        const q = new MatchQueue();
        q.enqueue(e("a"));
        expect(q.enqueue(e("b", { format: { kind: "POINTS", variant: 25 } }))).toBeNull();
        expect(q.enqueue(e("c", { ranked: true, userId: 3 }))).toBeNull();
        expect(q.size()).toBe(3);
    });

    it("même userId jamais apparié avec lui-même", () => {
        const q = new MatchQueue();
        q.enqueue(e("a", { ranked: true, userId: 7 }));
        expect(q.enqueue(e("b", { ranked: true, userId: 7 }))).toBeNull();
    });

    it("refuse un invité en classé", () => {
        expect(() => new MatchQueue().enqueue(e("a", { ranked: true }))).toThrow("Connecte-toi pour jouer en classé.");
    });

    it("front : le joueur remis en file passe en tête", () => {
        const q = new MatchQueue();
        // b et c sont le même compte : c ne peut pas être apparié à b, il attend devant lui.
        q.enqueue(e("b", { userId: 1 }));
        expect(q.enqueue(e("c", { userId: 1 }), { front: true })).toBeNull();
        expect(q.enqueue(e("d", { userId: 3 }))?.[0].socketId).toBe("c");
    });

    it("removeSocket sort le joueur de la file", () => {
        const q = new MatchQueue();
        q.enqueue(e("a"));
        expect(q.removeSocket("a")).toBe(true);
        expect(q.removeSocket("a")).toBe(false);
        expect(q.enqueue(e("b"))).toBeNull();
    });

    it("se réinscrire change de file au lieu de doubler", () => {
        const q = new MatchQueue();
        q.enqueue(e("a"));
        q.enqueue(e("a", { format: { kind: "BR", variant: 3 } }));
        expect(q.size()).toBe(1);
    });
});
