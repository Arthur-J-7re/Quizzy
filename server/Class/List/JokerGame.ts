import type { Server } from "socket.io";
import {
    JOKER_ANSWER_MS,
    JOKER_BUZZ_OPEN_MS,
    JOKER_EVENTS,
    JOKER_KINDS,
    JOKER_PHASE_MS,
    JOKER_QCM_MS,
    JOKER_REFILL_EVERY,
    JOKER_REVEAL_MS,
    JOKER_START_HAND,
    type JokerHand,
    type JokerKind,
    type JokerPhase,
    type JokerPlay,
    type JokerRanking,
    type JokerRound,
    type JokerState,
} from "../../../shared-types/joker";
import type { ForcedQuestionType } from "../../../shared-types/scoring";
import { resolveIntrusAsQcm, verify } from "../../GameFunction/threadHelper";
import { enforceDccMode, sanitizeQuestionForBroadcast } from "../../GameFunction/questionSanitizer";
import logger from "../../utils/logger";
import PhaseTimerEngine from "../PhaseTimerEngine";
import type { QuestionLoader } from "./ListGame";
import { drawJoker, questionResults, refillTargets, resolveJokers, round2Raw, type JokerChoice } from "./jokerRules";

export interface JokerConfig {
    /** Questions à choix d'abord (`choiceCount` premières), puis réponses libres. */
    questions: number[];
    choiceCount: number;
    /** Tirage des jokers de recharge (injecté par les tests). */
    random?: () => number;
}

interface JokerPlayer {
    name: string;
    score: number;
    hand: JokerHand;
}

const ROUND1_CORRECT = 1;
const ROUND3_CORRECT = 4;
const WRONG = -1;

/**
 * Mode « Joker en folie » : pour chaque question, phase joker (8 s, tag
 * affiché, choix cachés) → question selon la manche → reveal avec les jokers
 * appliqués. Les règles des jokers vivent dans jokerRules.ts (pures, testées
 * à part) ; ce moteur ne fait que le cycle et la diffusion.
 * Cf. docs/superpowers/specs/2026-11-27-joker-en-folie-design.md.
 */
export default class JokerGame extends PhaseTimerEngine<JokerPhase, JokerRanking> {
    private players: JokerPlayer[] = [];
    /** Questions préparées (Intrus converties), dans l'ordre de jeu. */
    private questions: any[] = [];
    private currentIndex = -1;

    // État de la question en cours
    private choices: JokerChoice[] = [];
    private choiceCounter = 0;
    private active: JokerChoice[] = [];
    private cancelled: JokerChoice[] = [];
    private blocked = new Set<string>();
    private answered = new Set<string>();
    private correctOrder: string[] = [];
    private wrongPlayers: string[] = [];
    private buzzer: string | null = null;
    private lockedOut: string[] = [];
    private sanitizedQuestion: any = null;

    constructor(
        roomId: string,
        io: Server,
        private readonly config: JokerConfig,
        private readonly loadQuestions: QuestionLoader
    ) {
        super(roomId, io, "waiting", { error: JOKER_EVENTS.error });
    }

    // ---------------------------------------------------------------- cycle

    public async start(playerNames: string[]): Promise<void> {
        if (this.phase !== "waiting") return;
        if (playerNames.length < 2) {
            this.emitError("Il faut au moins 2 joueurs pour Joker en folie.");
            return;
        }

        let loaded: any[] = [];
        try {
            loaded = await this.loadQuestions(this.config.questions);
        } catch (error) {
            logger.error(`[joker ${this.roomId}] chargement des questions impossible`, error);
        }
        const byId = new Map(loaded.map((q: any) => [Number(q.question_id), q]));
        this.questions = this.config.questions.map((id, i) => {
            const q = byId.get(id);
            if (q && i < this.config.choiceCount && q.mode === "INTRUS") {
                return resolveIntrusAsQcm(q, `${this.roomId}:${id}:intrusAsQcm`);
            }
            return q;
        });
        if (this.questions.length === 0 || this.questions.some((q) => !q)) {
            this.emitError("Certaines questions de ce quizz sont introuvables.");
            return;
        }

        this.players = playerNames.map((name) => ({ name, score: 0, hand: { ...JOKER_START_HAND } }));
        this.nextQuestion();
    }

