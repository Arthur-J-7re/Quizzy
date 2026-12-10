import type { Server } from "socket.io";
import {
    CINQ_ETAGES_EVENTS,
    CINQ_ETAGES_PICK_MS,
    CINQ_ETAGES_REVEAL_MS,
    CINQ_ETAGES_RUNGS,
    cellOf,
    type CinqEtagesPhase,
    type CinqEtagesResult,
    type CinqEtagesSettings,
    type CinqEtagesState,
    type CinqEtagesTheme,
} from "../../../shared-types/cinqEtages";
import { resolveIntrusAsQcm, verify } from "../../GameFunction/threadHelper";
import { enforceDccMode, revealQuestionForBroadcast, sanitizeQuestionForBroadcast } from "../../GameFunction/questionSanitizer";
import { autoPick, dccForcedType, isOver, nextTurn, pointsFor } from "../../function/cinqEtagesRules";
import PhaseTimerEngine, { ANSWER_GRACE_MS } from "../PhaseTimerEngine";
import logger from "../../utils/logger";

export interface CinqEtagesRanking {
    rank: number;
    name: string;
    score: number;
}

interface CinqEtagesConfig {
    themes: CinqEtagesTheme[];
    settings: CinqEtagesSettings;
    hasReferee: boolean;
}

interface CinqEtagesDeps {
    getQuestions(ids: number[]): Promise<any[]>;
    /** Faux pour un joueur déconnecté : son tour est sauté. */
    isConnected(name: string): boolean;
}

/**
 * Moteur de Cinq Étages : chacun son tour (ordre fixe), un joueur choisit un
 * barreau et répond seul ; les autres regardent. Pas de réponse simultanée,
 * donc pas de file de soumissions : une seule réponse attendue à la fois.
 */
export default class CinqEtagesGame extends PhaseTimerEngine<CinqEtagesPhase, CinqEtagesRanking> {
    private order: string[] = [];
    private turnIndex = -1;
    private scores: Record<string, number> = {};
    private played: boolean[][];
    private questionsById = new Map<number, any>();
    private current: { theme: number; rung: number } | null = null;
    private currentQuestion: any = null;
    private lastResult: CinqEtagesResult | null = null;

    constructor(
        roomId: string,
        io: Server,
        private readonly config: CinqEtagesConfig,
        private readonly deps: CinqEtagesDeps,
    ) {
        super(roomId, io, "waiting", { error: CINQ_ETAGES_EVENTS.error });
        this.played = config.themes.map(() => Array(CINQ_ETAGES_RUNGS).fill(false));
    }

    public async start(order: string[]): Promise<void> {
        if (this.phase !== "waiting") return;
        this.order = [...order];
        this.scores = Object.fromEntries(order.map((n) => [n, 0]));
        const questions = await this.deps.getQuestions(this.config.themes.flatMap((t) => t.questions));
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
        const next = isOver(this.played, this.order.length) ? null : nextTurn(this.order, this.turnIndex, this.deps.isConnected);
        if (next === null) {
            this.finish();
            return;
        }
        this.turnIndex = next;
        this.phase = "pick";
        // Chrono lancé avant l'état : sinon `remainingMs` part à 0 et le client n'affiche pas de compte à rebours.
        this.startPhaseTimer(CINQ_ETAGES_PICK_MS, () => {
            const cell = autoPick(this.played);
            if (cell) this.choose(cell.theme, cell.rung);
        });
        this.broadcastState();
    }

    public pick(username: string, cell: unknown): void {
        if (this.phase !== "pick" || username !== this.turn()) return;
        if (typeof cell !== "number" || !Number.isInteger(cell) || cell < 0) return;
        const { theme, rung } = cellOf(cell);
        if (this.played[theme]?.[rung] !== false) return;
        this.choose(theme, rung);
    }

    private ctx() {
        return { roomId: this.roomId, forcedType: dccForcedType(this.config.settings.dcc, this.current?.rung ?? 0) };
    }

