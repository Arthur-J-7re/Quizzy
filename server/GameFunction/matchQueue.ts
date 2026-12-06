import { duelFormatKey, type DuelFormat } from "../../shared-types/duelMatch";

export interface QueueEntry {
    socketId: string;
    /** Compte du joueur (JWT) ; absent pour un invité. */
    userId?: number;
    format: DuelFormat;
    ranked: boolean;
    since: number;
}

/**
 * Files d'attente des duels au hasard, une par famille (classée ou libre),
 * mode et variante : deux joueurs ne se rencontrent que s'ils veulent
 * exactement le même duel. Tout en mémoire, comme les salons.
 */
export class MatchQueue {
    private readonly queues = new Map<string, QueueEntry[]>();

    private keyOf(entry: QueueEntry): string {
        return `${entry.ranked ? "classé" : "libre"}|${duelFormatKey(entry.format)}`;
    }

    /** Renvoie la paire [qui attendait, nouveau] si un adversaire est trouvé, sinon met le joueur en file. */
    public enqueue(entry: QueueEntry, opts: { front?: boolean } = {}): [QueueEntry, QueueEntry] | null {
        // Garde serveur : un invité ne peut pas fausser l'Elo par la file classée.
        if (entry.ranked && entry.userId === undefined) throw new Error("Connecte-toi pour jouer en classé.");
        this.removeSocket(entry.socketId);
        const key = this.keyOf(entry);
        const queue = this.queues.get(key) ?? [];
        // Un même compte ouvert dans deux onglets ne doit jamais s'affronter lui-même.
        const index = queue.findIndex((other) => entry.userId === undefined || other.userId !== entry.userId);
        if (index >= 0) {
            const [opponent] = queue.splice(index, 1);
            if (queue.length === 0) this.queues.delete(key);
            return [opponent, entry];
        }
        if (opts.front) queue.unshift(entry);
        else queue.push(entry);
        this.queues.set(key, queue);
        return null;
    }

    public removeSocket(socketId: string): boolean {
        for (const [key, queue] of this.queues) {
            const index = queue.findIndex((entry) => entry.socketId === socketId);
            if (index < 0) continue;
            queue.splice(index, 1);
            if (queue.length === 0) this.queues.delete(key);
            return true;
        }
        return false;
    }

    public size(): number {
        let total = 0;
        for (const queue of this.queues.values()) total += queue.length;
        return total;
    }
}
