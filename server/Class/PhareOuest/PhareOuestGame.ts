import type { Server } from "socket.io";
import {
    PHARE_OUEST_EVENTS,
    PHARE_OUEST_REVEAL_MS,
    sanitizePhareOuestAction,
    type PhareOuestEnd,
    type PhareOuestPhase,
    type PhareOuestPlayer,
    type PhareOuestResult,
    type PhareOuestSettings,
    type PhareOuestState,
} from "../../../shared-types/phareOuest";
import { verify } from "../../GameFunction/threadHelper";
import { revealQuestionForBroadcast, sanitizeQuestionForBroadcast } from "../../GameFunction/questionSanitizer";
import { resolvePhareOuestRound, type PhareOuestSubmission } from "../../function/phareOuestRules";
import type { QuestionDrawer } from "../BR/BrGame";
import PhaseTimerEngine, { ANSWER_GRACE_MS } from "../PhaseTimerEngine";
import logger from "../../utils/logger";

export interface PhareOuestRanking {
    rank: number;
    name: string;
    score: number;
}

/**
 * Moteur de Phare Ouest : même déroulé que BrGame (question tirée par tag,
 * chrono partagé, résolution, pause), mais chaque réponse porte une action
 * (point / tir / protection) résolue par resolvePhareOuestRound. Pas de
 * présentateur ni d'arbitre : les réponses libres sont corrigées par verify.
 */
export default class PhareOuestGame extends PhaseTimerEngine<PhareOuestPhase, PhareOuestRanking> {
    private players: PhareOuestPlayer[] = [];
    private currentIndex = -1;
    private currentQuestion: any = null;
    private drawnQuestionIds: number[] = [];
    private submissions = new Map<string, PhareOuestSubmission & { given: unknown }>();

    constructor(
        roomId: string,
        io: Server,
        private readonly settings: PhareOuestSettings,
        private readonly drawQuestion: QuestionDrawer,
    ) {
        super(roomId, io, "waiting", { error: PHARE_OUEST_EVENTS.error });
    }

    public async start(names: string[]): Promise<void> {
        if (this.phase !== "waiting") return;
        this.players = names.map((name) => ({ name, lives: this.settings.lives, points: 0, alive: true }));
        await this.nextQuestion();
    }

    private alive(): PhareOuestPlayer[] {
        return this.players.filter((p) => p.alive);
    }

    private async nextQuestion(): Promise<void> {
        this.clearPhaseTimer();
        this.currentIndex += 1;
        const drawn = await this.drawQuestion(this.drawnQuestionIds);
        if (!drawn) {
            if (this.currentIndex === 0) {
                this.emitError("Aucune question ne correspond aux tags choisis.");
                return;
            }
            this.finish({ kind: "nobody", reason: "noQuestions" });
            return;
        }
        this.drawnQuestionIds.push(Number(drawn.question_id));
        this.currentQuestion = drawn;
        this.submissions.clear();
        this.phase = "question";
        this.io.to(this.roomId).emit(PHARE_OUEST_EVENTS.question, {
            index: this.currentIndex,
            durationMs: this.settings.answerMs,
            question: sanitizeQuestionForBroadcast(drawn, { roomId: this.roomId }),
        });
        this.broadcastState();
        this.startPhaseTimer(this.settings.answerMs, () => this.resolve(), ANSWER_GRACE_MS);
    }

    /** `payload = { answer, action }` : la réponse et l'action partent ensemble, une seule fois par question. */
    public answer(username: string, payload: unknown): void {
        if (this.phase !== "question") return;
        const player = this.players.find((p) => p.name === username);
        if (!player?.alive || this.submissions.has(username)) return;
        const { answer: given, action } = (payload && typeof payload === "object" ? payload : {}) as { answer?: unknown; action?: unknown };

        let correct = false;
        try {
            correct = Boolean(verify(username, this.currentQuestion, given));
        } catch (error) {
            logger.error(`[phare-ouest ${this.roomId}] vérification de réponse impossible`, error);
        }
        this.submissions.set(username, { given, correct, action: sanitizePhareOuestAction(action) });
        this.broadcastState();
        if (this.submissions.size >= this.alive().length) this.resolve();
    }

    private resolve(): void {
        if (this.phase !== "question") return;
        this.clearPhaseTimer();
        this.phase = "reveal";

        const answers = this.alive().map((p) => {
            const s = this.submissions.get(p.name);
            return { player: p.name, given: s?.given ?? null, correct: s?.correct ?? false };
        });
        const { players, events, end } = resolvePhareOuestRound(this.players, Object.fromEntries(this.submissions), this.settings);
        this.players = players;

        const result: PhareOuestResult = {
            index: this.currentIndex,
            question: revealQuestionForBroadcast(this.currentQuestion, { roomId: this.roomId }),
            answers,
            events,
            players,
            end,
        };
        this.io.to(this.roomId).emit(PHARE_OUEST_EVENTS.result, result);
        this.broadcastState();

        // La dernière résolution est mise en scène comme les autres : la fin ne part qu'après la pause.
        this.startPhaseTimer(PHARE_OUEST_REVEAL_MS, () => {
            if (end) this.finish(end);
            else void this.nextQuestion();
        });
    }

    private finish(end: PhareOuestEnd): void {
        this.clearPhaseTimer();
        this.phase = "finished";
        const winners = end.kind === "winners" ? end.winners : [];
        const compare = (a: (typeof this.players)[number], b: (typeof this.players)[number]) =>
            Number(winners.includes(b.name)) - Number(winners.includes(a.name)) || b.points - a.points || b.lives - a.lives;
        const ordered = [...this.players].sort(compare);
        // Rang de compétition sur la clé de tri : les ex æquo partagent leur rang.
        const ranking = ordered.map((p) => ({ rank: 1 + ordered.filter((o) => compare(p, o) > 0).length, name: p.name, score: winners.includes(p.name) ? 1 : 0 }));
        this.broadcastState();
        this.io.to(this.roomId).emit(PHARE_OUEST_EVENTS.finished, { end, players: this.players });
        this.finishWith(ranking);
    }

    private buildState(): PhareOuestState {
        return {
            phase: this.phase,
            index: this.currentIndex,
            players: this.players.map((p) => ({ ...p })),
            answeredNames: [...this.submissions.keys()],
            remainingMs: this.remainingMs(),
            settings: this.settings,
        };
    }

    public broadcastState(): void {
        this.io.to(this.roomId).emit(PHARE_OUEST_EVENTS.state, this.buildState());
    }

    /** Reconnexion ou arrivée tardive d'un joueur. */
    public sendStateTo(username: string): void {
        this.emitTo(username, PHARE_OUEST_EVENTS.state, this.buildState());
    }

    /** Spectateur `/show`. */
    public sendPublicStateTo(socketId: string): void {
        this.io.to(socketId).emit(PHARE_OUEST_EVENTS.state, this.buildState());
    }
}
