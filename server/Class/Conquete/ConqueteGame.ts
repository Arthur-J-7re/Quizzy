import type { Server } from "socket.io";
import {
    CONQUETE_EVENTS,
    CONQUETE_FIRST_PICK_MS,
    CONQUETE_PICK_MS,
    CONQUETE_REVEAL_MS,
    type ConqueteCellDef,
    type ConqueteFinished,
    type ConquetePhase,
    type ConqueteResult,
    type ConqueteSettings,
    type ConqueteState,
} from "../../../shared-types/conquete";
import { resolveIntrusAsQcm, verify } from "../../GameFunction/threadHelper";
import { enforceDccMode, revealQuestionForBroadcast, sanitizeQuestionForBroadcast } from "../../GameFunction/questionSanitizer";
import { nextTurn } from "../../function/cinqEtagesRules";
import { applyAnswer, colorIndexOf, conqueteRanking, countByOwner, dccForcedType, freeIndexes, isFree, randomFree } from "../../function/conqueteRules";
import PhaseTimerEngine, { ANSWER_GRACE_MS } from "../PhaseTimerEngine";
import logger from "../../utils/logger";

export interface ConqueteRanking {
    rank: number;
    name: string;
    score: number;
}

interface ConqueteConfig {
    size: number;
    cells: ConqueteCellDef[];
    settings: ConqueteSettings;
    hasReferee: boolean;
}

interface ConqueteDeps {
    getQuestions(ids: number[]): Promise<any[]>;
    /** Faux pour un joueur déconnecté : son tour est sauté. */
    isConnected(name: string): boolean;
    random?: () => number;
}

type Cell = { owner: string | null; gray: boolean };

/**
 * Moteur de Conquête : chacun son tour (ordre fixe), un joueur choisit une
 * case libre et répond seul ; une bonne réponse colorie la case et ses voisines.
 */
export default class ConqueteGame extends PhaseTimerEngine<ConquetePhase, ConqueteRanking> {
    private order: string[] = [];
    private colors: Record<string, number> = {};
    private turnIndex = -1;
    private cells: Cell[];
    /** Cases d'avant la dernière réponse : la correction de l'arbitre repart d'elles. */
    private cellsBefore: Cell[] = [];
    private correctCount: Record<string, number> = {};
    private questionsById = new Map<number, any>();
    private current: number | null = null;
    private currentQuestion: any = null;
    private lastResult: ConqueteResult | null = null;
    private readonly random: () => number;

    constructor(
        roomId: string,
        io: Server,
        private readonly config: ConqueteConfig,
        private readonly deps: ConqueteDeps,
    ) {
        super(roomId, io, "waiting", { error: CONQUETE_EVENTS.error });
        this.cells = config.cells.map(() => ({ owner: null, gray: false }));
        this.random = deps.random ?? Math.random;
    }

    public async start(order: string[]): Promise<void> {
        if (this.phase !== "waiting") return;
        this.order = [...order];
        this.colors = Object.fromEntries(order.map((n, i) => [n, colorIndexOf(n, i)]));
        this.correctCount = Object.fromEntries(order.map((n) => [n, 0]));
        const questions = await this.deps.getQuestions(this.config.cells.map((c) => c.question));
        for (const q of questions) if (q) this.questionsById.set(Number(q.question_id), q);
        this.beginTurn();
    }

    private turn(): string | null {
        return this.phase === "finished" || this.turnIndex < 0 ? null : this.order[this.turnIndex];
    }

    private beginTurn(): void {
        this.current = null;
        this.currentQuestion = null;
        this.lastResult = null;
        const next = freeIndexes(this.cells).length === 0 ? null : nextTurn(this.order, this.turnIndex, this.deps.isConnected);
        if (next === null) {
            this.finish();
            return;
        }
        const pickMs = this.turnIndex < 0 ? CONQUETE_FIRST_PICK_MS : CONQUETE_PICK_MS;
        this.turnIndex = next;
        this.phase = "pick";
        // Chrono lancé avant l'état : sinon `remainingMs` part à 0 et le client n'affiche pas de compte à rebours.
        this.startPhaseTimer(pickMs, () => {
            const cell = randomFree(this.cells, this.random);
            if (cell !== null) this.choose(cell);
        });
        this.broadcastState();
    }

    public pick(username: string, cell: unknown): void {
        if (this.phase !== "pick" || username !== this.turn()) return;
        if (typeof cell !== "number" || !Number.isInteger(cell) || cell < 0 || cell >= this.cells.length) return;
        if (!isFree(this.cells[cell])) return;
        this.choose(cell);
    }

    private ctx() {
        return { roomId: this.roomId, forcedType: dccForcedType(this.config.settings.dcc) };
    }

