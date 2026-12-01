import type { Server } from "socket.io";
import {
    DUEL_EVENTS,
    type DuelPhase,
    type DuelPlayerState,
    type DuelRanking,
    type DuelState,
} from "../../../shared-types/duel";
import { verify } from "../../GameFunction/threadHelper";
import { stripAnswerFields } from "../../GameFunction/questionSanitizer";
import logger from "../../utils/logger";

export interface DuelConfig {
    questions: number[];
    timePerPlayerMs: number;
}

export interface DuelPlayer {
    name: string;
    remainingMs: number;
}

export type QuestionLoader = (ids: number[]) => Promise<any[]>;

/** Fréquence de décompte du chrono actif, diffusé à chaque tick. */
const TICK_MS = 250;

/**
 * Moteur du mode Duel (façon "Face à Face" des 12 Coups de Midi) : les 2
 * joueurs partagent la même liste de questions, mais chacun a son propre
 * chrono qui ne décompte que pendant son tour de répondre. Une bonne réponse
 * passe la main à l'adversaire pour la question suivante ; une mauvaise
 * réponse garde la main au même joueur (jamais de "vol" de la question en
 * cours, contrairement au vrai Face à Face). Le premier dont le chrono tombe
 * à 0 perd immédiatement ; si les questions s'épuisent avant, celui qui a le
 * plus de temps restant l'emporte.
 */
export default class DuelGame {
    protected phase: DuelPhase = "waiting";
    protected players: [DuelPlayer, DuelPlayer] = [
        { name: "", remainingMs: 0 },
        { name: "", remainingMs: 0 },
    ];
    protected activeIndex: 0 | 1 = 0;
    protected questionIds: number[] = [];
    protected currentIndex = -1;
    protected questionsById = new Map<number, any>();

    private tickTimer?: NodeJS.Timeout;
    private lastTickAt = 0;
    private socketIdResolver: ((name: string) => string | undefined) | null = null;
    private onFinishedCallback: ((ranking: DuelRanking[]) => void) | null = null;

    constructor(
        protected readonly roomId: string,
        protected readonly io: Server,
        private readonly config: DuelConfig,
        protected readonly loadQuestions: QuestionLoader
    ) {}

    /** Question courante (doc brut, avec la/les bonne(s) réponse(s)) — pratique pour les sous-classes. */
    protected currentQuestion(): any {
        return this.questionsById.get(this.questionIds[this.currentIndex]);
    }

    // ---------------------------------------------------------------- cycle

    public async start(playerNames: [string, string]): Promise<void> {
        if (this.phase !== "waiting") return;
        if (this.config.questions.length === 0) {
            this.emitError("Ce quizz ne contient aucune question.");
            return;
        }

        this.players = [
            { name: playerNames[0], remainingMs: this.config.timePerPlayerMs },
            { name: playerNames[1], remainingMs: this.config.timePerPlayerMs },
        ];
        this.activeIndex = 0;

        await this.preloadQuestions();
        this.questionIds = this.config.questions.filter((id) => this.questionsById.has(id));
        if (this.questionIds.length === 0) {
            this.emitError("Aucune question exploitable dans ce quizz.");
            return;
        }

        this.currentIndex = -1;
        this.nextQuestion();
        logger.debug(`[duel ${this.roomId}] duel lancé (${this.questionIds.length} questions)`);
    }

    private async preloadQuestions(): Promise<void> {
        try {
            const questions = await this.loadQuestions(this.config.questions);
            for (const q of questions) {
                this.questionsById.set(Number(q.question_id), q);
            }
        } catch (error) {
            logger.error(`[duel ${this.roomId}] chargement des questions impossible`, error);
        }
    }

    // ------------------------------------------------------------ questions

    protected nextQuestion(): void {
        this.clearTick();
        this.currentIndex += 1;
        if (this.currentIndex >= this.questionIds.length) {
            this.finishByTime();
            return;
        }

        this.phase = "question";
        this.presentQuestion(this.currentQuestion());
    }

    /**
     * Diffuse la question courante et lance le chrono. No-op par défaut au
     * dela de ça : point d'extension pour une variante qui présente la
     * question autrement (ex. FaceAFaceDuelGame, un indice à la fois).
     */
    protected presentQuestion(question: any): void {
        this.io.to(this.roomId).emit(DUEL_EVENTS.question, {
            questionIndex: this.currentIndex,
            questionsTotal: this.questionIds.length,
            activePlayer: this.players[this.activeIndex].name,
            question: this.sanitizeQuestion(question),
        });
        this.broadcastState();
        this.startTick();
    }

    /** Réponse du joueur actif à la question en cours. */
    public answer(username: string, given: unknown): void {
        if (this.phase !== "question") return;
        if (this.players[this.activeIndex].name !== username) return;

        this.resolveAnswerAttempt(username, given);
    }

    /**
     * Réservé à FaceAFaceDuelGame : no-op ici, seule cette variante a un mode
     * hébergé (le présentateur juge une réponse donnée à voix haute).
     */
    public hostJudge(_presentatorUsername: string, _verdict: "correct" | "wrong"): void {}

    /**
     * Score l'essai du joueur actif et enchaîne. Comportement par défaut :
     * verdict immédiat et définitif (une question = un essai). Point
     * d'extension pour une variante à essais multiples (ex. FaceAFaceDuelGame,
     * un essai par indice révélé) — cf. `advanceToNextQuestion`.
     */
    protected resolveAnswerAttempt(username: string, given: unknown): void {
        const question = this.currentQuestion();
        let correct = false;
        try {
            correct = Boolean(verify(username, question, given));
        } catch (error) {
            logger.error(`[duel ${this.roomId}] vérification de réponse impossible`, error);
        }

        this.clearTick();
        this.emitAnswerResult(username, correct, given);
        this.advanceToNextQuestion(correct);
    }

