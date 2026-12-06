import { DUEL_FORFEIT_MS, DUEL_READY_MS, type DuelFormat, type DuelRoomInfo } from "../../shared-types/duelMatch";

export interface DuelSeat {
    socketId: string;
    userId?: number;
}

export interface DuelLobbyHooks {
    startRules(): void;
    startGame(): void;
    /** Délai « Prêt » écoulé : sockets prêts d'un côté, les autres de l'autre. */
    expire(readySocketIds: string[], idleSocketIds: string[]): void;
    forfeit(loserName: string): void;
    changed(): void;
}

/** Filet : un joueur dont le client ne signale jamais la fin des règles ne bloque pas l'autre. */
const RULES_FALLBACK_MS = 90_000;

/**
 * Lobby d'un duel issu de la file d'attente : pas de chef, la partie démarre
 * quand les deux joueurs sont prêts puis ont fini (ou passé) les règles.
 * Aucune dépendance socket ni base : les effets passent par les hooks.
 */
export class DuelLobby {
    public elo: Record<string, number> = {};
    /** Au moins une partie jouée : quitter le salon prive alors l'autre de sa revanche. */
    public playedOnce = false;

    private readonly names = new Map<string, string>(); // socketId du siège → pseudo
    private ready = new Set<string>();
    private rulesFinished = new Set<string>();
    private readyEndsAt: number | null = null;
    private readyTimer?: NodeJS.Timeout;
    private rulesTimer?: NodeJS.Timeout;
    private gameStarted = false;
    private readonly forfeitTimers = new Map<string, NodeJS.Timeout>();
    private forfeitDeclared = false;

    constructor(
        public readonly format: DuelFormat,
        public readonly ranked: boolean,
        private readonly seats: [DuelSeat, DuelSeat],
        private readonly hooks: DuelLobbyHooks,
        private readonly now: () => number = Date.now,
    ) {}

    /** Le même compte peut revenir depuis un autre onglet ; un invité, seulement depuis son socket. */
    public isSeat(socketId: string, userId?: number): boolean {
        return this.seats.some((seat) => seat.socketId === socketId || (userId !== undefined && seat.userId === userId));
    }

    /** Elo des comptes des deux sièges (duel classé), recopié par pseudo une fois les joueurs entrés. */
    public setUserElo(eloByUser: Map<number, number>): void {
        this.eloByUser = eloByUser;
        this.refreshElo();
    }

    private eloByUser = new Map<number, number>();

    private refreshElo(): void {
        const elo: Record<string, number> = {};
        for (const seat of this.seats) {
            const name = this.names.get(seat.socketId);
            const value = seat.userId === undefined ? undefined : this.eloByUser.get(seat.userId);
            if (name !== undefined && value !== undefined) elo[name] = value;
        }
        this.elo = elo;
    }

    public bindName(socketId: string, userId: number | undefined, name: string): void {
        const seat = this.seats.find((s) => s.socketId === socketId || (userId !== undefined && s.userId === userId));
        if (!seat) return;
        // Entré depuis un autre onglet du même compte : c'est ce socket qu'il faudra prévenir.
        this.names.delete(seat.socketId);
        seat.socketId = socketId;
        this.names.set(socketId, name);
        this.refreshElo();
    }

    public seatOf(name: string): DuelSeat | undefined {
        return this.seats.find((seat) => this.names.get(seat.socketId) === name);
    }

    public openReady(): void {
        this.clearReadyTimer();
        this.ready = new Set();
        this.rulesFinished = new Set();
        this.gameStarted = false;
        this.forfeitDeclared = false;
        this.readyEndsAt = this.now() + DUEL_READY_MS;
        this.readyTimer = setTimeout(() => this.expireReady(), DUEL_READY_MS);
        this.hooks.changed();
    }

    public setReady(name: string): void {
        if (this.readyEndsAt === null || !this.isPlayer(name)) return;
        this.ready.add(name);
        if (this.ready.size < 2) {
            this.hooks.changed();
            return;
        }
        this.clearReadyTimer();
        this.hooks.changed();
        this.rulesTimer = setTimeout(() => this.launch(), RULES_FALLBACK_MS);
        this.hooks.startRules();
    }

    public rulesDone(name: string): void {
        if (this.ready.size < 2 || !this.isPlayer(name)) return;
        this.rulesFinished.add(name);
        if (this.rulesFinished.size >= 2) this.launch();
    }

    public playerLeft(name: string, inGame: boolean): void {
        if (!inGame || this.forfeitDeclared || this.forfeitTimers.has(name)) return;
        this.forfeitTimers.set(name, setTimeout(() => {
            this.forfeitTimers.delete(name);
            if (this.forfeitDeclared) return;
            this.forfeitDeclared = true;
            this.clearForfeitTimers();
            this.hooks.forfeit(name);
        }, DUEL_FORFEIT_MS));
    }

    public playerBack(name: string): void {
        const timer = this.forfeitTimers.get(name);
        if (timer) clearTimeout(timer);
        this.forfeitTimers.delete(name);
    }

    public gameOver(): void {
        this.playedOnce = true;
        this.clearForfeitTimers();
    }

    public toInfo(): DuelRoomInfo {
        return { format: this.format, ranked: this.ranked, ready: [...this.ready], readyEndsAt: this.readyEndsAt, elo: this.elo };
    }

    public dispose(): void {
        this.clearReadyTimer();
        if (this.rulesTimer) clearTimeout(this.rulesTimer);
        this.clearForfeitTimers();
    }

    private isPlayer(name: string): boolean {
        return [...this.names.values()].includes(name);
    }

    private launch(): void {
        if (this.gameStarted) return;
        this.gameStarted = true;
        if (this.rulesTimer) clearTimeout(this.rulesTimer);
        this.hooks.startGame();
    }

    private expireReady(): void {
        this.readyTimer = undefined;
        this.readyEndsAt = null;
        const readySockets: string[] = [];
        const idleSockets: string[] = [];
        for (const seat of this.seats) {
            const name = this.names.get(seat.socketId);
            (name !== undefined && this.ready.has(name) ? readySockets : idleSockets).push(seat.socketId);
        }
        this.hooks.expire(readySockets, idleSockets);
    }

    private clearReadyTimer(): void {
        if (this.readyTimer) clearTimeout(this.readyTimer);
        this.readyTimer = undefined;
        this.readyEndsAt = null;
    }

    private clearForfeitTimers(): void {
        for (const timer of this.forfeitTimers.values()) clearTimeout(timer);
        this.forfeitTimers.clear();
    }
}