    private choose(theme: number, rung: number): void {
        this.clearPhaseTimer();
        this.played[theme][rung] = true;
        this.current = { theme, rung };
        const id = this.config.themes[theme].questions[rung];
        let question = this.questionsById.get(Number(id));
        if (!question) {
            // Question supprimée depuis la création du quizz : barreau perdu, tour suivant.
            logger.warn(`[cinq-etages ${this.roomId}] question ${id} introuvable, barreau sauté`);
            this.beginTurn();
            return;
        }
        if (question.mode === "INTRUS") question = resolveIntrusAsQcm(question, `${this.roomId}:${question.question_id}:intrusAsQcm`);
        this.currentQuestion = question;
        this.phase = "question";
        this.io.to(this.roomId).emit(CINQ_ETAGES_EVENTS.question, {
            player: this.turn(),
            theme,
            rung,
            value: rung + 1,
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
        if (this.phase !== "question" || !this.current) return;
        this.clearPhaseTimer();
        const player = this.turn()!;
        const given = raw === null ? null : enforceDccMode(this.currentQuestion, raw, this.ctx());
        let correct = false;
        if (given !== null) {
            try {
                correct = Boolean(verify(player, this.currentQuestion, given));
            } catch (error) {
                logger.error(`[cinq-etages ${this.roomId}] vérification de réponse impossible`, error);
            }
        }
        const value = this.current.rung + 1;
        const points = pointsFor(value, correct, this.config.settings.penalty);
        this.scores[player] += points;
        this.phase = "reveal";
        this.lastResult = {
            player, theme: this.current.theme, rung: this.current.rung, value, given, correct, points,
            question: revealQuestionForBroadcast(this.currentQuestion, this.ctx()),
            scores: { ...this.scores },
        };
        this.io.to(this.roomId).emit(CINQ_ETAGES_EVENTS.result, this.lastResult);
        this.broadcastState();
        this.startPhaseTimer(CINQ_ETAGES_REVEAL_MS, () => this.beginTurn());
    }

    /** Arbitre : inverse le verdict d'une réponse libre (FREE, ou DCC en Cash) pendant la pause. */
    public overrideAnswer(username: string, correct: boolean): void {
        const last = this.lastResult;
        if (!this.config.hasReferee || this.phase !== "reveal" || !last || last.player !== username || last.correct === correct) return;
        const q = this.currentQuestion;
        const givenMode = last.given && typeof last.given === "object" ? (last.given as { mode?: unknown }).mode : undefined;
        if (!(q?.mode === "FREE" || (q?.mode === "DCC" && givenMode === "CASH"))) return;
        const points = pointsFor(last.value, correct, this.config.settings.penalty);
        this.scores[username] += points - last.points;
        this.lastResult = { ...last, correct, points, scores: { ...this.scores } };
        this.io.to(this.roomId).emit(CINQ_ETAGES_EVENTS.result, this.lastResult);
        this.broadcastState();
    }

    private finish(): void {
        this.clearPhaseTimer();
        this.phase = "finished";
        this.current = null;
        const sorted = [...this.order].sort((a, b) => this.scores[b] - this.scores[a]);
        const ranking = sorted.map((name) => ({
            rank: sorted.findIndex((n) => this.scores[n] === this.scores[name]) + 1,
            name,
            score: this.scores[name],
        }));
        this.broadcastState();
        this.io.to(this.roomId).emit(CINQ_ETAGES_EVENTS.finished, { scores: { ...this.scores } });
        this.finishWith(ranking);
    }

    private buildState(): CinqEtagesState {
        return {
            phase: this.phase,
            turn: this.turn(),
            order: [...this.order],
            scores: { ...this.scores },
            themes: this.config.themes.map((t, i) => ({ title: t.title, played: [...this.played[i]] })),
            current: this.current,
            remainingMs: this.remainingMs() ?? 0,
            settings: this.config.settings,
        };
    }

    public broadcastState(): void {
        this.io.to(this.roomId).emit(CINQ_ETAGES_EVENTS.state, this.buildState());
    }

    /** Reconnexion : l'état, et la question en cours si on est en train d'y répondre. */
    public sendStateTo(username: string): void {
        this.emitTo(username, CINQ_ETAGES_EVENTS.state, this.buildState());
        if (this.phase === "question" && this.current && this.currentQuestion) {
            this.emitTo(username, CINQ_ETAGES_EVENTS.question, {
                player: this.turn(), theme: this.current.theme, rung: this.current.rung, value: this.current.rung + 1,
                durationMs: this.remainingMs() ?? this.config.settings.answerMs,
                question: sanitizeQuestionForBroadcast(this.currentQuestion, this.ctx()),
            });
        }
    }

    /** Spectateur `/show`. */
    public sendPublicStateTo(socketId: string): void {
        this.io.to(socketId).emit(CINQ_ETAGES_EVENTS.state, this.buildState());
    }
}
