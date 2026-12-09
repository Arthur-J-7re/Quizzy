import type { Server } from "socket.io";
import DuelGame, { type DuelConfig, type QuestionLoader } from "./DuelGame";
import {
    DUEL_EVENTS,
    type DuelHostVerdict,
    type DuelRanking,
    type DuelState,
    type FaceAFaceStage,
} from "../../../shared-types/duel";
import { verify } from "../../GameFunction/threadHelper";
import logger from "../../utils/logger";

export interface FaceAFaceDuelConfig extends DuelConfig {
    /** Le créateur du salon est présentateur : lui seul voit le texte des indices, il les lit à voix haute et juge. */
    hosted?: boolean;
    presentatorName?: string;
    /** Durée d'un palier de la jauge (ms) : 4 paliers par question. */
    clueDurationMs?: number;
}

/** Points du palier courant : indice 1 (le plus difficile) = 4 pts, … indice 4 = 1 pt. */
const TIER_POINTS = [4, 3, 2, 1];
const DEFAULT_TIER_MS = 5000;
const TARGET_SCORE = 13;
const TICK_MS = 250;
/** Sans présentateur : temps pour taper sa réponse après le buzz. */
const ANSWER_MS = 3000;

/**
 * Round "Face à Face" (Questions pour un Champion, grande finale).
 *
 * Pour chaque question :
 *  1. "choice" : le joueur qui choisit (alternance à chaque question, le mieux
 *     classé de l'étape précédente commence) voit le thème et prend la main
 *     ou la laisse à l'adversaire.
 *  2. "clues" : une jauge de 4 paliers × 5 s tourne, un nouvel indice à chaque
 *     palier (4, 3, 2 puis 1 pt). Seul le joueur qui a la main peut répondre.
 *     Mauvaise réponse : la main passe à l'autre, la jauge reprend sans
 *     changer de palier. À chaque passage de palier k (5 s, 10 s, 15 s), la
 *     main change aussi si elle a changé moins de k fois jusque-là.
 *     Pour répondre, le joueur qui a la main buzze : la jauge s'arrête ; sans
 *     présentateur il a 3 s pour taper sa réponse (délai dépassé = erreur).
 *  3. Bonne réponse : points du palier, question suivante. Jauge vide : 0 pt.
 *
 * Le premier à 13 points gagne ; questions épuisées : meilleur score, et à
 * égalité le dernier à avoir marqué.
 *
 * Mode hébergé : les indices ne vont qu'au présentateur ; le joueur qui a la
 * main buzze ("buzzed", jauge en pause), répond à voix haute, le présentateur
 * juge (`hostJudge`). Les `remainingMs` du Duel classique ne servent pas ici.
 */
export default class FaceAFaceDuelGame extends DuelGame {
    private stage: FaceAFaceStage = "choice";
    private chooserIndex: 0 | 1 = 0;
    private hand: 0 | 1 | null = null;
    private handChanges = 0;
    private elapsedMs = 0;
    private gaugeTimer?: NodeJS.Timeout;
    private answerTimer?: NodeJS.Timeout;
    private lastGaugeAt = 0;
    private readonly scores = new Map<string, number>();
    private lastScorer: 0 | 1 | null = null;

    constructor(
        roomId: string,
        io: Server,
        private readonly faceAFaceConfig: FaceAFaceDuelConfig,
        loadQuestions: QuestionLoader
    ) {
        super(roomId, io, faceAFaceConfig, loadQuestions);
    }

    private get tierMs(): number {
        return this.faceAFaceConfig.clueDurationMs ?? DEFAULT_TIER_MS;
    }

    private get tier(): number {
        return Math.min(TIER_POINTS.length - 1, Math.floor(this.elapsedMs / this.tierMs));
    }

    private other(index: 0 | 1): 0 | 1 {
        return index === 0 ? 1 : 0;
    }

    private indexOf(username: string): 0 | 1 | -1 {
        if (this.players[0].name === username) return 0;
        if (this.players[1].name === username) return 1;
        return -1;
    }

    // ------------------------------------------------------------- question

