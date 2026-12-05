import { describe, it, expect } from "vitest";
import { SoloSessions } from "./soloSessions";

function make() {
    let t = 1_000_000;
    const clock = { now: () => t, advance: (ms: number) => { t += ms; } };
    return { sessions: new SoloSessions(clock.now), clock };
}

describe("SoloSessions", () => {
    it("mesure le temps restant côté serveur", () => {
        const { sessions, clock } = make();
        const s = sessions.create("user:1", [10, 11], 20000);
        sessions.serve(s);
        clock.advance(5000);
        expect(sessions.recordAnswer(s, "a", true).remainingMs).toBe(15000);
    });

    it("une seule réponse par question (double clic)", () => {
        const { sessions } = make();
        const s = sessions.create("user:1", [10, 11], 20000);
        sessions.serve(s);
        sessions.recordAnswer(s, "a", true);
        expect(() => sessions.recordAnswer(s, "b", false)).toThrow(expect.objectContaining({ status: 409 }));
        expect(s.answers).toHaveLength(1);
    });

    it("marge réseau acceptée, au-delà trop tard", () => {
        const { sessions, clock } = make();
        const s = sessions.create("user:1", [10, 11], 20000);
        sessions.serve(s);
        clock.advance(20400);
        expect(sessions.recordAnswer(s, "a", true).remainingMs).toBeLessThanOrEqual(0);
        sessions.serve(s);
        clock.advance(20700);
        expect(() => sessions.recordAnswer(s, "b", true)).toThrow("Trop tard");
    });

    it("redemander la question en cours ne remet pas le chrono à zéro", () => {
        const { sessions, clock } = make();
        const s = sessions.create("user:1", [10, 11], 20000);
        const first = sessions.serve(s)!;
        clock.advance(3000);
        const again = sessions.serve(s)!;
        expect(again).toEqual(first);
    });

    it("une question expirée compte sans réponse et n'est plus répondable", () => {
        const { sessions, clock } = make();
        const s = sessions.create("user:1", [10, 11], 20000);
        sessions.serve(s);
        clock.advance(25000);
        expect(sessions.serve(s)!.index).toBe(1);
        expect(s.answers[0]).toMatchObject({ question_id: 10, answeredAt: null, correct: false });
        clock.advance(1000);
        sessions.recordAnswer(s, "x", true);
        expect(s.answers).toHaveLength(2);
        expect(s.answers[1].question_id).toBe(11);
    });

    it("après la dernière question : plus rien à servir", () => {
        const { sessions } = make();
        const s = sessions.create("user:1", [10], 20000);
        sessions.serve(s);
        sessions.recordAnswer(s, "a", true);
        expect(sessions.serve(s)).toBeNull();
        expect(sessions.isFinished(s)).toBe(true);
    });

    it("sans chrono : passer une question la compte sans réponse", () => {
        const { sessions } = make();
        const s = sessions.create("guest:x", [10, 11], null);
        sessions.serve(s);
        expect(sessions.serve(s)!.index).toBe(1);
        expect(s.answers[0].answeredAt).toBeNull();
    });

    it("refuse la session d'un autre joueur", () => {
        const { sessions } = make();
        const s = sessions.create("user:1", [10], 20000);
        expect(() => sessions.get(s.id, "user:2")).toThrow(expect.objectContaining({ status: 403 }));
        expect(() => sessions.get("inconnu", "user:1")).toThrow(expect.objectContaining({ status: 404 }));
        expect(sessions.get(s.id, "user:1")).toBe(s);
    });

    it("oublie les sessions inactives", () => {
        const { sessions, clock } = make();
        const s = sessions.create("user:1", [10], null);
        clock.advance(3_600_001);
        sessions.sweep(3_600_000);
        expect(() => sessions.get(s.id, "user:1")).toThrow(expect.objectContaining({ status: 404 }));
    });
});
