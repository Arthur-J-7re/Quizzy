import type { Server } from "socket.io";
import {
    NINE_POINTS_EVENTS,
    NINE_POINTS_TARGET,
    type NinePointsHostVerdict,
    type NinePointsPhase,
    type NinePointsRanking,
    type NinePointsState,
    type NinePointsValue,
} from "../../../shared-types/ninePoints";
import { filterQuestionsByForcedType, verify } from "../../GameFunction/threadHelper";
import { enforceDccMode, sanitizeQuestionForBroadcast } from "../../GameFunction/questionSanitizer";
import logger from "../../utils/logger";
import PhaseTimerEngine from "../PhaseTimerEngine";
import type { QuestionLoader } from "./ListGame";

export interface NinePointsConfig {
    questions: number[];
    /** Nombre de qualifiés qui termine la manche (= `outputCount` de l'étape). */
    qualifyCount: number;
    /** Le créateur du salon est présentateur : il lit la question et juge la réponse orale. */
    hosted?: boolean;
    presentatorName?: string;
}

interface NinePointsPlayer {
    name: string;
    score: number;
    qualifiedRank: number | null;
    /** Ordre d'atteinte du score actuel : départage des égalités au comblement. */
    reachedAt: number;
}

/** Réponse libre uniquement : FREE, et DCC jouées de force en Cash. */
const FORCED_TYPE = "CASH" as const;
const ANSWER_MS = 7000;
const OPEN_MS = 15000;
const REVEAL_MS = 4000;

/**
 * Valeur d'une question : cycle 1-2-3 selon sa position tant que personne
 * n'est qualifié, 2 dès un qualifié, 3 quand il ne reste que 2 joueurs en lice.
 */
export function questionValue(index: number, qualifiedCount: number, inContestCount: number): NinePointsValue {
    if (inContestCount <= 2) return 3;
    if (qualifiedCount >= 1) return 2;
    return ((index % 3) + 1) as NinePointsValue;
}

/**
 * Moteur du round « Les 9 points gagnants » (Questions pour un Champion) :
 * buzzer arbitré par le serveur (le premier `buzz` reçu en phase "open" prend
 * la main, les suivants sont ignorés — Node traite les événements un par un).
 * Une erreur (ou 7 s sans réponse) exclut le joueur de la question et rouvre
 * les buzzers ; qualification dès 9 points, fin à `qualifyCount` qualifiés.
 * Cf. docs/superpowers/specs/2026-11-13-neuf-points-gagnants-design.md.
 */
export default class NinePointsGame extends PhaseTimerEngine<NinePointsPhase, NinePointsRanking> {
    private players: NinePointsPlayer[] = [];
    private questionIds: number[] = [];
    private questionsById = new Map<number, any>();
    private currentIndex = -1;
    private value: NinePointsValue = 1;
    private buzzer: string | null = null;
    private lockedOut = new Set<string>();
    private lastWrong: { player: string; given: unknown } | null = null;
    private scoreCounter = 0;
    private sanitizedQuestion: any = null;

    constructor(
        roomId: string,
        io: Server,
        private readonly config: NinePointsConfig,
        private readonly loadQuestions: QuestionLoader
    ) {
        super(roomId, io, "waiting", { error: NINE_POINTS_EVENTS.error });
    }

    // ---------------------------------------------------------------- cycle

    public async start(playerNames: string[]): Promise<void> {
        if (this.phase !== "waiting") return;
        if (playerNames.length === 0) {
            this.emitError("Il faut au moins un joueur pour lancer la partie.");
            return;
        }
        if (this.config.questions.length === 0) {
            this.emitError("Ce quizz ne contient aucune question.");
            return;
        }

        this.players = playerNames.map((name) => ({ name, score: 0, qualifiedRank: null, reachedAt: 0 }));
        try {
            for (const q of await this.loadQuestions(this.config.questions)) {
                this.questionsById.set(Number(q.question_id), q);
            }
        } catch (error) {
            logger.error(`[ninePoints ${this.roomId}] chargement des questions impossible`, error);
        }
        const loaded = this.config.questions
            .filter((id) => this.questionsById.has(id))
            .map((id) => this.questionsById.get(id));
        this.questionIds = filterQuestionsByForcedType(loaded, FORCED_TYPE).map((q) => Number(q.question_id));
        if (this.questionIds.length === 0) {
            this.emitError("Aucune question exploitable dans ce quizz.");
            return;
        }

        this.nextQuestion();
    }