    /** Appelé par DuelGame.nextQuestion : nouvelle question = écran de choix du thème. */
    protected override presentQuestion(): void {
        if (this.currentIndex > 0) this.chooserIndex = this.other(this.chooserIndex);
        this.stage = "choice";
        this.hand = null;
        this.handChanges = 0;
        this.elapsedMs = 0;
        this.broadcastState();
    }

    /** Le joueur qui voit le thème prend la main (`start`) ou la laisse à l'adversaire. */
    public choose(username: string, start: boolean): void {
        if (this.phase !== "question" || this.stage !== "choice") return;
        if (this.players[this.chooserIndex].name !== username) return;

        this.hand = start ? this.chooserIndex : this.other(this.chooserIndex);
        this.activeIndex = this.hand;
        this.stage = "clues";
        this.sendHostClue();
        this.broadcastState();
        this.startGauge();
    }

    private startGauge(): void {
        this.stopGauge();
        this.lastGaugeAt = Date.now();
        this.gaugeTimer = setInterval(() => this.gaugeTick(), TICK_MS);
    }

    private stopGauge(): void {
        if (this.gaugeTimer) {
            clearInterval(this.gaugeTimer);
            this.gaugeTimer = undefined;
        }
    }

    private gaugeTick(): void {
        const now = Date.now();
        const before = this.tier;
        this.elapsedMs += now - this.lastGaugeAt;
        this.lastGaugeAt = now;

        if (this.elapsedMs >= this.tierMs * TIER_POINTS.length) {
            this.endQuestion(null);
            return;
        }
        if (this.tier !== before) {
            // Palier k franchi : la main change si elle a changé moins de k fois.
            if (this.handChanges < this.tier) this.switchHand();
            this.sendHostClue();
        }
        this.broadcastState();
    }

    private switchHand(): void {
        this.hand = this.other(this.hand ?? this.chooserIndex);
        this.activeIndex = this.hand;
        this.handChanges += 1;
    }

    // -------------------------------------------------------------- réponse

    /** Mode non hébergé : réponse tapée par le joueur qui a buzzé. */
    public override answer(username: string, given: unknown): void {
        if (this.faceAFaceConfig.hosted) return;
        if (this.phase !== "question" || this.stage !== "buzzed") return;
        if (this.hand === null || this.players[this.hand].name !== username) return;

        let correct = false;
        try {
            correct = Boolean(verify(username, this.currentQuestion(), given));
        } catch (error) {
            logger.error(`[faceAFace ${this.roomId}] vérification de réponse impossible`, error);
        }
        this.settle(correct, given);
    }

    /** Le joueur qui a la main buzze : la jauge s'arrête le temps du verdict (hébergé) ou de la réponse tapée. */
    public buzz(username: string): void {
        if (this.phase !== "question" || this.stage !== "clues") return;
        if (this.hand === null || this.players[this.hand].name !== username) return;

        this.stopGauge();
        this.stage = "buzzed";
        if (!this.faceAFaceConfig.hosted) {
            this.answerTimer = setTimeout(() => this.settle(false, undefined), ANSWER_MS);
        }
        this.broadcastState();
    }

    private stopAnswerTimer(): void {
        if (this.answerTimer) {
            clearTimeout(this.answerTimer);
            this.answerTimer = undefined;
        }
    }

    /** Verdict du présentateur — accepté aussi sans buzz préalable (réponse donnée à voix haute). */
    public override hostJudge(presentatorUsername: string, verdict: DuelHostVerdict): void {
        if (!this.faceAFaceConfig.hosted || this.faceAFaceConfig.presentatorName !== presentatorUsername) return;
        if (this.phase !== "question" || (this.stage !== "clues" && this.stage !== "buzzed")) return;
        this.settle(verdict === "correct", undefined);
    }

    private settle(correct: boolean, given: unknown): void {
        this.stopAnswerTimer();
        if (correct) {
            this.endQuestion(this.hand, given);
            return;
        }
        const player = this.players[this.hand!].name;
        this.switchHand();
        this.emitAnswerResult(player, false, given, { points: 0, nextActivePlayer: this.players[this.hand!].name });
        this.stage = "clues";
        this.sendHostClue();
        this.broadcastState();
        if (!this.gaugeTimer) this.startGauge();
    }