    private get round(): JokerRound {
        const half = this.config.choiceCount / 2;
        if (this.currentIndex < half) return 1;
        if (this.currentIndex < this.config.choiceCount) return 2;
        return 3;
    }

    private get forcedType(): ForcedQuestionType {
        return this.round === 3 ? "CASH" : "QCM";
    }

    private currentQuestion(): any {
        return this.questions[this.currentIndex];
    }

    private player(name: string): JokerPlayer | undefined {
        return this.players.find((p) => p.name === name);
    }

    private nextQuestion(): void {
        this.clearPhaseTimer();
        this.currentIndex += 1;
        if (this.currentIndex >= this.questions.length) {
            this.finish();
            return;
        }
        this.choices = [];
        this.active = [];
        this.cancelled = [];
        this.blocked.clear();
        this.answered.clear();
        this.correctOrder = [];
        this.wrongPlayers = [];
        this.buzzer = null;
        this.lockedOut = [];
        this.sanitizedQuestion = sanitizeQuestionForBroadcast(this.currentQuestion(), { roomId: this.roomId, forcedType: this.forcedType });

        this.phase = "joker";
        this.startPhaseTimer(JOKER_PHASE_MS, () => this.openQuestion());
        this.broadcastState();
    }

    private openQuestion(): void {
        ({ active: this.active, cancelled: this.cancelled, blocked: this.blocked } = resolveJokers(this.choices));
        this.io.to(this.roomId).emit(JOKER_EVENTS.question, { index: this.currentIndex, round: this.round, question: this.sanitizedQuestion });
        if (this.round === 3) {
            this.openBuzzers();
            return;
        }
        this.phase = "question";
        this.startPhaseTimer(JOKER_QCM_MS, () => this.reveal());
        this.broadcastState();
        if (this.eligible().length === 0) this.reveal();
    }

    /** Joueurs qui peuvent répondre ou buzzer sur cette question. */
    private eligible(): string[] {
        return this.players.map((p) => p.name).filter((name) => !this.blocked.has(name));
    }

    private openBuzzers(): void {
        this.phase = "question";
        this.buzzer = null;
        if (this.eligible().every((name) => this.lockedOut.includes(name))) {
            this.reveal();
            return;
        }
        this.startPhaseTimer(JOKER_BUZZ_OPEN_MS, () => this.reveal());
        this.broadcastState();
    }

    // -------------------------------------------------------------- actions

    public useJoker(username: string, joker: JokerKind, target?: string): void {
        if (this.phase !== "joker" || !JOKER_KINDS.includes(joker)) return;
        const p = this.player(username);
        if (!p || p.hand[joker] <= 0 || this.choices.some((c) => c.player === username)) return;
        if (joker !== "x2" && (!target || target === username || !this.player(target))) return;
        if (joker === "steal" && this.choices.some((c) => c.joker === "steal")) return;

        this.choices.push({ player: username, joker, target: joker === "x2" ? undefined : target, at: ++this.choiceCounter });
        this.broadcastState();
    }

    public answer(username: string, given: unknown): void {
        const question = this.currentQuestion();
        if (this.round === 3) {
            if (this.phase !== "answering" || this.buzzer !== username) return;
            if (this.check(username, question, given)) this.reveal(username);
            else this.buzzWrong(username);
            return;
        }
        if (this.phase !== "question" || !this.eligible().includes(username) || this.answered.has(username)) return;
        this.answered.add(username);
        if (this.check(username, question, given)) this.correctOrder.push(username);
        else this.wrongPlayers.push(username);
        if (this.eligible().every((name) => this.answered.has(name))) this.reveal();
        else this.broadcastState();
    }

    public buzz(username: string): void {
        if (this.round !== 3 || this.phase !== "question") return;
        if (!this.eligible().includes(username) || this.lockedOut.includes(username)) return;
        this.phase = "answering";
        this.buzzer = username;
        this.startPhaseTimer(JOKER_ANSWER_MS, () => this.buzzWrong(username));
        this.broadcastState();
    }

    private buzzWrong(username: string): void {
        if (this.phase !== "answering" || this.buzzer !== username) return;
        this.clearPhaseTimer();
        this.lockedOut.push(username);
        this.wrongPlayers.push(username);
        this.openBuzzers();
    }

    private check(username: string, question: any, given: unknown): boolean {
        try {
            const enforced = enforceDccMode(question, given, { roomId: this.roomId, forcedType: this.forcedType });
            return Boolean(verify(username, question, enforced));
        } catch (error) {
            logger.error(`[joker ${this.roomId}] vérification de réponse impossible`, error);
            return false;
        }
    }