    private inContest(): NinePointsPlayer[] {
        return this.players.filter((p) => p.qualifiedRank === null);
    }

    private qualifiedCount(): number {
        return this.players.length - this.inContest().length;
    }

    private currentQuestion(): any {
        return this.questionsById.get(this.questionIds[this.currentIndex]);
    }

    private nextQuestion(): void {
        this.clearPhaseTimer();
        this.currentIndex += 1;
        // Fin aussi quand les joueurs encore en lice suffisent à remplir les
        // places restantes : sinon les questions tourneraient à vide (ou un
        // joueur seul jouerait jusqu'à 9) — ils sont classés par points.
        const openSlots = this.config.qualifyCount - this.qualifiedCount();
        if (this.currentIndex >= this.questionIds.length || openSlots <= 0 || this.inContest().length <= openSlots) {
            this.finish();
            return;
        }

        this.value = questionValue(this.currentIndex, this.qualifiedCount(), this.inContest().length);
        this.buzzer = null;
        this.lockedOut.clear();
        this.lastWrong = null;

        this.sanitizedQuestion = sanitizeQuestionForBroadcast(this.currentQuestion(), { roomId: this.roomId, forcedType: FORCED_TYPE });
        // Le présentateur lit la question à voix haute : en mode hébergé, les
        // joueurs n'ont pas le texte (cf. publicQuestion), seul lui le reçoit.
        this.io.to(this.roomId).emit(NINE_POINTS_EVENTS.question, { ...this.questionBase(), question: this.publicQuestion() });
        this.openBuzzers();
    }

    private openBuzzers(): void {
        this.phase = "open";
        this.buzzer = null;
        this.startPhaseTimer(OPEN_MS, () => this.reveal(null));
        this.broadcastState();
    }

    // -------------------------------------------------------------- actions

    public buzz(username: string): void {
        if (this.phase !== "open") return;
        const player = this.players.find((p) => p.name === username);
        if (!player || player.qualifiedRank !== null || this.lockedOut.has(username)) return;

        this.phase = "answering";
        this.buzzer = username;
        this.startPhaseTimer(ANSWER_MS, () => this.wrong(username, null));
        this.broadcastState();
    }

    /** Sans présentateur uniquement : réponse tapée du joueur qui a la main. */
    public answer(username: string, given: unknown): void {
        if (this.isHosted() || this.phase !== "answering" || username !== this.buzzer) return;
        const question = this.currentQuestion();
        let correct = false;
        try {
            const enforced = enforceDccMode(question, given, { roomId: this.roomId, forcedType: FORCED_TYPE });
            correct = Boolean(verify(username, question, enforced));
        } catch (error) {
            logger.error(`[ninePoints ${this.roomId}] vérification de réponse impossible`, error);
        }
        if (correct) this.right(username);
        else this.wrong(username, given);
    }

    /**
     * Réservé au présentateur : verdict sur la réponse orale du joueur qui a
     * la main. `target` = joueur que le présentateur juge : un clic arrivé
     * après le délai de 7 s (main passée à un autre) ou un double clic est ignoré.
     */
    public hostJudge(username: string, verdict: NinePointsHostVerdict, target: string): void {
        if (!this.isHosted() || username !== this.config.presentatorName) return;
        if (this.phase !== "answering" || !this.buzzer || target !== this.buzzer) return;
        if (verdict === "correct") this.right(this.buzzer);
        else this.wrong(this.buzzer, null);
    }

    private right(username: string): void {
        const player = this.players.find((p) => p.name === username)!;
        // Plafonné à 9 : une question à 2 ou 3 pts prise à 7 ou 8 ne donne pas 10/9.
        player.score = Math.min(NINE_POINTS_TARGET, player.score + this.value);
        player.reachedAt = ++this.scoreCounter;
        if (player.score >= NINE_POINTS_TARGET) {
            player.qualifiedRank = this.qualifiedCount() + 1;
            logger.debug(`[ninePoints ${this.roomId}] ${username} qualifié (rang ${player.qualifiedRank})`);
        }
        this.reveal(username);
    }

