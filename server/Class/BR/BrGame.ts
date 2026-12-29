import type { Server } from "socket.io";
import {
    BR_EVENTS,
    type BrPhase,
    type BrPlayerState,
    type BrQuestionResult,
    type BrRanking,
    type BrReview,
    type BrState,
} from "../../../shared-types/br";
import { verify } from "../../GameFunction/threadHelper";
import { enforceDccMode, revealQuestionForBroadcast, sanitizeQuestionForBroadcast } from "../../GameFunction/questionSanitizer";
import logger from "../../utils/logger";
import { ForcedQuestionType } from "../../../shared-types/scoring";
import PhaseTimerEngine, { ANSWER_GRACE_MS } from "../PhaseTimerEngine";

/**
 * Tire une question au hasard respectant les tags/type forcé du salon, en
 * excluant les ids déjà tirés dans la partie en cours. Renvoie `null` quand
 * le réservoir de questions disponibles pour ces critères est épuisé.
 */
export type QuestionDrawer = (excludedIds: number[]) => Promise<any | null>;

export interface BrConfig {
    /** Nombre de vies de départ, choisi à la création du salon. */
    numberOfLife: number;
    answerDurationMs: number;
    forcedType?: ForcedQuestionType;
    /** Le créateur du salon est présentateur : c'est lui qui lance la question suivante (pas d'auto-avance). */
    hosted?: boolean;
    presentatorName?: string;
    /** Le créateur du salon est arbitre : il valide les réponses libres avant le résultat (phase "review"). */
    hasReferee?: boolean;
    refereeName?: string;
    /** Faux si l'arbitre est déconnecté : pas de correction, les verdicts du serveur partent. */
    isRefereeConnected?: () => boolean;
}

interface BrPlayer {
    name: string;
    lives: number;
    alive: boolean;
    /** Manche où ce joueur est tombé à 0 vie ; `null` pour le(s) survivant(s). */
    eliminatedAtRound: number | null;
}

/** Temps d'affichage du corrigé avant d'enchaîner sur la question suivante. */
const REVEAL_DURATION_MS = 4000;
/** Sans validation d'un arbitre connecté mais distrait, les verdicts du serveur s'appliquent. */
export const REFEREE_REVIEW_MS = 60000;

/**
 * Moteur du mode Battle Royale : questions tirées une par une par tag (comme
 * Points, cf. PointsGame), mais élimination par vies au lieu d'un score —
 * une mauvaise réponse (ou une absence de réponse) coûte une vie à un joueur
 * encore en vie ; à 0 vie il est éliminé et ne joue plus les manches
 * suivantes. Fin de partie dès qu'il reste au plus un survivant.
 */
export default class BrGame extends PhaseTimerEngine<BrPhase, BrRanking> {
    private players: BrPlayer[] = [];
    private currentIndex = -1;
    private currentQuestion: any = null;
    private drawnQuestionIds: number[] = [];
    private answers = new Map<string, { given: unknown; correct: boolean }>();

    constructor(
        roomId: string,
        io: Server,
        private readonly config: BrConfig,
        private readonly drawQuestion: QuestionDrawer
    ) {
        super(roomId, io, "waiting", { error: BR_EVENTS.error });
    }

    // ---------------------------------------------------------------- cycle

    public async start(playerNames: string[]): Promise<void> {
        if (this.phase !== "waiting") return;
        if (playerNames.length === 0) {
            this.emitError("Il faut au moins un joueur pour lancer la partie.");
            return;
        }
        if (this.config.numberOfLife <= 0) {
            this.emitError("Le nombre de vies doit être supérieur à 0.");
            return;
        }

        this.players = playerNames.map((name) => ({
            name,
            lives: this.config.numberOfLife,
            alive: true,
            eliminatedAtRound: null,
        }));
        this.currentIndex = -1;
        await this.nextQuestion();
    }

    private alivePlayers(): BrPlayer[] {
        return this.players.filter((p) => p.alive);
    }