    // --------------------------------------------------------------- reveal

    private rawScores(winner: string | null): Record<string, number> {
        const raw: Record<string, number> = Object.fromEntries(this.players.map((p) => [p.name, 0]));
        if (this.round === 2) return { ...raw, ...round2Raw(this.correctOrder, this.wrongPlayers) };
        for (const name of this.wrongPlayers) raw[name] = this.round === 1 ? 0 : WRONG;
        if (this.round === 1) for (const name of this.correctOrder) raw[name] = ROUND1_CORRECT;
        if (winner) raw[winner] = ROUND3_CORRECT;
        return raw;
    }

    private reveal(winner: string | null = null): void {
        this.clearPhaseTimer();
        this.phase = "reveal";
        this.buzzer = null;

        const results = questionResults(this.rawScores(winner), this.active, this.cancelled);
        for (const r of results) this.player(r.name)!.score += r.total;
        for (const c of this.active) this.player(c.player)!.hand[c.joker] -= 1;
        if ((this.currentIndex + 1) % JOKER_REFILL_EVERY === 0) {
            const scores = Object.fromEntries(this.players.map((p) => [p.name, p.score]));
            for (const name of refillTargets(scores)) {
                this.player(name)!.hand[drawJoker(this.config.random ?? Math.random)] += 1;
            }
        }

        this.io.to(this.roomId).emit(JOKER_EVENTS.reveal, { index: this.currentIndex, question: this.currentQuestion(), results });
        this.broadcastState();
        this.startPhaseTimer(JOKER_REVEAL_MS, () => this.nextQuestion());
    }

    private finish(): void {
        this.clearPhaseTimer();
        this.phase = "finished";
        const sorted = [...this.players].sort((a, b) => b.score - a.score);
        const ranking: JokerRanking[] = sorted.map((p) => ({
            rank: 1 + sorted.filter((o) => o.score > p.score).length,
            name: p.name,
            score: p.score,
        }));
        this.broadcastState();
        this.io.to(this.roomId).emit(JOKER_EVENTS.finished, { ranking });
        this.finishWith(ranking);
    }

    // ------------------------------------------------------------- diffusion

    private buildState(forUser?: string): JokerState {
        const inJokerPhase = this.phase === "joker";
        const mine = inJokerPhase && forUser ? this.choices.find((c) => c.player === forUser) : undefined;
        const toPlay = (c: JokerChoice): JokerPlay => (c.target ? { player: c.player, joker: c.joker, target: c.target } : { player: c.player, joker: c.joker });
        const question = this.currentQuestion();
        return {
            phase: this.phase,
            round: this.round,
            index: this.currentIndex,
            total: this.questions.length,
            tag: question?.tags?.[0] ?? "Sans thème",
            remainingMs: this.remainingMs(),
            players: this.players.map((p) => ({
                name: p.name,
                score: p.score,
                // Pendant la phase joker, la main reste celle du début de phase : le choix est caché.
                hand: { ...p.hand },
                blocked: this.blocked.has(p.name),
                answered: this.answered.has(p.name),
            })),
            stealTaken: inJokerPhase && this.choices.some((c) => c.joker === "steal"),
            plays: inJokerPhase ? [] : this.active.map(toPlay),
            myPlay: mine ? toPlay(mine) : undefined,
            buzzer: this.buzzer,
            lockedOut: [...this.lockedOut],
            question: this.phase === "question" || this.phase === "answering" ? this.sanitizedQuestion : undefined,
        };
    }

    public broadcastState(): void {
        this.io.to(this.roomId).emit(JOKER_EVENTS.state, this.buildState());
        if (this.phase === "joker") {
            for (const c of this.choices) this.emitTo(c.player, JOKER_EVENTS.state, this.buildState(c.player));
        }
    }

    /** Renvoie l'état courant à un seul joueur (reconnexion). */
    public sendStateTo(username: string): void {
        this.emitTo(username, JOKER_EVENTS.state, this.buildState(username));
    }

    /** Renvoie l'état courant à un spectateur `/show`. */
    public sendPublicStateTo(socketId: string): void {
        this.io.to(socketId).emit(JOKER_EVENTS.state, this.buildState());
    }
}
