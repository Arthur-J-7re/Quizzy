import { describe, it, expect } from "vitest";
import PhaseTimerEngine from "./PhaseTimerEngine";

class Probe extends PhaseTimerEngine<"idle", never> {
    constructor(io: any) {
        super("room1", io, "idle", { error: "probe:error" } as any);
    }
    public send(name: string) {
        this.emitTo(name, "probe:state", { ok: true });
    }
}

describe("PhaseTimerEngine.emitTo", () => {
    it("envoie à tous les sockets d'une équipe, à aucun si la liste est vide", () => {
        const targets: unknown[] = [];
        const io: any = { to: (t: unknown) => { targets.push(t); return { emit: () => {} }; } };
        const probe = new Probe(io);
        probe.setSocketIdResolver((name) => (name === "team-rouge" ? ["s1", "s2"] : name === "vide" ? [] : "s3"));
        probe.send("team-rouge");
        probe.send("vide");
        probe.send("ana");
        expect(targets).toEqual([["s1", "s2"], "s3"]);
    });
});
