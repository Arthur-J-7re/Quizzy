import type { Server } from "socket.io";
import {
    TIMER_EVENTS,
    type TimerHostVerdict,
    type TimerPhase,
    type TimerPlayerState,
    type TimerRanking,
    type TimerState,
} from "../../../shared-types/timer";
import { filterQuestionsByForcedType, verify } from "../../GameFunction/threadHelper";
import { enforceDccMode, sanitizeQuestionForBroadcast } from "../../GameFunction/questionSanitizer";
import logger from "../../utils/logger";
import { ForcedQuestionType, TimerScoringConfig } from "../../../shared-types/scoring";
import PhaseTimerEngine from "../PhaseTimerEngine";

/** Thème minimal nécessaire à la construction d'un tour. */
export interface TimerThemeInput {
    theme_id: number;
    title: string;
    questions: number[];
}

/** Équipe (duo de TEAM_FORMATION ou équipe de salon) : les usernames qui la composent. */
export interface TimerTeamInput {
    id: string;
    members: string[];
}

/**
 * Configuration résolue d'une partie. `themes` est optionnel : c'est le cas
 * classique (issu du quizz Timer) qui l'utilise. EmissionTimerGame source ses
 * thèmes autrement (cf. `resolvePlayerThemes`) et n'a pas à le fournir ici.
 *
 * `hosted` : quizz "avec présentateur" — `presentatorName` reçoit alors la
 * question complète (avec la bonne réponse) et juge lui-même chaque réponse
 * via `hostJudge`, au lieu d'une vérification automatique côté serveur.
 *
 * `teams` : mode duo (après une étape TEAM_FORMATION) — chaque membre garde
 * son propre thème perso, mais les points de ses 2 tours (un par manche, cf.
 * `buildTeamTurnOrder`) sont crédités à son équipe plutôt qu'à lui.
 */
export interface TimerConfig {
    turnDurationMs: number;
    themes?: TimerThemeInput[];
    hosted?: boolean;
    presentatorName?: string;
    teams?: TimerTeamInput[];
    scoring?: TimerScoringConfig;
    forcedType?: ForcedQuestionType;
}

export interface TimerPlayer {
    name: string;
    themeId: number;
    themeTitle: string;
    questions: number[];
    score: number;
    done: boolean;
    teamId?: string;
}

export type QuestionLoader = (ids: number[]) => Promise<any[]>;

export const DEFAULT_SCORING: TimerScoringConfig = {
    correctPoints: 1,
    wrongPoints: 0,
    streakBonus: { everyN: 2, bonusPoints: 1 },
};

