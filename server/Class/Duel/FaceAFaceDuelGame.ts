import type { Server } from "socket.io";
import DuelGame, { type DuelConfig, type QuestionLoader } from "./DuelGame";
import { DUEL_EVENTS, type DuelHostVerdict, type DuelRanking, type DuelState } from "../../../shared-types/duel";
import { verify } from "../../GameFunction/threadHelper";
import logger from "../../utils/logger";

export interface FaceAFaceDuelConfig extends DuelConfig {
    /** Le créateur du salon est présentateur : lui seul voit le texte des indices, il les lit à voix haute. */
    hosted?: boolean;
    presentatorName?: string;
    /** Durée de chaque fenêtre d'indice (ms) avant de révéler le suivant. */
    clueDurationMs?: number;
}

/** Indice 1 (le plus difficile, révélé en premier) rapporte le plus de points. */
const CLUE_POINTS = [4, 3, 2, 1];
const DEFAULT_CLUE_DURATION_MS = 12000;

/**
 * Variante Duel du round "Face à Face" (Questions pour un Champion, grande
 * finale) : au lieu d'une question classique à essai unique, 4 indices sont
 * révélés un par un (le plus difficile en premier) toutes les 12 secondes
 * tant qu'aucune bonne réponse n'arrive — le joueur actif garde la main sur
 * TOUS les indices de cette question (contrairement à la vraie grande finale
 * qui fait passer la main à l'adversaire à chaque indice : simplification
 * assumée, cf. discussion produit).
 *
 * Score = plus l'indice utilisé est précoce, plus il rapporte (4/3/2/1) ;
 * les 4 indices épuisés sans bonne réponse rapportent 0. Une bonne réponse
 * passe la main à l'adversaire pour la question suivante (comme le Duel
 * classique) ; les indices épuisés la laissent au même joueur.
 *
 * Mode hébergé : mêmes fenêtres de 12s, mais le texte de l'indice ne va qu'au
 * présentateur (`DUEL_EVENTS.hostQuestion`) — il le lit à son rythme, et
 * juge lui-même la réponse donnée à voix haute via `hostJudge` (comme les
 * autres moteurs hébergés), la vérification automatique étant alors ignorée.
 */
export default class FaceAFaceDuelGame extends DuelGame {
    private cluesRevealed = 1;
    private clueTimer?: NodeJS.Timeout;
    /** Score réel de la manche : cumul des points gagnés question après question — jamais le simple flag victoire/défaite du Duel classique. */
    private readonly totalPoints = new Map<string, number>();

    constructor(
        roomId: string,
        io: Server,
        private readonly faceAFaceConfig: FaceAFaceDuelConfig,
        loadQuestions: QuestionLoader
    ) {
        super(roomId, io, faceAFaceConfig, loadQuestions);
    }

    protected override presentQuestion(question: any): void {
        this.cluesRevealed = 1;
        this.broadcastClue(question);
        this.startTick();
        this.armClueTimer(question);
    }

    private armClueTimer(question: any): void {
        this.clearClueTimer();
        this.clueTimer = setTimeout(
            () => this.advanceClue(question),
            this.faceAFaceConfig.clueDurationMs ?? DEFAULT_CLUE_DURATION_MS
        );
    }

    private clearClueTimer(): void {
        if (this.clueTimer) {
            clearTimeout(this.clueTimer);
            this.clueTimer = undefined;
        }
    }

    /** Temps écoulé sans bonne réponse sur l'indice courant (ou mauvaise réponse) : révèle le suivant, ou clôt la question s'il n'y en a plus. */
    private advanceClue(question: any): void {
        if (this.getPhase() !== "question") return;

        if (this.cluesRevealed >= CLUE_POINTS.length) {
            this.clearClueTimer();
            this.emitAnswerResult(this.players[this.activeIndex].name, false, undefined, {
                points: 0,
                cluesRevealed: this.cluesRevealed,
            });
            this.advanceToNextQuestion(false);
            return;
        }

        this.cluesRevealed += 1;
        this.broadcastClue(question);
        this.armClueTimer(question);
    }