    /** Diffuse le résultat d'un essai — `extra` pour les champs propres à une variante (ex. points). */
    protected emitAnswerResult(username: string, correct: boolean, given: unknown, extra: Record<string, unknown> = {}): void {
        this.io.to(this.roomId).emit(DUEL_EVENTS.result, {
            player: username,
            correct,
            givenAnswer: given,
            questionIndex: this.currentIndex,
            questionsTotal: this.questionIds.length,
            nextActivePlayer: this.players[correct ? (this.activeIndex === 0 ? 1 : 0) : this.activeIndex].name,
            ...extra,
        });
    }

    /**
     * Bonne réponse : la main passe à l'adversaire pour la question
     * suivante. Mauvaise réponse (ou essais épuisés) : le joueur actif la
     * garde. Dans tous les cas, passe à la question suivante du quizz.
     */
    protected advanceToNextQuestion(correct: boolean): void {
        if (correct) {
            this.activeIndex = this.activeIndex === 0 ? 1 : 0;
        }
        this.nextQuestion();
    }

    // ---------------------------------------------------------------- chrono

    protected startTick(): void {
        this.lastTickAt = Date.now();
        this.tickTimer = setInterval(() => this.tick(), TICK_MS);
    }

    private tick(): void {
        const now = Date.now();
        const elapsed = now - this.lastTickAt;
        this.lastTickAt = now;

        const active = this.players[this.activeIndex];
        active.remainingMs = Math.max(0, active.remainingMs - elapsed);
        this.broadcastState();

        if (active.remainingMs <= 0) {
            this.finishByTimeout();
        }
    }

    protected clearTick(): void {
        if (this.tickTimer) {
            clearInterval(this.tickTimer);
            this.tickTimer = undefined;
        }
    }

    // --------------------------------------------------------------- issue

    /** Le joueur actif a épuisé son temps : il perd immédiatement. */
    protected finishByTimeout(): void {
        const winnerIndex = this.activeIndex === 0 ? 1 : 0;
        this.finish(winnerIndex);
    }

    /** Plus de question à poser : celui qui a le plus de temps restant l'emporte. */
    protected finishByTime(): void {
        const [p0, p1] = this.players;
        if (p0.remainingMs === p1.remainingMs) {
            this.finish(null);
            return;
        }
        this.finish(p0.remainingMs > p1.remainingMs ? 0 : 1);
    }

    protected finish(winnerIndex: 0 | 1 | null): void {
        this.clearTick();
        this.phase = "finished";
        const ranking = this.buildRanking(winnerIndex);

        this.broadcastState();
        this.io.to(this.roomId).emit(DUEL_EVENTS.finished, { ranking });
        logger.debug(`[duel ${this.roomId}] duel terminé`);
        this.onFinishedCallback?.(ranking);
    }

    /**
     * Classement final à partir du gagnant déterminé par `finish` (`null` =
     * égalité de temps). Comportement par défaut : un point pour le gagnant,
     * 0 pour l'autre (le score du Duel classique n'est qu'un flag victoire,
     * jamais un cumul). Point d'extension pour une variante où le score réel
     * s'accumule au fil des questions (ex. FaceAFaceDuelGame, cf. `emitAnswerResult`) —
     * `winnerIndex` n'y sert alors qu'à départager un score à égalité, jamais
     * à écraser le score réel.
     */
    protected buildRanking(winnerIndex: 0 | 1 | null): DuelRanking[] {
        return winnerIndex === null
            ? this.players.map((p) => ({ rank: 1, name: p.name, score: 0 }))
            : [
                  { rank: 1, name: this.players[winnerIndex].name, score: 1 },
                  { rank: 2, name: this.players[winnerIndex === 0 ? 1 : 0].name, score: 0 },
              ];
    }

    /** Permet à l'orchestrateur (Thread) de savoir quand passer à la suite. */
    public onFinished(callback: (ranking: DuelRanking[]) => void): void {
        this.onFinishedCallback = callback;
    }

    public dispose(): void {
        this.clearTick();
    }

    // ------------------------------------------------------------- diffusion

    protected buildState(): DuelState {
        const players: [DuelPlayerState, DuelPlayerState] = [
            { name: this.players[0].name, remainingMs: this.players[0].remainingMs },
            { name: this.players[1].name, remainingMs: this.players[1].remainingMs },
        ];
        return {
            phase: this.phase,
            players,
            activePlayer: this.phase === "question" ? this.players[this.activeIndex].name : null,
            questionIndex: this.currentIndex,
            questionsTotal: this.questionIds.length,
        };
    }

    public broadcastState(): void {
        this.io.to(this.roomId).emit(DUEL_EVENTS.state, this.buildState());
    }

    /** Renvoie l'état courant à un seul joueur (reconnexion, arrivée tardive). */
    public sendStateTo(username: string): void {
        this.emitTo(username, DUEL_EVENTS.state, this.buildState());
    }

    /** Retire la bonne réponse avant de diffuser la question à tous. */
    protected sanitizeQuestion(question: any): any {
        return stripAnswerFields(question).safe;
    }

    protected emitError(message: string): void {
        this.io.to(this.roomId).emit(DUEL_EVENTS.error, { message });
    }

    protected emitTo(username: string, event: string, payload: unknown): void {
        const socketId = this.socketIdResolver?.(username);
        if (socketId) {
            this.io.to(socketId).emit(event, payload);
        }
    }

    /** Injecté par la Room, qui seule connaît la table joueur → socket. */
    public setSocketIdResolver(resolver: (name: string) => string | undefined): void {
        this.socketIdResolver = resolver;
    }

    public getPhase(): DuelPhase {
        return this.phase;
    }
}
