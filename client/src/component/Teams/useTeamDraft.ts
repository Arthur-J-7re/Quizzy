import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { TEAM_ACTIONS, TEAM_EVENTS, type TeamDraftRelay } from "shared-types";

/**
 * Réponse commune d'un salon en équipes : la sélection en cours de chacun est
 * relayée à ses coéquipiers (le serveur ne l'envoie qu'à eux). Hors équipe,
 * pas de socket dans le contexte : le hook ne fait rien.
 */
export const TeamDraftContext = createContext<Socket | null>(null);

// Le serveur ignore un envoi moins de 100 ms après le précédent : on attend
// une courte pause (frappe libre) pour que la dernière valeur parte toujours.
const SEND_DELAY_MS = 150;

export function useTeamDraft(title: string) {
    const socket = useContext(TeamDraftContext);
    // Sélection de chaque coéquipier pour cet intitulé (une autre question efface tout).
    const [drafts, setDrafts] = useState<{ title: string; byPlayer: Record<string, string | number> }>({ title, byPlayer: {} });
    const timer = useRef<number | undefined>(undefined);

    useEffect(() => {
        if (!socket) return;
        const onDraft = (d: TeamDraftRelay) => {
            if (d.title !== title) return;
            setDrafts((prev) => ({ title, byPlayer: { ...(prev.title === title ? prev.byPlayer : {}), [d.from]: d.value } }));
        };
        socket.on(TEAM_EVENTS.draft, onDraft);
        return () => {
            socket.off(TEAM_EVENTS.draft, onDraft);
            window.clearTimeout(timer.current);
        };
    }, [socket, title]);

    const send = (value: string | number) => {
        if (!socket) return;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => socket.emit(TEAM_ACTIONS.draft, { title, value }), SEND_DELAY_MS);
    };

    const current = drafts.title === title ? drafts.byPlayer : {};
    return {
        active: Boolean(socket),
        drafts: Object.entries(current).map(([from, value]) => ({ from, value })),
        send,
    };
}