    private broadcastClue(question: any): void {
        const activePlayer = this.players[this.activeIndex].name;
        const clueIndex = this.cluesRevealed - 1;
        const cluesTotal = CLUE_POINTS.length;
        const common = {
            questionIndex: this.currentIndex,
            questionsTotal: this.questionIds.length,
            activePlayer,
            clueIndex,
            cluesTotal,
        };

        if (this.faceAFaceConfig.hosted) {
            // Le texte de l'indice ne va qu'au présentateur : les joueurs ne
            // voient que sa position (1/4, 2/4...), pas son contenu.
            this.io.to(this.roomId).emit(DUEL_EVENTS.question, common);
            if (this.faceAFaceConfig.presentatorName) {
                this.emitTo(this.faceAFaceConfig.presentatorName, DUEL_EVENTS.hostQuestion, {
                    clue: question.clues[clueIndex],
                    clueIndex,
                    cluesTotal,
                    activePlayer,
                });
            }
        } else {
            this.io.to(this.roomId).emit(DUEL_EVENTS.question, { ...common, clue: question.clues[clueIndex] });
        }
        this.broadcastState();
    }

    protected override resolveAnswerAttempt(username: string, given: unknown): void {
        if (this.faceAFaceConfig.hosted) {
            // Le joueur répond à voix haute : ce qu'il tape ici n'est
            // qu'indicatif pour le présentateur, seul hostJudge tranche.
            if (this.faceAFaceConfig.presentatorName) {
                const question = this.currentQuestion();
                this.emitTo(this.faceAFaceConfig.presentatorName, DUEL_EVENTS.hostQuestion, {
                    clue: question?.clues?.[this.cluesRevealed - 1],
                    clueIndex: this.cluesRevealed - 1,
                    cluesTotal: CLUE_POINTS.length,
                    activePlayer: username,
                    givenAnswer: given,
                });
            }
            return;
        }

        const question = this.currentQuestion();
        let correct = false;
        try {
            correct = Boolean(verify(username, question, given));
        } catch (error) {
            logger.error(`[duel ${this.roomId}] vérification de réponse impossible`, error);
        }

        this.settleAttempt(username, correct, given, question);
    }

    /**
     * Verdict manuel du présentateur (quizz hébergé) sur la réponse donnée à
     * voix haute par le joueur actif.
     */
    public override hostJudge(presentatorUsername: string, verdict: DuelHostVerdict): void {
        if (!this.faceAFaceConfig.hosted || this.faceAFaceConfig.presentatorName !== presentatorUsername) return;
        if (this.getPhase() !== "question") return;

        this.settleAttempt(this.players[this.activeIndex].name, verdict === "correct", undefined, this.currentQuestion());
    }

    /** Bonne réponse : score selon l'indice courant, la main passe à l'adversaire. Mauvaise réponse : révèle l'indice suivant tout de suite. */
    private settleAttempt(username: string, correct: boolean, given: unknown, question: any): void {
        if (!correct) {
            this.advanceClue(question);
            return;
        }

        this.clearClueTimer();
        const points = CLUE_POINTS[this.cluesRevealed - 1] ?? 0;
        this.totalPoints.set(username, (this.totalPoints.get(username) ?? 0) + points);
        this.emitAnswerResult(username, true, given, { points, cluesRevealed: this.cluesRevealed });
        this.advanceToNextQuestion(true);
    }

    /**
     * Classement par score réel (cumul des points gagnés), jamais le simple
     * flag victoire/défaite du Duel classique — `winnerIndex` ne sert plus
     * qu'à départager un score à égalité (temps restant, ou forfait sur
     * temps écoulé), sans jamais écraser le score réel de chacun.
     */
    protected override buildRanking(winnerIndex: 0 | 1 | null): DuelRanking[] {
        const scored = this.players.map((p, index) => ({
            index: index as 0 | 1,
            name: p.name,
            score: this.totalPoints.get(p.name) ?? 0,
        }));
        scored.sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            if (winnerIndex !== null) return a.index === winnerIndex ? -1 : 1;
            return 0;
        });
        return scored.map(({ name, score }, i) => ({ rank: i + 1, name, score }));
    }

    public override dispose(): void {
        this.clearClueTimer();
        super.dispose();
    }

    protected override buildState(): DuelState {
        const base = super.buildState();
        base.cluesRevealed = this.phase === "question" ? this.cluesRevealed : undefined;
        return base;
    }

    /** Le présentateur qui se reconnecte en pleine question doit récupérer l'indice courant. */
    public override sendStateTo(username: string): void {
        super.sendStateTo(username);
        if (this.faceAFaceConfig.hosted && this.faceAFaceConfig.presentatorName === username && this.getPhase() === "question") {
            const question = this.currentQuestion();
            if (question) {
                this.emitTo(username, DUEL_EVENTS.hostQuestion, {
                    clue: question.clues[this.cluesRevealed - 1],
                    clueIndex: this.cluesRevealed - 1,
                    cluesTotal: CLUE_POINTS.length,
                    activePlayer: this.players[this.activeIndex].name,
                });
            }
        }
    }
}
