import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./room", () => ({ default: { start: vi.fn() } }));
import room from "./room";
import threadSocket from "./ThreadFunction";

const fakeSocket = (data: Record<string, unknown>) => {
    const handlers: Record<string, (payload?: unknown) => void> = {};
    return { data, handlers, on: (event: string, fn: (payload?: unknown) => void) => { handlers[event] = fn; } };
};

describe("startGame", () => {
    beforeEach(() => { vi.mocked(room.start).mockClear(); });

    it("ignore le pseudo du payload : l'identité vient de socket.data", () => {
        const socket = fakeSocket({ room_id: "R1", username: "intrus" });
        threadSocket({}, socket as any);
        socket.handlers.startGame({ room_id: "R1", username: "createur" });
        expect(room.start).toHaveBeenCalledWith("R1", "intrus");
    });

    it("ne fait rien pour un socket qui n'a pas rejoint de salon", () => {
        const socket = fakeSocket({});
        threadSocket({}, socket as any);
        socket.handlers.startGame({ room_id: "R1", username: "createur" });
        expect(room.start).not.toHaveBeenCalled();
    });
});