    private async nextQuestion(): Promise<void> {
        this.clearPhaseTimer();

        if (this.alivePlayers().length <= 1) {
            this.finish();
            return;
        }

        this.currentIndex += 1;
        const drawn = await this.drawQuestion(this.drawnQuestionIds);
        if (!drawn) {
            if (this.currentIndex === 0) {
                this.emitError("Aucune question ne correspond aux tags choisis.");
                return;
            }
            logger.debug(`[br ${this.roomId}] plus de question disponible, arrêt anticipé à la manche ${this.currentIndex}`);
            this.finish();
            return;
        }

        this.drawnQuestionIds.push(Number(drawn.question_id));
        this.currentQuestion = drawn;
        this.answers.clear();
        this.phase = "question";

        this.io.to(this.roomId).emit(BR_EVENTS.question, {
            index: this.currentIndex,
            durationMs: this.config.answerDurationMs,
            question: this.sanitizeQuestion(this.currentQuestion),
        });
        this.broadcastState();
        this.startPhaseTimer(this.config.answerDurationMs, () => this.closeAnswers(), ANSWER_GRACE_MS);
    }

    /** Réponse d'un joueur encore en vie à la question en cours. */
    public answer(username: string, given: unknown): void {
        if (this.phase !== "question") return;
        const player = this.players.find((p) => p.name === username);
        if (!player || !player.alive) return;
        if (this.answers.has(username)) return; // une seule réponse retenue par question

        let correct = false;
        try {
            correct = Boolean(verify(username, this.currentQuestion, this.enforceDccMode(this.currentQuestion, given)));
        } catch (error) {
            logger.error(`[br ${this.roomId}] vérification de réponse impossible`, error);
        }
        this.answers.set(username, { given, correct });
        this.broadcastState();

        if (this.answers.size >= this.alivePlayers().length) {
            this.closeAnswers();
        }
    }

    /** Fin des réponses : l'arbitre corrige d'abord s'il y a une réponse libre, sinon résultat direct. */
    private closeAnswers(): void {
        if (this.phase !== "question") return;
        const toReview = this.config.hasReferee && this.config.isRefereeConnected?.() !== false && [...this.answers.values()].some((a) => this.isFreeAnswer(a.given));
        if (!toReview) {
            this.resolveQuestion();
            return;
        }
        this.phase = "review";
        this.startPhaseTimer(REFEREE_REVIEW_MS, () => this.resolveQuestion());
        this.io.to(this.roomId).emit(BR_EVENTS.review, this.buildReview());
        this.broadcastState();
    }

    private buildReview(): BrReview {
        return {
            question: this.revealQuestion(this.currentQuestion),
            answers: this.alivePlayers().map(({ name }) => {
                const entry = this.answers.get(name);
                return { player: name, given: entry?.given ?? null, correct: entry?.correct ?? false };
            }),
            remainingMs: this.remainingMs() ?? 0,
        };
    }

    /** Validation de l'arbitre, ou son départ (vérifiés par Thread) : applique les verdicts affichés. */
    public validateReview(): void {
        if (this.phase === "review") this.resolveQuestion();
    }

    private resolveQuestion(): void {
        this.clearPhaseTimer();
        this.phase = "reveal";

        const eliminated: string[] = [];
        const answers: BrQuestionResult["answers"] = this.alivePlayers().map((player) => {
            const entry = this.answers.get(player.name);
            const correct = entry?.correct ?? false;
            const livesLost = correct ? 0 : 1;
            if (livesLost) {
                player.lives = Math.max(0, player.lives - 1);
                if (player.lives === 0) {
                    player.alive = false;
                    player.eliminatedAtRound = this.currentIndex;
                    eliminated.push(player.name);
                }
            }
            return { player: player.name, given: entry?.given ?? null, correct, livesLost };
        });

        this.io.to(this.roomId).emit(BR_EVENTS.result, {
            index: this.currentIndex,
            question: this.revealQuestion(this.currentQuestion),
            answers,
            eliminated,
        });
        this.broadcastState();

        if (this.alivePlayers().length <= 1) {
            this.finish();
            return;
        }

        // Avec un présentateur, on n'avance jamais tout seul : il lance la
        // question suivante lui-même (cf. hostAdvance).
        if (!(this.config.hosted && this.config.presentatorName)) {
            this.startPhaseTimer(REVEAL_DURATION_MS, () => { void this.nextQuestion(); });
        }
    }