    private choose(cell: number): void {
        this.clearPhaseTimer();
        this.current = cell;
        const id = this.config.cells[cell].question;
        let question = this.questionsById.get(Number(id));
        if (!question) {
            // Question supprimée depuis la création du quizz : case grisée, tour suivant.
            logger.warn(`[conquete ${this.roomId}] question ${id} introuvable, case grisée`);
            this.cells = applyAnswer(this.cells, cell, this.config.size, this.turn()!, false).cells;
            this.beginTurn();
            return;
        }
        if (question.mode === "INTRUS") question = resolveIntrusAsQcm(question, `${this.roomId}:${question.question_id}:intrusAsQcm`);
        this.currentQuestion = question;
        this.phase = "question";
        this.io.to(this.roomId).emit(CONQUETE_EVENTS.question, {
            player: this.turn(),
            cell,
            durationMs: this.config.settings.answerMs,
            question: sanitizeQuestionForBroadcast(question, this.ctx()),
        });
        this.startPhaseTimer(this.config.settings.answerMs, () => this.resolve(null), ANSWER_GRACE_MS);
        this.broadcastState();
    }

    public answer(username: string, given: unknown): void {
        if (this.phase !== "question" || username !== this.turn()) return;
        this.resolve(given ?? null);
    }

    private resolve(raw: unknown): void {
        if (this.phase !== "question" || this.current === null) return;
        this.clearPhaseTimer();
        const player = this.turn()!;
        const given = raw === null ? null : enforceDccMode(this.currentQuestion, raw, this.ctx());
        let correct = false;
        if (given !== null) {
            try {
                correct = Boolean(verify(player, this.currentQuestion, given));
            } catch (error) {
                logger.error(`[conquete ${this.roomId}] vérification de réponse impossible`, error);
            }
        }
        this.cellsBefore = this.cells;
        if (correct) this.correctCount[player] += 1;
        this.phase = "reveal";
        this.applyAndAnnounce(player, this.current, given, correct);
        this.startPhaseTimer(CONQUETE_REVEAL_MS, () => this.beginTurn());
    }

    private applyAndAnnounce(player: string, cell: number, given: unknown, correct: boolean): void {
        const applied = applyAnswer(this.cellsBefore, cell, this.config.size, player, correct);
        this.cells = applied.cells;
        this.lastResult = {
            player, cell, given, correct, painted: applied.painted,
            question: revealQuestionForBroadcast(this.currentQuestion, this.ctx()),
            counts: this.counts(),
        };
        this.io.to(this.roomId).emit(CONQUETE_EVENTS.result, this.lastResult);
        this.broadcastState();
    }

    /** Arbitre : inverse le verdict d'une réponse libre (FREE, ou DCC en Cash) pendant la pause. */
    public overrideAnswer(username: string, correct: boolean): void {
        const last = this.lastResult;
        if (!this.config.hasReferee || this.phase !== "reveal" || !last || last.player !== username || last.correct === correct) return;
        const q = this.currentQuestion;
        const givenMode = last.given && typeof last.given === "object" ? (last.given as { mode?: unknown }).mode : undefined;
        if (!(q?.mode === "FREE" || (q?.mode === "DCC" && givenMode === "CASH"))) return;
        this.correctCount[username] += correct ? 1 : -1;
        this.applyAndAnnounce(username, last.cell, last.given, correct);
    }

    private counts(): Record<string, number> {
        return { ...Object.fromEntries(this.order.map((n) => [n, 0])), ...countByOwner(this.cells) };
    }

    private finish(): void {
        this.clearPhaseTimer();
        this.phase = "finished";
        this.current = null;
        this.broadcastState();
        this.io.to(this.roomId).emit(CONQUETE_EVENTS.finished, { counts: this.counts(), correct: { ...this.correctCount } } satisfies ConqueteFinished);
        this.finishWith(conqueteRanking(this.order, this.counts(), this.correctCount));
    }

    private buildState(): ConqueteState {
        return {
            phase: this.phase,
            turn: this.turn(),
            order: [...this.order],
            size: this.config.size,
            cells: this.cells.map((c, i) => ({ hint: isFree(c) ? this.config.cells[i].hint : null, owner: c.owner, gray: c.gray })),
            colors: { ...this.colors },
            counts: this.counts(),
            correct: { ...this.correctCount },
            current: this.current,
            remainingMs: this.remainingMs() ?? 0,
            settings: this.config.settings,
        };
    }

    public broadcastState(): void {
        this.io.to(this.roomId).emit(CONQUETE_EVENTS.state, this.buildState());
    }

    /** Reconnexion : l'état, et la question en cours si on est en train d'y répondre. */
    public sendStateTo(username: string): void {
        this.emitTo(username, CONQUETE_EVENTS.state, this.buildState());
        if (this.phase === "question" && this.current !== null && this.currentQuestion) {
            this.emitTo(username, CONQUETE_EVENTS.question, {
                player: this.turn(), cell: this.current,
                durationMs: this.remainingMs() ?? this.config.settings.answerMs,
                question: sanitizeQuestionForBroadcast(this.currentQuestion, this.ctx()),
            });
        }
    }

    /** Spectateur `/show`. */
    public sendPublicStateTo(socketId: string): void {
        this.io.to(socketId).emit(CONQUETE_EVENTS.state, this.buildState());
    }
}