function shuffle<T>(array: T[]): T[] {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

/**
 * Moteur du mode Timer : chacun son tour, un décompte personnel (par défaut
 * 100s, configurable sur le quizz) tourne pendant le passage d'un joueur, qui
 * répond aux questions de son thème en enchaînant le plus vite possible.
 *
 * Une mauvaise réponse ne coûte rien d'autre qu'un point manqué : la question
 * est remise à la fin de la file plutôt que d'être écartée, donc un joueur
 * qui épuise son thème avant la fin du temps reboucle sur ses erreurs jusqu'à
 * ce qu'il les trouve, ou que le temps soit écoulé.
 */
export default class TimerGame extends PhaseTimerEngine<TimerPhase, TimerRanking> {
    private players: TimerPlayer[] = [];
    private turnOrder: string[] = [];
    private currentTurnIndex = -1;
    private questionsById = new Map<number, any>();

    /** File de questions du tour en cours (id), consommée par l'avant. */
    private queue: number[] = [];
    private currentQuestionId: number | null = null;
    private currentTurnCorrectCount = 0;
    private currentTurnAnswered = 0;
    private currentTurnPoints = 0;

    // --------------------------------------------------------- mode équipe
    /** Indices (dans turnOrder) de manche 1 déjà résolus par un claimTurn. */
    private resolvedTeamStarts = new Set<number>();
    /** Points gagnés par équipe sur cette étape (mode équipe uniquement). */
    private teamScoreDeltas = new Map<string, number>();
    /** Série de bonnes réponses consécutives en cours, par joueur (remise à 0 sur une erreur). */
    private playerStreaks = new Map<string, number>();

    constructor(
        roomId: string,
        io: Server,
        private readonly config: TimerConfig,
        private readonly loadQuestions: QuestionLoader
    ) {
        super(roomId, io, "waiting", { error: TIMER_EVENTS.error });
    }

    // ---------------------------------------------------------------- cycle

    public async start(playerNames: string[]): Promise<void> {
        if (this.phase !== "waiting") return;
        if (playerNames.length === 0) {
            this.emitError("Il faut au moins un joueur pour lancer la partie.");
            return;
        }

        if (!(await this.assignThemes(playerNames))) {
            return; // resolvePlayerThemes a déjà émis l'erreur qui explique le refus.
        }
        await this.preloadQuestions();

        const empty = this.players.filter((p) => p.questions.length === 0);
        if (empty.length > 0) {
            this.emitError(
                `Aucune question exploitable pour : ${empty.map((p) => p.name).join(", ")}.`
            );
            return;
        }

        if (this.config.teams) {
            this.turnOrder = this.buildTeamTurnOrder();
            for (const t of this.config.teams) this.teamScoreDeltas.set(t.id, 0);
        } else {
            this.turnOrder = this.buildTurnOrder(playerNames);
        }
        this.currentTurnIndex = -1;
        this.broadcastState();
        this.nextTurn();
    }

    /**
     * Ordre de passage (mode individuel, hors équipe). Mélangé par défaut ;
     * point d'extension pour une variante où l'ordre a un sens (ex. ordre de
     * qualification d'une étape précédente) — cf. FourInARowTimerGame.
     */
    protected buildTurnOrder(playerNames: string[]): string[] {
        return shuffle([...playerNames]);
    }

    /**
     * Une manche par rang de membre : manche k = le k-ième membre de chaque
     * équipe qui en a un (une équipe plus nombreuse joue plus de manches,
     * décision du chef de projet). L'ordre des équipes est mélangé une fois ;
     * en manche 1, le membre prévu n'est qu'un choix provisoire — `claimTurn`
     * permute avec le créneau ultérieur du membre qui réclame le tour.
     */
    private buildTeamTurnOrder(): string[] {
        const teams = shuffle([...this.config.teams!]);
        const rounds = Math.max(...teams.map((t) => t.members.length));
        const order: string[] = [];
        for (let k = 0; k < rounds; k++) {
            for (const t of teams) if (t.members[k]) order.push(t.members[k]);
        }
        return order;
    }

    /** Résout un thème par joueur puis peuple `players`. Renvoie false si `resolvePlayerThemes` a refusé. */
    private async assignThemes(playerNames: string[]): Promise<boolean> {
        const resolved = await this.resolvePlayerThemes(playerNames);
        if (!resolved) return false;

        this.players = resolved.map(({ name, theme }) => ({
            name,
            themeId: theme.theme_id,
            themeTitle: theme.title,
            questions: [...theme.questions],
            score: 0,
            done: false,
            teamId: this.config.teams?.find((t) => t.members.includes(name))?.id,
        }));
        return true;
    }

    /**
     * Détermine quel thème revient à quel joueur. Comportement par défaut :
     * un thème tiré au hasard dans le vivier du quizz, par joueur.
     *
     * Point d'extension : EmissionTimerGame le redéfinit pour attribuer à
     * chaque joueur encore en lice son thème personnel assigné en début
     * d'émission, au lieu d'un tirage dans un vivier partagé. FourInARowTimerGame
     * le redéfinit en asynchrone : la promesse reste en attente pendant toute
     * la phase de choix interactive ("themeChoice"), résolue une fois le
     * dernier joueur choisi.
     */
    protected resolvePlayerThemes(
        playerNames: string[]
    ): { name: string; theme: TimerThemeInput }[] | null | Promise<{ name: string; theme: TimerThemeInput }[] | null> {
        const usableThemes = (this.config.themes ?? []).filter((t) => t.questions.length > 0);
        if (usableThemes.length < playerNames.length) {
            this.emitError(
                `Ce quizz ne propose que ${usableThemes.length} thème(s) jouable(s) pour ${playerNames.length} joueur(s).`
            );
            return null;
        }
        const pool = shuffle([...usableThemes]).slice(0, playerNames.length);
        return playerNames.map((name, i) => ({ name, theme: pool[i] }));
    }

    private async preloadQuestions(): Promise<void> {
        const ids = [...new Set(this.players.flatMap((p) => p.questions))];
        try {
            const questions = await this.loadQuestions(ids);
            for (const question of questions) {
                this.questionsById.set(Number(question.question_id), question);
            }
        } catch (error) {
            logger.error(`[timer ${this.roomId}] chargement des questions impossible`, error);
        }
        // Une question sans contenu exploitable, ou dont le type n'est pas
        // autorisé par le type forcé du quizz, est retirée plutôt que de
        // bloquer un tour au moment où elle sortirait de la file.
        const allowedIds = new Set(
            filterQuestionsByForcedType([...this.questionsById.values()], this.config.forcedType).map((q) =>
                Number(q.question_id)
            )
        );
        for (const player of this.players) {
            player.questions = player.questions.filter((id) => allowedIds.has(id));
        }
    }

    // ----------------------------------------------------------------- tour

    private nextTurn(): void {
        this.clearPhaseTimer();
        const nextIndex = this.findNextPendingIndex();
        if (nextIndex === -1) {
            this.finish();
            return;
        }
        this.currentTurnIndex = nextIndex;

        if (this.isUnresolvedTeamStart(nextIndex)) {
            this.awaitDuoChoice(nextIndex);
            return;
        }
        this.beginTurn();
    }

    private findNextPendingIndex(): number {
        for (let i = 0; i < this.turnOrder.length; i++) {
            const player = this.playerByName(this.turnOrder[i]);
            if (player && !player.done) return i;
        }
        return -1;
    }

    /** Manche 1 (les `teams.length` premiers créneaux) dont le duo n'a pas encore choisi qui commence. */
    private isUnresolvedTeamStart(index: number): boolean {
        return Boolean(this.config.teams) && index < this.config.teams!.length && !this.resolvedTeamStarts.has(index);
    }

    /** Met la partie en pause : les 2 membres du duo attendu peuvent réclamer ce tour via `claimTurn`. */
    private awaitDuoChoice(index: number): void {
        const player = this.playerByName(this.turnOrder[index]);
        const team = this.config.teams?.find((t) => t.id === player?.teamId);
        if (!team) {
            // Ne devrait pas arriver (turnOrder construit à partir des mêmes
            // équipes) : on tente quand même le tour plutôt que de bloquer.
            this.beginTurn();
            return;
        }
        this.phase = "awaitingDuoChoice";
        this.clearPhaseTimer();
        this.broadcastState();
    }

    /** N'importe quel membre du duo attendu peut réclamer le tour de manche 1. */
    /**
     * Réservé à FourInARowTimerGame : no-op ici, seule cette variante a une
     * phase "themeChoice" à résoudre par un choix de joueur.
     */
    public pickTheme(_username: string, _themeId: number): void {}

    public claimTurn(username: string): void {
        if (this.phase !== "awaitingDuoChoice") return;
        const index = this.currentTurnIndex;
        if (!this.isUnresolvedTeamStart(index)) return;

        const planned = this.turnOrder[index];
        if (username !== planned) {
            const team = this.config.teams!.find((t) => t.members.includes(planned));
            if (!team?.members.includes(username)) return; // pas un membre de cette équipe
            const later = this.turnOrder.indexOf(username, index + 1);
            if (later < 0) return;
            // Le réclamant prend ce créneau, le membre prévu prend le sien.
            this.turnOrder[index] = username;
            this.turnOrder[later] = planned;
        }
        this.resolvedTeamStarts.add(index);
        this.beginTurn();
    }

    private beginTurn(): void {
        const player = this.currentPlayer();
        if (!player) return;

        this.queue = shuffle([...player.questions]);
        this.currentQuestionId = null;
        this.currentTurnCorrectCount = 0;
        this.currentTurnAnswered = 0;
        this.currentTurnPoints = 0;
        this.phase = "turn";

        this.io.to(this.roomId).emit(TIMER_EVENTS.turnStart, {
            player: player.name,
            themeTitle: player.themeTitle,
            durationMs: this.config.turnDurationMs,
        });
        this.startPhaseTimer(this.config.turnDurationMs, () => this.endTurn());
        this.broadcastState();
        this.sendNextQuestion();
    }

    private sendNextQuestion(): void {
        const player = this.currentPlayer();
        if (!player) return;

        if (this.queue.length === 0) {
            // Plus aucune question à poser (tout a fini par être trouvé) :
            // inutile d'attendre la fin du chrono pour passer au suivant.
            this.endTurn();
            return;
        }

        const questionId = this.queue.shift()!;
        this.currentQuestionId = questionId;
        const question = this.questionsById.get(questionId);

        // Diffusée à toute la room (autres joueurs en attente + /show) :
        // sanitizeQuestion retire déjà la bonne réponse, rien à protéger.
        this.io.to(this.roomId).emit(TIMER_EVENTS.question, {
            player: player.name,
            question: this.sanitizeQuestion(question),
        });

        // Le présentateur voit la question complète (avec la bonne réponse) :
        // c'est lui qui juge, pas le serveur.
        if (this.config.hosted && this.config.presentatorName) {
            this.emitTo(this.config.presentatorName, TIMER_EVENTS.hostQuestion, {
                player: player.name,
                question,
            });
        }
    }

    /**
     * Réponse du joueur actif à la question en cours. En mode hébergé (quizz
     * "avec présentateur"), le joueur répond à voix haute : ce que ce champ
     * contient n'est que transmis au présentateur à titre indicatif, il ne
     * compte jamais comme réponse — seul `hostJudge` tranche.
     */
    public answer(username: string, given: unknown): void {
        if (this.phase !== "turn") return;
        const player = this.currentPlayer();
        if (!player || player.name !== username) return;
        if (this.currentQuestionId === null) return;

        if (this.config.hosted) {
            if (this.config.presentatorName) {
                this.emitTo(this.config.presentatorName, TIMER_EVENTS.hostQuestion, {
                    player: player.name,
                    question: this.questionsById.get(this.currentQuestionId),
                    givenAnswer: given,
                });
            }
            return;
        }

        const questionId = this.currentQuestionId;
        const question = this.questionsById.get(questionId);
        let correct = false;
        try {
            correct = Boolean(verify(username, question, this.enforceDccMode(question, given)));
        } catch (error) {
            logger.error(`[timer ${this.roomId}] vérification de réponse impossible`, error);
        }

        this.resolveAnswer(correct, given);
    }

    /**
     * Verdict manuel du présentateur sur la réponse en cours (quizz hébergé).
     * "passe la question" est traité comme une mauvaise réponse : aucun point,
     * remise en fin de file — seul le libellé diffère côté présentateur.
     */
    public hostJudge(presentatorUsername: string, verdict: TimerHostVerdict): void {
        if (!this.config.hosted || this.config.presentatorName !== presentatorUsername) return;
        if (this.phase !== "turn" || this.currentQuestionId === null) return;

        this.resolveAnswer(verdict === "correct", undefined);
    }

    /** Score, remise en file si besoin, et diffusion du résultat — partagé entre validation auto et jugement présentateur. */
    private resolveAnswer(correct: boolean, givenAnswer: unknown): void {
        const player = this.currentPlayer();
        if (!player || this.currentQuestionId === null) return;

        const questionId = this.currentQuestionId;
        this.currentQuestionId = null;
        this.currentTurnAnswered++;
        const scoring = this.config.scoring ?? DEFAULT_SCORING;
        let points = correct ? scoring.correctPoints : scoring.wrongPoints;
        let streak = this.playerStreaks.get(player.name) ?? 0;
        if (correct) {
            streak += 1;
            this.playerStreaks.set(player.name, streak);
            if (streak % scoring.streakBonus.everyN === 0) {
                points += scoring.streakBonus.bonusPoints;
            }
            // Score individuel gardé à titre informatif même en mode équipe ;
            // c'est le score d'équipe (ci-dessous) qui compte pour la suite.
            player.score += points;
            this.currentTurnCorrectCount++;
            this.currentTurnPoints += points;
            if (player.teamId) {
                this.teamScoreDeltas.set(player.teamId, (this.teamScoreDeltas.get(player.teamId) ?? 0) + points);
            }
        } else {
            streak = 0;
            this.playerStreaks.set(player.name, 0);
            // Remise en fin de file plutôt qu'écartée : le joueur reboucle
            // sur ses erreurs s'il a épuisé le reste avant la fin du temps.
            this.queue.push(questionId);
        }

        this.io.to(this.roomId).emit(TIMER_EVENTS.result, {
            player: player.name,
            correct,
            pointsEarned: points,
            givenAnswer,
        });

        // Point d'extension : FourInARowTimerGame arrête le tour dès que le
        // joueur atteint le streak cible, sans attendre la fin du chrono.
        const endNow = this.onAnswerScored(player, correct, streak);
        this.broadcastState();

        if (endNow) {
            this.endTurn();
        } else {
            this.sendNextQuestion();
        }
    }

    /**
     * Appelé juste après qu'une réponse a été scorée (streak déjà à jour).
     * No-op par défaut. Renvoyer `true` termine le tour immédiatement au lieu
     * d'enchaîner sur la question suivante — cf. FourInARowTimerGame.
     */
    protected onAnswerScored(_player: TimerPlayer, _correct: boolean, _streak: number): boolean {
        return false;
    }

    protected endTurn(): void {
        if (this.phase !== "turn") return;
        this.clearPhaseTimer();
        const player = this.currentPlayer();
        if (!player) return;

        player.done = true;
        this.phase = "turnEnd";
        this.currentQuestionId = null;

        this.io.to(this.roomId).emit(TIMER_EVENTS.turnEnd, {
            player: player.name,
            correctCount: this.currentTurnCorrectCount,
            questionsAnswered: this.currentTurnAnswered,
            pointsEarned: this.currentTurnPoints,
        });
        this.broadcastState();

        this.nextTurn();
    }

    private finish(): void {
        this.clearPhaseTimer();
        this.phase = "finished";
        // En mode équipe, le classement (et donc ce que Thread.finalizeStep
        // crédite) porte sur les ids d'équipe plutôt que sur les joueurs.
        // Rang de compétition : les ex æquo partagent leur rang (sinon le départage de la coupe ne se déclenche jamais).
        const teamSorted = [...this.teamScoreDeltas.entries()].sort((a, b) => b[1] - a[1]);
        const playerSorted = [...this.players].sort((a, b) => b.score - a.score);
        const ranking: TimerRanking[] = this.config.teams
            ? teamSorted.map(([id, score]) => ({ rank: 1 + teamSorted.filter((o) => o[1] > score).length, name: id, score }))
            : playerSorted.map((p) => ({ rank: 1 + playerSorted.filter((o) => o.score > p.score).length, name: p.name, score: p.score }));
        this.broadcastState();
        this.io.to(this.roomId).emit(TIMER_EVENTS.finished, { ranking });
        logger.debug(`[timer ${this.roomId}] partie terminée`);
        this.finishWith(ranking);
    }

    // ------------------------------------------------------------- diffusion

    protected buildState(): TimerState {
        const players: TimerPlayerState[] = this.players.map((p) => ({
            name: p.name,
            themeTitle: p.themeTitle,
            score: p.score,
            done: p.done,
        }));

        let awaitingDuoMembers: string[] | undefined;
        if (this.phase === "awaitingDuoChoice") {
            const player = this.playerByName(this.turnOrder[this.currentTurnIndex]);
            const team = this.config.teams?.find((t) => t.id === player?.teamId);
            if (team) awaitingDuoMembers = team.members;
        }

        return {
            phase: this.phase,
            players,
            currentPlayer: this.phase === "turn" ? this.currentPlayer()?.name ?? null : null,
            currentTurnCorrectCount: this.currentTurnCorrectCount,
            remainingMs: this.remainingMs(),
            awaitingDuoMembers,
        };
    }

    public broadcastState(): void {
        this.io.to(this.roomId).emit(TIMER_EVENTS.state, this.buildState());
    }

    /**
     * Renvoie l'état public (+ question en cours, sans la bonne réponse) à un
     * spectateur `/show` qui rejoint après le début du tour : sans ça, il ne
     * voit rien tant qu'aucune diffusion (nouvelle question, réponse...) ne
     * survient.
     */
    public sendPublicStateTo(socketId: string): void {
        this.io.to(socketId).emit(TIMER_EVENTS.state, this.buildState());
        if (this.phase === "turn" && this.currentQuestionId !== null) {
            const player = this.currentPlayer();
            const question = this.questionsById.get(this.currentQuestionId);
            if (player && question) {
                this.io.to(socketId).emit(TIMER_EVENTS.question, {
                    player: player.name,
                    question: this.sanitizeQuestion(question),
                });
            }
        }
    }

    /** Renvoie l'état courant à un seul joueur (reconnexion, arrivée tardive). */
    public sendStateTo(username: string): void {
        this.emitTo(username, TIMER_EVENTS.state, this.buildState());

        // Le présentateur qui se reconnecte en pleine question doit récupérer
        // sa vue (question + bonne réponse) : sans ça, plus personne ne peut
        // faire avancer la partie tant qu'un nouveau tour ne démarre pas.
        if (this.config.hosted && this.config.presentatorName === username
            && this.phase === "turn" && this.currentQuestionId !== null) {
            const player = this.currentPlayer();
            if (player) {
                this.emitTo(username, TIMER_EVENTS.hostQuestion, {
                    player: player.name,
                    question: this.questionsById.get(this.currentQuestionId),
                });
            }
        }
    }

    /** Retire la bonne réponse avant d'envoyer la question au joueur actif. */
    private sanitizeQuestion(question: any): any {
        return sanitizeQuestionForBroadcast(question, { roomId: this.roomId, forcedType: this.config.forcedType });
    }

    /** Le serveur impose le sous-mode DCC (Carré/Cash, jamais laissé au choix du joueur). */
    private enforceDccMode(question: any, given: unknown): unknown {
        return enforceDccMode(question, given, { roomId: this.roomId, forcedType: this.config.forcedType });
    }

    private currentPlayer(): TimerPlayer | null {
        if (this.currentTurnIndex < 0 || this.currentTurnIndex >= this.turnOrder.length) return null;
        return this.playerByName(this.turnOrder[this.currentTurnIndex]);
    }

    private playerByName(name: string): TimerPlayer | null {
        return this.players.find((p) => p.name === name) ?? null;
    }
}
