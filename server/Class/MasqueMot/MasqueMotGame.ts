import type { Server } from "socket.io";
import {
    MASQUE_MOT_ABSENT_MS,
    MASQUE_MOT_EVENTS,
    MASQUE_MOT_SLOTS,
    endsWithQuestionMark,
    type MasqueMotPhase,
    type MasqueMotResult,
    type MasqueMotSettings,
    type MasqueMotState,
} from "../../../shared-types/masqueMot";
import PhaseTimerEngine, { ANSWER_GRACE_MS } from "../PhaseTimerEngine";
import { acceptedAnswers, isMasqueMotCorrect, masqueMotPoints } from "../../function/masqueMotRules";
import achievementManager from "../../function/achievementManager";
import type { MasqueMotRound } from "../../function/masqueMotQuestions";

interface Ranking { rank: number; name: string; score: number }

/** Le client de l'émetteur envoie lui-même la question à 0 s ; ce délai en plus ne sert qu'à un émetteur hors ligne. */
const MASK_FALLBACK_MS = 2000;

/**
 * Masque-mot : deux joueurs, rôles inversés à chaque manche. Le masquage se
 * fait sur le client de l'émetteur : le serveur ne reçoit que les cases
 * visibles, au moment de l'envoi, et le devineur ne voit jamais rien d'autre.
 */
export default class MasqueMotGame extends PhaseTimerEngine<MasqueMotPhase, Ranking> {
    private players: [string, string] = ["", ""];
    private roundIndex = -1;
    private score = 0;
    private visible: number[] = [];
    private answered = false;
    private results: MasqueMotResult[] = [];
    private paused = false;
    private absent = new Set<string>();
    private abortTimer?: NodeJS.Timeout;
    /** Minuteur de phase suspendu pendant une absence : à relancer avec son temps restant. */
    private pendingTimer: { remaining: number; grace: number; onEnd: () => void } | null = null;
    private userIds: [number | undefined, number | undefined] = [undefined, undefined];
    private activeTimer: { grace: number; onEnd: () => void } | null = null;

    constructor(roomId: string, io: Server, private readonly settings: MasqueMotSettings, private readonly rounds: MasqueMotRound[]) {
        super(roomId, io, "waiting", { error: MASQUE_MOT_EVENTS.error });
    }

    public start(players: [string, string], userIds: [number | undefined, number | undefined] = [undefined, undefined]): void {
        if (this.phase !== "waiting") return;
        this.players = players;
        this.userIds = userIds;
        this.startRound(0);
    }

    private get round(): MasqueMotRound { return this.rounds[this.roundIndex]; }
    private get emitter(): string { return this.players[this.roundIndex % 2]; }
    private get guesser(): string { return this.players[(this.roundIndex + 1) % 2]; }
    private get total(): number { return Math.min(this.settings.rounds, this.rounds.length); }

    private startRound(index: number): void {
        this.roundIndex = index;
        this.visible = [];
        this.answered = false;
        this.phase = "masking";
        if (this.settings.maskMs) this.timer(this.settings.maskMs, () => this.applyReveal(this.round.words.map((_, i) => i)), ANSWER_GRACE_MS + MASK_FALLBACK_MS);
        else this.stopTimer();
        this.broadcastState();
        this.sendMasking(this.emitter);
    }

    public reveal(username: string, visible: unknown): void {
        if (this.phase !== "masking" || this.paused || username !== this.emitter || !Array.isArray(visible)) return;
        const words = this.round.words.length;
        const kept = [...new Set(visible.filter((i): i is number => Number.isInteger(i) && i >= 0 && i < words))].sort((a, b) => a - b);
        this.applyReveal(kept);
    }

    private applyReveal(visible: number[]): void {
        this.visible = visible;
        this.phase = "guessing";
        if (this.settings.guessMs) this.timer(this.settings.guessMs, () => this.resolve(""), ANSWER_GRACE_MS);
        else this.stopTimer();
        this.broadcastState();
        this.sendRevealed(this.guesser);
        this.sendRevealed(this.emitter);
    }

    public answer(username: string, given: unknown): void {
        if (this.phase !== "guessing" || this.paused || username !== this.guesser || this.answered) return;
        this.resolve(String(given ?? "").slice(0, 200));
    }

    private resolve(given: string): void {
        if (this.answered) return;
        this.answered = true;
        this.stopTimer();
        const correct = isMasqueMotCorrect(this.round.question, given);
        const points = masqueMotPoints(this.visible.length, correct);
        this.score += points;
        const result: MasqueMotResult = {
            round: this.roundIndex + 1,
            total: this.total,
            emitter: this.emitter,
            guesser: this.guesser,
            words: this.round.words,
            ask: this.ask(),
            visible: this.visible,
            correctAnswer: acceptedAnswers(this.round.question)[0] ?? "",
            given,
            correct,
            points,
            score: this.score,
        };
        this.results.push(result);
        this.phase = "reveal";
        this.broadcastState();
        this.io.to(this.roomId).emit(MASQUE_MOT_EVENTS.result, result);
    }