    /** `winner` null : jauge vide, personne ne marque. */
    private endQuestion(winner: 0 | 1 | null, given?: unknown): void {
        this.stopGauge();
        const answer = this.currentQuestion()?.answers?.[0];
        const points = winner === null ? 0 : TIER_POINTS[this.tier];
        const player = winner === null ? this.players[this.hand ?? this.chooserIndex].name : this.players[winner].name;

        if (winner !== null) {
            this.scores.set(player, (this.scores.get(player) ?? 0) + points);
            this.lastScorer = winner;
        }
        this.emitAnswerResult(player, winner !== null, given, { points, answer, nextActivePlayer: this.players[this.other(this.chooserIndex)].name });

        if (winner !== null && (this.scores.get(player) ?? 0) >= TARGET_SCORE) {
            this.finish(winner);
            return;
        }
        this.nextQuestion();
    }

    // ----------------------------------------------------------------- fin

    /** Questions épuisées : meilleur score, à égalité le dernier à avoir marqué. */
    protected override finishByTime(): void {
        const [a, b] = this.players.map((p) => this.scores.get(p.name) ?? 0);
        if (a !== b) this.finish(a > b ? 0 : 1);
        else this.finish(this.lastScorer);
    }

    protected override buildRanking(winnerIndex: 0 | 1 | null): DuelRanking[] {
        const scored = this.players.map((p, index) => ({ index, name: p.name, score: this.scores.get(p.name) ?? 0 }));
        scored.sort((a, b) => b.score - a.score || (winnerIndex === null ? 0 : a.index === winnerIndex ? -1 : 1));
        // Un vainqueur désigné (départage) garde le rang 1 ; sans lui, l'égalité partage le rang.
        return scored.map(({ name, score }, i) => ({
            rank: winnerIndex === null ? 1 + scored.filter((o) => o.score > score).length : i + 1,
            name,
            score,
        }));
    }

    public override dispose(): void {
        this.stopGauge();
        this.stopAnswerTimer();
        super.dispose();
    }

    // ------------------------------------------------------------ diffusion

    protected override buildState(): DuelState {
        const base = super.buildState();
        const question = this.currentQuestion();
        const inQuestion = this.phase === "question" && this.stage !== "choice";
        base.activePlayer = this.phase === "question" && this.hand !== null ? this.players[this.hand].name : null;
        base.faceAFace = {
            stage: this.stage,
            chooser: this.players[this.chooserIndex].name,
            // Thème = 1er tag (questionManager.getQuestionsByIds renvoie déjà les noms).
            theme: question?.tags?.[0] ?? "Sans thème",
            hand: base.activePlayer,
            elapsedMs: this.elapsedMs,
            tierDurationMs: this.tierMs,
            tier: this.tier,
            tierPoints: TIER_POINTS,
            clues: inQuestion && !this.faceAFaceConfig.hosted ? (question?.clues ?? []).slice(0, this.tier + 1) : [],
            scores: Object.fromEntries(this.players.map((p) => [p.name, this.scores.get(p.name) ?? 0])),
            target: TARGET_SCORE,
            answerMs: this.faceAFaceConfig.hosted ? undefined : ANSWER_MS,
        };
        return base;
    }

    /** Hébergé : indice courant + réponse attendue au seul présentateur. */
    private sendHostClue(): void {
        const presentator = this.faceAFaceConfig.presentatorName;
        if (!this.faceAFaceConfig.hosted || !presentator || this.hand === null) return;
        const question = this.currentQuestion();
        this.emitTo(presentator, DUEL_EVENTS.hostQuestion, {
            clue: question?.clues?.[this.tier],
            clueIndex: this.tier,
            cluesTotal: TIER_POINTS.length,
            activePlayer: this.players[this.hand].name,
            answers: question?.answers ?? [],
        });
    }

    /** Reconnexion du présentateur en pleine question : il récupère l'indice courant. */
    public override sendStateTo(username: string): void {
        super.sendStateTo(username);
        if (username === this.faceAFaceConfig.presentatorName && this.phase === "question" && this.stage !== "choice") {
            this.sendHostClue();
        }
    }
}
