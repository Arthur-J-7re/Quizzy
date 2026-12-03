import type { PresenceStatus } from "../../shared-types/social";

/**
 * Présence des comptes connectés, en mémoire. Un même compte peut avoir
 * plusieurs onglets ouverts : il est « en ligne » si l'un d'eux l'est,
 * « absent » si tous le sont, « hors ligne » quand le dernier se ferme.
 * shortcut: perdue au redémarrage et propre à l'instance, comme les salons.
 */
export class PresenceRegistry {
    private readonly sockets = new Map<number, Map<string, "online" | "away">>();

    statusOf(userId: number): PresenceStatus {
        const tabs = this.sockets.get(userId);
        if (!tabs || tabs.size === 0) return "offline";
        for (const s of tabs.values()) if (s === "online") return "online";
        return "away";
    }

    /** Comptes ayant au moins un onglet ouvert (en ligne ou absents). */
    onlineCount(): number {
        return this.sockets.size;
    }

    /** Enregistre l'état d'un onglet ; renvoie le nouveau statut du compte s'il a changé, sinon null. */
    set(userId: number, socketId: string, status: "online" | "away"): PresenceStatus | null {
        const before = this.statusOf(userId);
        let tabs = this.sockets.get(userId);
        if (!tabs) {
            tabs = new Map();
            this.sockets.set(userId, tabs);
        }
        tabs.set(socketId, status);
        const after = this.statusOf(userId);
        return after === before ? null : after;
    }

    /** Oublie un onglet fermé ; renvoie le nouveau statut du compte s'il a changé, sinon null. */
    remove(userId: number, socketId: string): PresenceStatus | null {
        const tabs = this.sockets.get(userId);
        if (!tabs?.has(socketId)) return null;
        const before = this.statusOf(userId);
        tabs.delete(socketId);
        if (tabs.size === 0) this.sockets.delete(userId);
        const after = this.statusOf(userId);
        return after === before ? null : after;
    }
}