    /** Réponse que l'arbitre peut corriger : FREE, ou DCC joué en Cash. */
    private isFreeAnswer(given: unknown): boolean {
        const mode = given && typeof given === "object" ? (given as any).mode : undefined;
        return this.currentQuestion?.mode === "FREE" || (this.currentQuestion?.mode === "DCC" && mode === "CASH");
    }

    /** Réservé au présentateur : lance la question suivante depuis l'écran de correction. */
    public hostAdvance(username: string): void {
        if (!this.config.hosted || username !== this.config.presentatorName) return;
        if (this.phase !== "reveal") return;
        void this.nextQuestion();
    }

    /**
     * Réservé à l'arbitre : change un verdict sur une réponse libre pendant la
     * correction. Les vies ne bougent qu'à la validation (cf. resolveQuestion).
     */
    public overrideAnswer(username: string, correct: boolean): void {
        const entry = this.answers.get(username);
        if (this.phase !== "review" || !entry || !this.isFreeAnswer(entry.given) || entry.correct === correct) return;
        this.answers.set(username, { ...entry, correct });
        this.io.to(this.roomId).emit(BR_EVENTS.review, this.buildReview());
    }

    /**
     * Classement : le(s) survivant(s) d'abord, puis par ordre d'élimination
     * inverse (le dernier éliminé est mieux classé). `score` sert de crédit
     * de victoire cumulable sur plusieurs étapes BR d'une même émission : 1
     * pour le(s) premier(s), 0 pour tous les autres.
     */
    private finish(): void {
        this.clearPhaseTimer();
        this.phase = "finished";
        const ordered = [...this.players].sort((a, b) => {
            const roundA = a.eliminatedAtRound ?? Infinity;
            const roundB = b.eliminatedAtRound ?? Infinity;
            return roundB - roundA;
        });
        const ranking: BrRanking[] = ordered.map((p, i) => ({
            // Même manche d'élimination = même rang.
            rank: 1 + ordered.filter((o) => (o.eliminatedAtRound ?? Infinity) > (p.eliminatedAtRound ?? Infinity)).length,
            name: p.name,
            score: i === 0 ? 1 : 0,
        }));
        this.broadcastState();
        this.io.to(this.roomId).emit(BR_EVENTS.finished, { ranking });
        logger.debug(`[br ${this.roomId}] partie terminée`);
        this.finishWith(ranking);
    }

    // ------------------------------------------------------------- diffusion

    private buildState(): BrState {
        const players: BrPlayerState[] = this.players.map((p) => ({ name: p.name, lives: p.lives, alive: p.alive }));
        return {
            phase: this.phase,
            index: this.currentIndex,
            players,
            answeredNames: [...this.answers.keys()],
            remainingMs: this.remainingMs(),
        };
    }

    public broadcastState(): void {
        this.io.to(this.roomId).emit(BR_EVENTS.state, this.buildState());
    }

    /** Renvoie l'état courant à un seul joueur (reconnexion, arrivée tardive). */
    public sendStateTo(username: string): void {
        this.emitTo(username, BR_EVENTS.state, this.buildState());
        if (this.phase === "review") this.emitTo(username, BR_EVENTS.review, this.buildReview());
    }

    /** Renvoie l'état courant à un spectateur `/show` (jamais de joueur inscrit). */
    public sendPublicStateTo(socketId: string): void {
        this.io.to(socketId).emit(BR_EVENTS.state, this.buildState());
    }

    /** Retire la bonne réponse avant de diffuser la question à tous. */
    private sanitizeQuestion(question: any): any {
        return sanitizeQuestionForBroadcast(question, { roomId: this.roomId, forcedType: this.config.forcedType });
    }

    /** Question révélée au résultat : réponse comprise, et cases dans l'ordre où les joueurs les ont vues. */
    private revealQuestion(question: any): any {
        return revealQuestionForBroadcast(question, { roomId: this.roomId, forcedType: this.config.forcedType });
    }

    /** Le serveur impose le sous-mode DCC (Carré/Cash, jamais laissé au choix du joueur). */
    private enforceDccMode(question: any, given: unknown): unknown {
        return enforceDccMode(question, given, { roomId: this.roomId, forcedType: this.config.forcedType });
    }
}