    /** Le premier des deux qui clique « Manche suivante » lance la suite. */
    public next(username: string): void {
        if (this.phase !== "reveal" || this.paused || !this.players.includes(username)) return;
        if (this.roundIndex + 1 < this.total) this.startRound(this.roundIndex + 1);
        else this.finish();
    }

    private finish(): void {
        this.phase = "finished";
        this.stopTimer();
        this.broadcastState();
        this.io.to(this.roomId).emit(MASQUE_MOT_EVENTS.finished, { score: this.score, rounds: this.results });
        this.countAchievements();
        this.finishWith(this.ranking());
    }

    /** Fin normale seulement (jamais `abort`) ; un succès raté ne doit pas bloquer la fin de partie. */
    private countAchievements(): void {
        const perfect = this.total >= 10 && this.results.length === this.total && this.results.every((r) => r.correct);
        // Deux comptes distincts exigés : pas de farm avec son propre onglet invité.
        const [a, b] = this.userIds;
        if (a === undefined || b === undefined || a === b) return;
        for (const id of this.userIds) {
            if (id === undefined) continue;
            void achievementManager.increment(id, "masqueMotPlayed");
            if (perfect) void achievementManager.increment(id, "masqueMotPerfect");
        }
    }

    private ranking(): Ranking[] {
        return this.players.map((name) => ({ rank: 1, name, score: this.score }));
    }

    // ------------------------------------------------------------- présence

    public setPresence(username: string, present: boolean): void {
        if (!this.players.includes(username) || this.phase === "waiting" || this.phase === "finished") return;
        if (present) this.absent.delete(username);
        else this.absent.add(username);
        if (!present && !this.paused) {
            this.paused = true;
            const remaining = this.remainingMs();
            if (this.activeTimer && remaining !== undefined) this.pendingTimer = { remaining, ...this.activeTimer };
            this.clearPhaseTimer();
            this.abortTimer = setTimeout(() => this.abort(username), MASQUE_MOT_ABSENT_MS);
            this.broadcastState();
        } else if (present && this.paused && this.absent.size === 0) {
            this.paused = false;
            if (this.abortTimer) clearTimeout(this.abortTimer);
            this.abortTimer = undefined;
            const pending = this.pendingTimer;
            this.pendingTimer = null;
            if (pending) this.timer(pending.remaining, pending.onEnd, pending.grace);
            this.broadcastState();
        }
    }

    private abort(username: string): void {
        this.abortTimer = undefined;
        this.phase = "finished";
        this.stopTimer();
        this.io.to(this.roomId).emit(MASQUE_MOT_EVENTS.aborted, { message: `${username} est parti : partie arrêtée.` });
        this.finishWith(this.ranking());
    }

    public override dispose(): void {
        super.dispose();
        if (this.abortTimer) clearTimeout(this.abortTimer);
        this.abortTimer = undefined;
    }

    // ------------------------------------------------------------- diffusion

    public sendStateTo(username: string): void {
        if (this.phase === "waiting") return;
        this.emitTo(username, MASQUE_MOT_EVENTS.state, this.state());
        if (this.phase === "masking" && username === this.emitter) this.sendMasking(username);
        if (this.phase === "guessing") this.sendRevealed(username);
    }

    private state(): MasqueMotState {
        return {
            phase: this.phase,
            round: this.roundIndex + 1,
            total: this.total,
            emitter: this.emitter,
            guesser: this.guesser,
            score: this.score,
            paused: this.paused,
            remainingMs: this.paused ? this.pendingTimer?.remaining : this.remainingMs(),
            theme: this.settings.showTheme ? this.round?.theme ?? null : null,
        };
    }

    private broadcastState(): void {
        this.io.to(this.roomId).emit(MASQUE_MOT_EVENTS.state, this.state());
    }

    private sendMasking(username: string): void {
        this.emitTo(username, MASQUE_MOT_EVENTS.masking, {
            round: this.roundIndex + 1,
            total: this.total,
            words: this.round.words,
            theme: this.settings.showTheme ? this.round.theme : null,
            ask: this.ask(),
        });
    }

    private sendRevealed(username: string): void {
        const slots = Array.from({ length: MASQUE_MOT_SLOTS }, (_, i) => (this.visible.includes(i) ? this.round.words[i] ?? null : null));
        this.emitTo(username, MASQUE_MOT_EVENTS.revealed, username === this.emitter
            ? { slots, ask: this.ask(), answer: acceptedAnswers(this.round.question)[0] ?? "" }
            : { slots, ask: this.ask() });
    }

    private ask(): boolean {
        return endsWithQuestionMark(this.round.question?.title);
    }

    // --------------------------------------------------------------- timers

    private timer(durationMs: number, onEnd: () => void, grace: number): void {
        this.activeTimer = { grace, onEnd };
        this.startPhaseTimer(durationMs, () => { this.activeTimer = null; onEnd(); }, grace);
    }

    private stopTimer(): void {
        this.activeTimer = null;
        this.clearPhaseTimer();
    }
}
