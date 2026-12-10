import type { ReactNode } from "react";
import type { Socket } from "socket.io-client";
import { TeamDraftContext } from "./useTeamDraft";

export function TeamDraftProvider({ socket, children }: { socket: Socket | null; children: ReactNode }) {
    return <TeamDraftContext.Provider value={socket}>{children}</TeamDraftContext.Provider>;
}