    private wrong(username: string, given: unknown): void {
        if (this.phase !== "answering" || this.buzzer !== username) return;
        this.lockedOut.add(username);
        this.lastWrong = { player: username, given };
        if (this.inContest().every((p) => this.lockedOut.has(p.name))) {
            this.reveal(null);
        } else {
            this.openBuzzers();
        }
    }

    private reveal(winner: string | null): void {
        this.clearPhaseTimer();
        this.phase = "reveal";
        this.buzzer = null;
        this.io.to(this.roomId).emit(NINE_POINTS_EVENTS.reveal, {
            index: this.currentIndex,
            question: this.currentQuestion(),
            winner,
            points: winner ? this.value : 0,
        });
        this.broadcastState();
        this.startPhaseTimer(REVEAL_MS, () => this.nextQuestion());
    }

    private finish(): void {
        this.clearPhaseTimer();
        this.phase = "finished";
        const qualified = this.players
            .filter((p) => p.qualifiedRank !== null)
            .sort((a, b) => a.qualifiedRank! - b.qualifiedRank!);
        const others = this.inContest().sort((a, b) => b.score - a.score || a.reachedAt - b.reachedAt);
        const ranking: NinePointsRanking[] = [...qualified, ...others].map((p, i) => ({
            rank: i + 1,
            name: p.name,
            score: p.score,
        }));
        this.broadcastState();
        this.io.to(this.roomId).emit(NINE_POINTS_EVENTS.finished, { ranking });
        logger.debug(`[ninePoints ${this.roomId}] manche terminée`);
        this.finishWith(ranking);
    }

    private questionBase() {
        return { index: this.currentIndex, total: this.questionIds.length, value: this.value };
    }

    /** Question visible des joueurs : sans réponse, et absente en mode hébergé. */
    private publicQuestion(): any {
        return this.isHosted() ? undefined : this.sanitizedQuestion ?? undefined;
    }

    /**
     * En mode hébergé, renvoie la question complète au présentateur avec
     * chaque état : un plateau monté après l'événement `question` (bascule
     * ListBoard → NinePointsBoard, reconnexion) la retrouve quand même.
     */
    private sendHostQuestion(): void {
        if (!this.isHosted() || (this.phase !== "open" && this.phase !== "answering")) return;
        this.emitTo(this.config.presentatorName!, NINE_POINTS_EVENTS.question, {
            ...this.questionBase(),
            question: this.currentQuestion(),
        });
    }

    private isHosted(): boolean {
        return Boolean(this.config.hosted && this.config.presentatorName);
    }

    // ------------------------------------------------------------- diffusion

    private buildState(): NinePointsState {
        return {
            phase: this.phase,
            index: this.currentIndex,
            total: this.questionIds.length,
            value: this.value,
            players: this.players.map((p) => ({ name: p.name, score: p.score, qualifiedRank: p.qualifiedRank })),
            buzzer: this.buzzer,
            lockedOut: [...this.lockedOut],
            lastWrong: this.lastWrong,
            remainingMs: this.remainingMs(),
            // Rejouée dans l'état : le plateau peut se monter après l'événement `question`.
            question: this.phase === "open" || this.phase === "answering" ? this.publicQuestion() : undefined,
        };
    }

    public broadcastState(): void {
        this.io.to(this.roomId).emit(NINE_POINTS_EVENTS.state, this.buildState());
        this.sendHostQuestion();
    }

    /** Renvoie l'état courant à un seul joueur (reconnexion, arrivée tardive). */
    public sendStateTo(username: string): void {
        this.emitTo(username, NINE_POINTS_EVENTS.state, this.buildState());
        if (username === this.config.presentatorName) this.sendHostQuestion();
    }

    /** Renvoie l'état courant à un spectateur `/show`. */
    public sendPublicStateTo(socketId: string): void {
        this.io.to(socketId).emit(NINE_POINTS_EVENTS.state, this.buildState());
    }
}
