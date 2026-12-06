import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DuelLobby, type DuelSeat } from "./duelLobby";

const seats: [DuelSeat, DuelSeat] = [{ socketId: "s1", userId: 1 }, { socketId: "s2" }];

function make() {
    const hooks = { startRules: vi.fn(), startGame: vi.fn(), expire: vi.fn(), forfeit: vi.fn(), changed: vi.fn() };
    const lobby = new DuelLobby({ kind: "POINTS", variant: 20 }, true, seats, hooks);
    lobby.bindName("s1", 1, "Ana");
    lobby.bindName("s2", undefined, "Bob");
    return { lobby, hooks };
}

describe("DuelLobby", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("réserve le salon aux deux sièges", () => {
        const { lobby } = make();
        expect(lobby.isSeat("s1")).toBe(true);
        expect(lobby.isSeat("autre", 1)).toBe(true);
        expect(lobby.isSeat("s3")).toBe(false);
        expect(lobby.isSeat("s3", 9)).toBe(false);
    });

    it("les deux prêts lancent les règles, puis la partie quand les deux ont fini", () => {
        const { lobby, hooks } = make();
        lobby.openReady();
        lobby.setReady("Ana");
        expect(hooks.startRules).not.toHaveBeenCalled();
        lobby.setReady("Bob");
        expect(hooks.startRules).toHaveBeenCalledOnce();
        lobby.rulesDone("Ana");
        expect(hooks.startGame).not.toHaveBeenCalled();
        lobby.rulesDone("Bob");
        lobby.rulesDone("Bob");
        expect(hooks.startGame).toHaveBeenCalledOnce();
    });

    it("l'info du lobby montre les prêts et la fin du compte à rebours", () => {
        const { lobby } = make();
        lobby.openReady();
        lobby.setReady("Ana");
        const info = lobby.toInfo();
        expect(info.ready).toEqual(["Ana"]);
        expect(info.readyEndsAt).toBe(Date.now() + 30_000);
        expect(info).toMatchObject({ format: { kind: "POINTS", variant: 20 }, ranked: true });
    });

    it("30 s sans les deux prêts : expire avec les prêts d'un côté, les autres de l'autre", () => {
        const { lobby, hooks } = make();
        lobby.openReady();
        lobby.setReady("Ana");
        vi.advanceTimersByTime(30_000);
        expect(hooks.expire).toHaveBeenCalledWith(["s1"], ["s2"]);
    });

    it("filet : la partie démarre 90 s après les règles même si l'un ne répond pas", () => {
        const { lobby, hooks } = make();
        lobby.openReady();
        lobby.setReady("Ana");
        lobby.setReady("Bob");
        lobby.rulesDone("Ana");
        vi.advanceTimersByTime(90_000);
        expect(hooks.startGame).toHaveBeenCalledOnce();
    });

    it("absence de 30 s en partie : forfait", () => {
        const { lobby, hooks } = make();
        lobby.playerLeft("Bob", true);
        vi.advanceTimersByTime(29_999);
        expect(hooks.forfeit).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(hooks.forfeit).toHaveBeenCalledWith("Bob");
    });

    it("retour avant 30 s : pas de forfait", () => {
        const { lobby, hooks } = make();
        lobby.playerLeft("Bob", true);
        vi.advanceTimersByTime(20_000);
        lobby.playerBack("Bob");
        vi.advanceTimersByTime(20_000);
        expect(hooks.forfeit).not.toHaveBeenCalled();
    });

    it("double absence : un seul forfait, celui du premier parti", () => {
        const { lobby, hooks } = make();
        lobby.playerLeft("Bob", true);
        vi.advanceTimersByTime(10_000);
        lobby.playerLeft("Ana", true);
        vi.advanceTimersByTime(60_000);
        expect(hooks.forfeit).toHaveBeenCalledOnce();
        expect(hooks.forfeit).toHaveBeenCalledWith("Bob");
    });

    it("hors partie, partir ne déclenche pas de forfait", () => {
        const { lobby, hooks } = make();
        lobby.playerLeft("Bob", false);
        vi.advanceTimersByTime(60_000);
        expect(hooks.forfeit).not.toHaveBeenCalled();
    });

    it("fin de partie : les minuteurs de forfait sont annulés", () => {
        const { lobby, hooks } = make();
        lobby.playerLeft("Bob", true);
        lobby.gameOver();
        vi.advanceTimersByTime(60_000);
        expect(hooks.forfeit).not.toHaveBeenCalled();
    });
});
