import { fourInARowQuizzError } from "../../../shared-types/fourInARow";
import Room from "../Room";
import User from "../../Interface/User";
import { teamStepError } from "../../../shared-types/teams";
import { PICKBAN_CHOICE_MS, PICKBAN_PREVIEW_MS } from "../../../shared-types/pickban";
import GridGame, { type GridConfig, DEFAULT_SCORING as DEFAULT_GRID_SCORING } from "../Grid/GridGame";
import EmissionGridGame, { type EmissionGridConfig } from "../Grid/EmissionGridGame";
import PickBanGame, { type PickBanConfig, DEFAULT_SCORING as DEFAULT_PICKBAN_SCORING } from "../PickBan/PickBanGame";
import ListGame, { type ListConfig, DEFAULT_SCORING as DEFAULT_LIST_SCORING } from "../List/ListGame";
import TimerGame, { type TimerConfig, DEFAULT_SCORING as DEFAULT_TIMER_SCORING } from "../Timer/TimerGame";
import EmissionTimerGame, { type EmissionTimerConfig } from "../Timer/EmissionTimerGame";
import FourInARowTimerGame, { type FourInARowConfig } from "../Timer/FourInARowTimerGame";
import DuelGame, { type DuelConfig } from "../Duel/DuelGame";
import FaceAFaceDuelGame, { type FaceAFaceDuelConfig } from "../Duel/FaceAFaceDuelGame";
import PointsGame, { type PointsConfig, type QuestionDrawer, DEFAULT_SCORING as DEFAULT_POINTS_SCORING } from "../Points/PointsGame";
import MasqueMotGame from "../MasqueMot/MasqueMotGame";
import { drawMasqueMotRounds, type MasqueMotRound } from "../../function/masqueMotQuestions";
import { sanitizeMasqueMotSettings } from "../../../shared-types/masqueMot";
import BrGame, { type BrConfig } from "../BR/BrGame";
import PhareOuestGame from "../PhareOuest/PhareOuestGame";
import CinqEtagesGame from "../CinqEtages/CinqEtagesGame";
import { drawCinqEtagesBoard, mongoCandidates } from "../../function/cinqEtagesBoard";
import ConqueteGame from "../Conquete/ConqueteGame";
import { drawConqueteBoard } from "../../function/conqueteBoard";
import { CONQUETE_PALETTE, conqueteQuizzError, sanitizeConqueteSettings, type ConqueteCellDef } from "../../../shared-types/conquete";
import { sanitizeCinqEtagesSettings, type CinqEtagesTheme } from "../../../shared-types/cinqEtages";
import { PHARE_OUEST_EVENTS, sanitizePhareOuestSettings, type PhareOuestFinished } from "../../../shared-types/phareOuest";
import type { TimerHostVerdict } from "../../../shared-types/timer";
import type { DuelHostVerdict } from "../../../shared-types/duel";
import type { ShowView } from "../../../shared-types/show";
import { DEFAULT_DCC_POINTS, FORCED_TYPE_ALLOWED_MODES, type ForcedQuestionType } from "../../../shared-types/scoring";
import quizzManager from "../../function/quizzManager";
import questionManager from "../../function/questionManager";
import tagManager from "../../function/tagManager";
import getterPlay from "../../function/getterPlay";
import { canRoomUse, isQuizzEffectivelyPublic } from "../../function/publicationStatus";
import { resolveIntrusAsQcm } from "../../GameFunction/threadHelper";
import { io } from "../../index";
import logger from "../../utils/logger";
import EmissionStepRunner, { type FinishStepOpts } from "./EmissionStepRunner";
import NinePointsGame from "../List/NinePointsGame";
import type { NinePointsHostVerdict } from "../../../shared-types/ninePoints";
import JokerGame from "../List/JokerGame";
import { JOKER_MIN_QUESTIONS, trimJokerDraw, type JokerKind } from "../../../shared-types/joker";
import { autoFillQuestions } from "../../function/questionAutoFill";
import { autoEmissionDeps, generateAutoEmission } from "../../function/autoEmission";
import { recalcStepCounts } from "../../../shared-types/emission";
import achievementManager from "../../function/achievementManager";
import { gameAchievementEntries, modeWinCounter } from "../../function/achievementGame";
import { correctPlayers, isResultEvent, knockedOutPlayers, resultKey } from "../../function/correctAnswers";

const cinqEtagesSettingsOf = (step: any) => sanitizeCinqEtagesSettings({
    themes: step.cinqEtagesThemes, answerMs: step.cinqEtagesAnswerMs, penalty: step.cinqEtagesPenalty, dcc: step.cinqEtagesDcc,
});
const conqueteSettingsOf = (step: any) => sanitizeConqueteSettings({
    size: step.conqueteSize, answerMs: step.conqueteAnswerMs, dcc: step.conqueteDcc,
});
const masqueMotSettingsOf = (step: any) => sanitizeMasqueMotSettings({
    rounds: step.masqueMotRounds, maskMs: step.masqueMotMaskMs, guessMs: step.masqueMotGuessMs, showTheme: step.masqueMotShowTheme,
});

/** Étapes qui jouent un quizz de la bibliothèque : même chargeur que leur `start…` (cf. preflightError). */
const STEP_QUIZZ: Record<string, { load: (id: number) => Promise<any>; label: string }> = {
    LIST: { load: (id) => quizzManager.getListFamilyQuizz(id), label: "quizz" },
    DUEL: { load: (id) => quizzManager.getListFamilyQuizz(id), label: "quizz" },
    GRID: { load: (id) => quizzManager.getGridQuizz(id), label: "quizz Grid" },
    PICKANDBAN: { load: (id) => quizzManager.getPickAndBanQuizz(id), label: "quizz Pick & Ban" },
    TIMER: { load: (id) => quizzManager.getTimerOrFourInARowQuizz(id), label: "quizz Timer" },
    CINQETAGES: { load: (id) => quizzManager.getCinqEtagesQuizz(id), label: "quizz Cinq Étages" },
    CONQUETE: { load: (id) => quizzManager.getConqueteQuizz(id), label: "quizz Conquête" },
};

/**
 * Chef d'orchestre d'une partie. L'émission fournie par le client est un objet
 * JSON simple ({title, steps:[{mode, quizz, ...}]}) : on la lit défensivement.
 * L'ancienne version appelait `emission.getCurrentStepType()`, qui n'existe pas
 * sur cet objet, et faisait donc planter la construction de la Room.
 *
 * Dispatch par mode + cycle de vie des moteurs de jeu (`*Game.ts`) uniquement :
 * l'orchestration de l'émission (score, bonus/malus, élimination, équipes,
 * quelle étape est en cours) vit dans `EmissionStepRunner` (cf. CODE_QUALITY.md,
 * point 2). `started`/`currentStep` restent des propriétés publiques de
 * `Thread` — via des accesseurs délégués — pour qu'aucun appelant externe
 * (`GameFunction/room.ts`, `Room.getInfo()`) n'ait à changer.
 */
export default class Thread {
    public room: Room;
    public players: { [name: string]: User };

    private readonly stepRunner: EmissionStepRunner;

    private grid: GridGame | null = null;
    private pickBan: PickBanGame | null = null;
    private list: ListGame | null = null;
    private ninePoints: NinePointsGame | null = null;
    private joker: JokerGame | null = null;
    /** Partie Joker sans quizz : questions tirées pendant preflightError, consommées par startJokerGame. */
    private jokerDraw: { questions: number[]; choiceCount: number } | null = null;
    /** Émission automatique : un quizz généré (en mémoire) par étape, tous au premier lancement. */
    private autoQuizzes: (any | null)[] | null = null;
    private timer: TimerGame | null = null;
    private duel: DuelGame | null = null;
    private points: PointsGame | null = null;
    private masqueMot: MasqueMotGame | null = null;
    /** Manches tirées pendant preflightError, consommées par startMasqueMot. */
    private masqueMotDraw: MasqueMotRound[] | null = null;
    private br: BrGame | null = null;
    private phareOuest: PhareOuestGame | null = null;
    private cinqEtages: CinqEtagesGame | null = null;
    /** Plateau généré tiré pendant preflightError, consommé par startCinqEtages. */
    private cinqEtagesDraw: CinqEtagesTheme[] | null = null;
    private conquete: ConqueteGame | null = null;
    /** Grille tirée pendant preflightError, consommée par startConquete. */
    private conqueteDraw: ConqueteCellDef[] | null = null;

    // --- Succès : bonnes réponses relevées au passage, comptées en fin d'émission ---
    /** Joueurs crédités par question (étape + clé de `resultKey`) : la dernière émission fait foi. */
    private correctByKey = new Map<string, string[]>();
    /** Résultats sans index de question (Timer) : simple cumul. */
    private correctLoose: string[] = [];
    /** Salon en équipes : dernier membre qui a répondu pour chaque équipe, crédité de ses bonnes réponses. */
    // shortcut: un coéquipier dont la réponse arrive après celle qui a compté (ignorée par le moteur) prend le crédit ; limite acceptée.
    private lastAnswerer = new Map<string, string>();
    /** Phare Ouest : vainqueurs désignés par le moteur (une fin « personne ne gagne » n'en a aucun). */
    private phareOuestWinners: string[] | null = null;
    /** Mis hors jeu par le moteur (KO en BR, Phare Ouest) : comptent comme éliminés pour les succès. */
    private knockedOut = new Set<string>();
    /** Une fin d'émission ne se compte qu'une fois par lancement. */
    private achievementsRecorded = false;

    /**
     * `io` passé aux moteurs : chaque `emit` d'un événement de résultat connu
     * est relevé (bonnes réponses des succès), puis transmis tel quel. Seuls
     * `to`/`in` sont interceptés : les moteurs n'utilisent que `io.to(x).emit`.
     */
    private readonly gameIo: any = new Proxy(io, {
        get: (target, prop, receiver) => {
            const value = Reflect.get(target, prop, receiver);
            if (prop !== "to" && prop !== "in") return value;
            return (...args: unknown[]) => {
                const op = value.apply(target, args);
                return new Proxy(op, {
                    get: (opTarget, opProp, opReceiver) => {
                        const fn = Reflect.get(opTarget, opProp, opReceiver);
                        if (opProp !== "emit") return fn;
                        return (event: string, ...rest: unknown[]) => {
                            // Le jeu d'abord : un succès raté ne doit jamais bloquer l'envoi.
                            const sent = fn.apply(opTarget, [event, ...rest]);
                            try {
                                if (isResultEvent(event)) this.recordResult(event, rest[0]);
                                for (const name of knockedOutPlayers(event, rest[0])) this.knockedOut.add(name);
                                if (event === PHARE_OUEST_EVENTS.finished) {
                                    const end = (rest[0] as PhareOuestFinished | undefined)?.end;
                                    this.phareOuestWinners = end?.kind === "winners" ? end.winners : [];
                                }
                            } catch (error) {
                                logger.error("[thread] résultat non relevé pour les succès", error);
                            }
                            return sent;
                        };
                    },
                });
            };
        },
    });

    constructor(room: Room) {
        this.room = room;
        this.players = room.players;
        this.stepRunner = new EmissionStepRunner(room, this.players, io);
        this.stepRunner.onFinalRanking = (ranking) => this.recordGameAchievements(ranking);
    }

    private recordResult(event: string, payload: unknown): void {
        const credited = correctPlayers(event, payload)
            .map((actor) => (this.teamOfActor(actor) ? this.lastAnswerer.get(actor) : actor))
            .filter((name): name is string => Boolean(name));
        const key = resultKey(event, payload);
        if (key) this.correctByKey.set(`${this.currentStep}|${key}`, credited);
        else this.correctLoose.push(...credited);
    }

    /** Bonnes réponses par pseudo depuis le lancement de l'émission (lu aussi par duelRoom). */
    public correctAnswersSnapshot(): Record<string, number> {
        const out: Record<string, number> = {};
        for (const name of [...this.correctByKey.values()].flat().concat(this.correctLoose)) out[name] = (out[name] ?? 0) + 1;
        return out;
    }

    /** Fin d'émission de salon : parties, victoires et bonnes réponses des comptes (cf. gameAchievementEntries). */
    private recordGameAchievements(finalRanking: { rank: number; name: string; score: number; eliminatedAt?: string }[]): void {
        // Duels (classé : compté par duelRoom ; entre amis : rien) et Masque-mot (compteurs propres) à part.
        const steps = this.room.emission?.steps;
        const masqueMot = Array.isArray(steps) && steps.some((s: any) => s?.mode === "MASQUEMOT");
        if (this.achievementsRecorded || this.room.duel || this.room.friendDuel || masqueMot) return;
        this.achievementsRecorded = true;
        // Décision de l'utilisateur : le présentateur ne compte pas, l'arbitre si (il peut gagner).
        const presenter = this.stepRunner.presentatorName();
        const entries = gameAchievementEntries({
            players: Object.values(this.players).filter((p) => p.name !== presenter).map((p) => ({
                name: p.name,
                userId: p.userId,
                stillHere: p.connected !== false,
                eliminated: this.room.isEliminated(p.name) || this.knockedOut.has(p.name),
                teamOf: this.room.teamOf(p.name)?.id,
            })),
            ranking: finalRanking,
            correctByPlayer: this.correctAnswersSnapshot(),
            winners: this.phareOuestWinners ?? undefined,
            modeWin: modeWinCounter(steps),
            teams: this.room.isTeamRoom() && this.room.getTeams().length > 0,
        });
        if (entries.length) void achievementManager.incrementMany(entries).catch((error) => logger.error("[thread] succès de fin de partie non comptés", error));
    }

    public get started(): boolean {
        return this.stepRunner.started;
    }

    private set started(value: boolean) {
        this.stepRunner.started = value;
    }

    public get currentStep(): number {
        return this.stepRunner.currentStep;
    }

    public getMode(): string | null {
        return this.stepRunner.getMode();
    }

    /**
     * Un salon se joue à plusieurs : en production, refus de lancer seul
     * (présentateur compris). En local on garde la partie solo pour tester.
     */
    public aloneError(): string | null {
        if (process.env.NODE_ENV !== "production" || Object.keys(this.players).length >= 2) return null;
        return "Il faut au moins 2 joueurs dans le salon : invite des amis avec le lien du salon.";
    }

    /**
     * Seul le créateur du salon peut lancer la partie. `bySystem` : lancement
     * décidé par le serveur (lobby d'un duel au hasard, qui n'a pas de chef).
     */
    public async start(username: string, bySystem = false): Promise<void> {
        if (this.started) return;
        if (!bySystem && this.players[username]?.role !== "creator") {
            logger.debug(`[thread] ${username} a tenté de lancer sans être créateur`);
            return;
        }
        const alone = this.aloneError();
        if (alone) {
            io.to(String(this.room.id)).emit("emission:error", { message: alone });
            return;
        }

        // Émission terminée : relancer depuis le salon, c'est rejouer depuis le
        // début (questions régénérées pour une émission automatique).
        if (this.stepRunner.isOver()) {
            this.stepRunner.restart();
            this.autoQuizzes = null;
            logger.debug(`[thread ${this.room.id}] émission relancée depuis le début`);
        }

        const step = this.stepRunner.currentStepData();
        if (!step) {
            logger.debug("[thread] aucune étape à jouer");
            return;
        }

        // Émission avec étape(s) à thème par joueur : le MJ doit avoir assigné
        // un thème à chaque joueur encore en lice, pour CHAQUE étape dynamique
        // du déroulé (pas seulement celle sur le point d'être lancée), avant
        // de pouvoir lancer quoi que ce soit.
        if (!this.stepRunner.allDynamicStepsFilled()) {
            io.to(String(this.room.id)).emit("emission:error", {
                message: "Assignez un thème à chaque joueur pour chaque étape dynamique avant de lancer.",
            });
            return;
        }

        // "reset des points" côté StepForm : on repart de zéro pour cette
        // étape plutôt que de continuer à cumuler sur les étapes précédentes.
        if (step.resetPoint) {
            for (const name of this.stepRunner.playingPlayerNames()) {
                if (this.players[name]) this.players[name].score = 0;
            }
            this.stepRunner.broadcastRoomInfo();
        }

        // Refus vérifiable avant le lancement : envoyé au lobby (emission:error),
        // sinon le client a déjà basculé sur l'écran de jeu et ne l'affiche pas.
        // `started` posé AVANT l'attente : un double clic sur « Commencer »
        // passerait sinon le garde du début et lancerait deux moteurs.
        this.started = true;
        const preflightError = await this.preflightError(step);
        if (preflightError) {
            this.started = false;
            io.to(String(this.room.id)).emit("emission:error", { message: preflightError });
            return;
        }

        // Nouveau lancement (1ʳᵉ étape, relance comprise) : bonnes réponses et fin d'émission repartent de zéro.
        if (this.stepRunner.currentStep === 0) {
            this.correctByKey.clear();
            this.correctLoose = [];
            this.lastAnswerer.clear();
            this.phareOuestWinners = null;
            this.knockedOut.clear();
            this.achievementsRecorded = false;
        }

        // Salon en équipes : les équipes du lobby sont formées au début de l'émission.
        if (this.room.isTeamRoom() && this.stepRunner.currentStep === 0) {
            this.room.formTeams(this.room.lobbyTeamsFor(this.stepRunner.playingPlayerNames()));
            this.stepRunner.broadcastRoomInfo();
        }

        io.to(String(this.room.id)).emit("Starting game");

        switch (step.mode) {
            case "LIST":
                await this.startList(step);
                break;
            case "GRID":
                await this.startGrid(step);
                break;
            case "PICKANDBAN":
                await this.startPickBan(step);
                break;
            case "TIMER":
                await this.startTimer(step);
                break;
            case "TEAM_FORMATION":
                this.stepRunner.startTeamFormation(step);
                break;
            case "DUEL":
                await this.startDuel(step);
                break;
            case "POINTS":
                await this.startPoints(step);
                break;
            case "JOKER":
                if (this.jokerDraw) await this.startJokerGame(this.jokerDraw);
                this.jokerDraw = null;
                break;
            case "BR":
                await this.startBR(step);
                break;
            case "MASQUEMOT":
                this.startMasqueMot(step);
                break;
            case "PHAREOUEST":
                await this.startPhareOuest(step);
                break;
            case "CINQETAGES":
                await this.startCinqEtages(step);
                break;
            case "CONQUETE":
                await this.startConquete(step);
                break;
            default:
                logger.debug(`[thread] mode non implémenté : ${step.mode}`);
                break;
        }
    }

    /** Fin de toute l'émission, avec le classement de sa dernière étape (résultat d'un duel). */
    public onEmissionFinished(callback: ((stepRanking: { name: string; score: number }[]) => void) | null): void {
        this.stepRunner.onEmissionFinished = callback;
    }

    /**
     * Duel au hasard : le joueur absent depuis trop longtemps perd sur
     * tapis vert. Éliminé, il passe derrière le présent au classement final
     * quel que soit son score.
     */
    public forfeit(loserName: string): void {
        if (!this.started) return;
        const winner = Object.keys(this.players).find((name) => name !== loserName);
        if (!winner) return;
        this.disposeGames();
        this.room.eliminatePlayer(loserName, this.currentStep);
        this.stepRunner.finishStep([{ name: winner, score: 1 }, { name: loserName, score: 0 }], { keepOrder: true });
    }

    /** Relayé au moteur actif, quel qu'il soit, via `onFinished` : nettoie le moteur puis délègue l'avancement de l'émission. */
    private finishStep(ranking: { name: string; score: number }[], opts?: FinishStepOpts): void {
        this.disposeGames();
        this.stepRunner.finishStep(ranking, opts);
    }

    /**
     * Réservé au présentateur : valide le score de l'épreuve qui vient de se
     * terminer, avec d'éventuels ajustements bonus/malus par joueur, puis
     * passe à la suite. Renvoie false si le présentateur n'a pas les droits
     * ou qu'aucune épreuve n'attend de validation.
     */
    public confirmBonusMalus(requester: string, adjustments: Record<string, number>): boolean {
        return this.stepRunner.confirmBonusMalus(requester, adjustments);
    }

    /** Réservé au présentateur : choisit les qualifiés parmi les ex æquo à la coupe. */
    public resolveTie(requester: string, qualified: unknown): boolean {
        return this.stepRunner.resolveTie(requester, qualified);
    }

    private disposeGames(): void {
        this.grid?.dispose();
        this.grid = null;
        this.pickBan?.dispose();
        this.pickBan = null;
        this.list?.dispose();
        this.list = null;
        this.ninePoints?.dispose();
        this.ninePoints = null;
        this.joker?.dispose();
        this.joker = null;
        this.timer?.dispose();
        this.timer = null;
        this.duel?.dispose();
        this.duel = null;
        this.points?.dispose();
        this.points = null;
        this.br?.dispose();
        this.br = null;
        this.masqueMot?.dispose();
        this.masqueMot = null;
        this.phareOuest?.dispose();
        this.phareOuest = null;
        this.cinqEtages?.dispose();
        this.cinqEtages = null;
        this.conquete?.dispose();
        this.conquete = null;
    }

    private async startList(step: any): Promise<void> {
        const quizz: any = await this.stepQuizz(step, (id) => quizzManager.getListFamilyQuizz(id));
        if (!quizz) {
            io.to(String(this.room.id)).emit("list:error", {
                message: "Quizz introuvable.",
            });
            this.started = false;
            return;
        }

        // Quizz "Joker en folie" (partie autonome) : moteur dédié (composition
        // et nombre de joueurs déjà vérifiés par preflightError).
        if (quizz.mode === "JOKER") {
            await this.startJokerGame({ questions: (quizz.questions ?? []).map(Number), choiceCount: Number(quizz.choiceCount) });
            return;
        }

        // Quizz "9 points gagnants" (blueprint QPUC) : moteur buzzer dédié,
        // classement transmis dans l'ordre de qualification (keepOrder) pour
        // l'ordre de passage du "4 à la suite" qui suit.
        if (quizz.mode === "NINE_POINTS") {
            this.ninePoints = new NinePointsGame(
                String(this.room.id),
                this.gameIo,
                {
                    questions: (quizz.questions ?? []).map(Number),
                    qualifyCount: Number(step.outputCount) || 1,
                    hosted: this.room.withPresentator,
                    presentatorName: this.stepRunner.presentatorName(),
                },
                (ids: number[]) => questionManager.getQuestionsByIds(ids)
            );
            this.ninePoints.setSocketIdResolver((name) => this.socketTarget(name));
            this.ninePoints.onFinished((ranking) => this.finishStep(ranking, { keepOrder: true }));
            await this.ninePoints.start(this.stepRunner.playingPlayerNames());
            return;
        }

        // Un quizz "Coup par Coup" n'a pas de champ forcedType (cf. Collection/quizz.ts,
        // CoupParCoupQuizzModel) : ses questions sont garanties 100% INTRUS par
        // assertOnlyCoupParCoupCompatible. Le défaut "ALL" ci-dessous exclut
        // pourtant INTRUS (cf. FORCED_TYPE_ALLOWED_MODES), ce qui filtrait la
        // totalité des questions du quizz et bloquait l'étape indéfiniment sans
        // erreur visible. "QCM" est le seul bucket qui autorise INTRUS.
        const forcedType = quizz.mode === "COUP_PAR_COUP" ? "QCM" : (quizz.forcedType ?? "ALL");

        const config: ListConfig = {
            questions: (quizz.questions ?? []).map(Number),
            answerDurationMs: quizz.answerDurationMs ?? 20000,
            scoring: quizz.scoring ?? DEFAULT_LIST_SCORING,
            forcedType,
            hosted: this.room.withPresentator,
            presentatorName: this.stepRunner.presentatorName(),
            hasReferee: this.room.withRef,
            refereeName: this.stepRunner.refereeName(),
        };
        const loadQuestions = (ids: number[]) => questionManager.getQuestionsByIds(ids);

        this.list = new ListGame(String(this.room.id), this.gameIo, config, loadQuestions);
        this.list.setSocketIdResolver((name) => this.socketTarget(name));
        this.list.onFinished((ranking) => this.finishStep(ranking));
        await this.list.start(this.playingActors());
    }

    private toGridThemeInput(theme: any) {
        return {
            theme_id: Number(theme.theme_id),
            title: String(theme.title),
            questions: (theme.questions ?? []).map(Number),
        };
    }

    private async startGrid(step: any): Promise<void> {
        const loadQuestions = (ids: number[]) => questionManager.getQuestionsByIds(ids);
        let playerNames: string[];

        // Étape "dynamique" : pas de quizz en base, les réglages viennent de
        // l'étape elle-même et les thèmes des joueurs encore en lice
        // (assignés dans le salon pour CETTE étape via Room.assignPlayerTheme).
        // Les cases neutres piochent dans les thèmes des joueurs déjà éliminés.
        if (this.stepRunner.isDynamicThemeStep(step)) {
            const baseConfig = {
                width: step.gridWidth ?? 5,
                height: step.gridHeight ?? 4,
                cellsPerTheme: step.gridCellsPerTheme ?? 3,
                memorizeDurationMs: step.gridMemorizeDurationMs ?? 8000,
                answerDurationMs: step.gridAnswerDurationMs ?? 20000,
                scoring: {
                    correctPoints: step.gridCorrectPoints ?? DEFAULT_GRID_SCORING.correctPoints,
                    wrongPoints: step.gridWrongPoints ?? DEFAULT_GRID_SCORING.wrongPoints,
                },
                forcedType: step.gridForcedType ?? "ALL",
                hosted: this.room.withPresentator,
                presentatorName: this.stepRunner.presentatorName(),
                hasReferee: this.room.withRef,
                refereeName: this.stepRunner.refereeName(),
            };
            playerNames = this.stepRunner.playingPlayerNames();
            const activeThemes = this.room
                .getActivePlayerThemes(this.currentStep)
                .filter(({ username }) => playerNames.includes(username))
                .map(({ username, theme }) => ({ username, theme: this.toGridThemeInput(theme) }));
            const eliminatedThemes = this.room
                .getEliminatedPlayerThemes(this.currentStep)
                .map((theme) => this.toGridThemeInput(theme));

            const emissionConfig: EmissionGridConfig = { ...baseConfig, activeThemes, eliminatedThemes };
            this.grid = new EmissionGridGame(String(this.room.id), this.gameIo, emissionConfig, loadQuestions);
        } else {
            const quizz: any = await this.stepQuizz(step, (id) => quizzManager.getGridQuizz(id));
            if (!quizz) {
                io.to(String(this.room.id)).emit("grid:error", {
                    message: "Quizz Grid introuvable.",
                });
                this.started = false;
                return;
            }

            playerNames = this.playingActors();
            const config: GridConfig = {
                width: quizz.width ?? 4,
                height: quizz.height ?? 4,
                cellsPerTheme: quizz.cellsPerTheme ?? 3,
                memorizeDurationMs: quizz.memorizeDurationMs ?? 8000,
                answerDurationMs: quizz.answerDurationMs ?? 20000,
                themes: (quizz.themes ?? []).map((t: any) => this.toGridThemeInput(t)),
                neutralQuestions: (quizz.neutralQuestions ?? []).map(Number),
                scoring: quizz.scoring ?? DEFAULT_GRID_SCORING,
                forcedType: quizz.forcedType ?? "ALL",
                hosted: this.room.withPresentator,
                presentatorName: this.stepRunner.presentatorName(),
                hasReferee: this.room.withRef,
                refereeName: this.stepRunner.refereeName(),
            };
            this.grid = new GridGame(String(this.room.id), this.gameIo, config, loadQuestions);
        }

        this.grid.setSocketIdResolver((name) => this.socketTarget(name));
        this.grid.onFinished((ranking) => this.finishStep(ranking));
        await this.grid.start(playerNames);
    }

    private async startPickBan(step: any): Promise<void> {
        const quizz: any = await this.stepQuizz(step, (id) => quizzManager.getPickAndBanQuizz(id));
        if (!quizz) {
            io.to(String(this.room.id)).emit("pickban:error", {
                message: "Quizz Pick & Ban introuvable.",
            });
            this.started = false;
            return;
        }

        const config: PickBanConfig = {
            columns: quizz.columns ?? 6,
            // Choix limités à 30 s et 1 min 30 de découverte des images : une équipe absente ne bloque plus la draft.
            draftTurnDurationMs: PICKBAN_CHOICE_MS,
            previewDurationMs: PICKBAN_PREVIEW_MS,
            answerDurationMs: quizz.answerDurationMs ?? 20000,
            themes: (quizz.themes ?? []).map((t: any) => ({
                theme_id: Number(t.theme_id),
                title: String(t.title),
                img: t.img || undefined,
                questions: (t.questions ?? []).map(Number),
            })),
            // Des équipes existent dès qu'une étape TEAM_FORMATION a tourné :
            // n'importe quel membre du duo joue pour son équipe (draft comme
            // réponses), et les points vont à l'équipe plutôt qu'à lui.
            teams: this.room.getTeams().length > 0
                ? this.room.getTeams().map((t) => ({ id: t.id, members: t.members }))
                : undefined,
            // Seul le présentateur (créateur du salon en mode présentateur)
            // voit les vrais titres des thèmes : les joueurs draftent à l'aveugle.
            hosted: this.room.withPresentator,
            presentatorName: this.stepRunner.presentatorName(),
            scoring: quizz.scoring ?? DEFAULT_PICKBAN_SCORING,
            forcedType: quizz.forcedType ?? "ALL",
            allowBan: quizz.allowBan ?? true,
            hasReferee: this.room.withRef,
            refereeName: this.stepRunner.refereeName(),
        };

        this.pickBan = new PickBanGame(
            String(this.room.id),
            this.gameIo,
            config,
            (ids) => questionManager.getQuestionsByIds(ids)
        );
        this.pickBan.setSocketIdResolver((name) => this.socketTarget(name));
        this.pickBan.onFinished((ranking) => this.finishStep(ranking));

        await this.pickBan.start(this.stepRunner.playingPlayerNames());
    }

    private async startTimer(step: any): Promise<void> {
        const sharedConfig = {
            hosted: this.room.withPresentator,
            presentatorName: this.stepRunner.presentatorName(),
            // Des équipes existent dès qu'une étape TEAM_FORMATION a tourné :
            // chacun garde son thème perso, mais joue en 2 manches par duo au
            // lieu d'un tour individuel, et les points vont à l'équipe.
            teams: this.room.getTeams().length > 0
                ? this.room.getTeams().map((t) => ({ id: t.id, members: t.members }))
                : undefined,
        };
        const loadQuestions = (ids: number[]) => questionManager.getQuestionsByIds(ids);
        let playerNames: string[];

        // Étape "dynamique" : pas de quizz en base (donc pas de présentateur
        // obligatoire non plus), chaque joueur encore en lice joue avec le
        // thème personnel assigné dans le salon pour CETTE étape.
        if (this.stepRunner.isDynamicThemeStep(step)) {
            playerNames = this.stepRunner.playingPlayerNames();
            const activeThemes = this.room
                .getActivePlayerThemes(this.currentStep)
                .filter(({ username }) => playerNames.includes(username))
                .map(({ username, theme }) => ({ username, theme: this.toGridThemeInput(theme) }));

            const emissionConfig: EmissionTimerConfig = {
                ...sharedConfig,
                turnDurationMs: step.timerTurnDurationMs ?? 100000,
                activeThemes,
                scoring: {
                    correctPoints: step.timerCorrectPoints ?? DEFAULT_TIMER_SCORING.correctPoints,
                    wrongPoints: step.timerWrongPoints ?? DEFAULT_TIMER_SCORING.wrongPoints,
                    streakBonus: {
                        everyN: step.timerStreakEveryN ?? DEFAULT_TIMER_SCORING.streakBonus.everyN,
                        bonusPoints: step.timerStreakBonusPoints ?? DEFAULT_TIMER_SCORING.streakBonus.bonusPoints,
                    },
                },
                forcedType: step.timerForcedType ?? "ALL",
            };
            this.timer = new EmissionTimerGame(String(this.room.id), this.gameIo, emissionConfig, loadQuestions);
        } else {
            const quizz: any = await this.stepQuizz(step, (id) => quizzManager.getTimerOrFourInARowQuizz(id));
            if (!quizz) {
                io.to(String(this.room.id)).emit("timer:error", {
                    message: "Quizz Timer introuvable.",
                });
                this.started = false;
                return;
            }
            // Ce quizz exige un présentateur pour juger les réponses : sans
            // salon hébergeant l'option, personne ne serait là pour le faire.
            if (quizz.hostModeEnabled && !this.room.withPresentator) {
                io.to(String(this.room.id)).emit("timer:error", {
                    message: "Ce quizz Timer nécessite un présentateur : jouez-le depuis une émission ayant l'option « avec un présentateur ».",
                });
                this.started = false;
                return;
            }

            // Quizz "4 à la suite" (blueprint QPUC) : choix de thème puis
            // passage à tour de rôle dans l'ordre de qualification de
            // l'étape précédente, jamais l'ordre d'arrivée dans le salon.
            if (quizz.mode === "FOUR_IN_A_ROW") {
                playerNames = this.stepRunner.activePlayersInLastRankingOrder();
                const fourInARowConfig: FourInARowConfig = {
                    ...sharedConfig,
                    turnDurationMs: quizz.turnDurationMs ?? 90000,
                    themes: (quizz.themes ?? []).map((t: any) => ({
                        ...this.toGridThemeInput(t),
                        mystery: Number(t.theme_id) === Number(quizz.mysteryThemeId),
                    })),
                    qualificationOrder: playerNames,
                    scoring: { correctPoints: 0, wrongPoints: 0, streakBonus: { everyN: 1, bonusPoints: 0 } },
                    forcedType: quizz.forcedType ?? "ALL",
                };
                this.timer = new FourInARowTimerGame(String(this.room.id), this.gameIo, fourInARowConfig, loadQuestions);
            } else {
                playerNames = this.stepRunner.playingPlayerNames();
                const config: TimerConfig = {
                    ...sharedConfig,
                    turnDurationMs: quizz.turnDurationMs ?? 100000,
                    themes: (quizz.themes ?? []).map((t: any) => this.toGridThemeInput(t)),
                    scoring: quizz.scoring ?? DEFAULT_TIMER_SCORING,
                    forcedType: quizz.forcedType ?? "ALL",
                };
                this.timer = new TimerGame(String(this.room.id), this.gameIo, config, loadQuestions);
            }
        }

        this.timer.setSocketIdResolver((name) => this.socketTarget(name));
        this.timer.onFinished((ranking) => this.finishStep(ranking));
        await this.timer.start(playerNames);
    }

    /**
     * Duel 1v1 façon Face à Face : le duo en tête à l'issue des étapes par
     * équipe s'affronte, chaque membre pour lui-même (les points ne vont plus
     * à l'équipe mais aux 2 individus). Le vivier de questions vient d'un
     * quizz LIST comme n'importe quelle autre étape.
     */
    private async startDuel(step: any): Promise<void> {
        const quizz: any = await this.stepQuizz(step, (id) => quizzManager.getListFamilyQuizz(id));
        if (!quizz) {
            io.to(String(this.room.id)).emit("duel:error", {
                message: "Quizz introuvable.",
            });
            this.started = false;
            return;
        }

        const participants = this.faceAFaceParticipants(quizz) ?? this.stepRunner.resolveDuelParticipants();
        if (!participants) {
            io.to(String(this.room.id)).emit("duel:error", {
                message: "Impossible de déterminer les 2 participants du duel.",
            });
            this.started = false;
            return;
        }

        const loadQuestions = (ids: number[]) => questionManager.getQuestionsByIds(ids);

        // Round "Face à Face" (blueprint QPUC) : 4 indices révélés un à un
        // au lieu d'une question classique à essai unique — cf.
        // FaceAFaceDuelGame. Détecté au mode réel du quizz chargé, jamais au
        // mode de l'étape (toujours "DUEL").
        if (quizz.mode === "FACE_A_FACE_LIST") {
            const faceAFaceConfig: FaceAFaceDuelConfig = {
                questions: (quizz.questions ?? []).map(Number),
                timePerPlayerMs: 0,
                hosted: this.room.withPresentator,
                presentatorName: this.stepRunner.presentatorName(),
            };
            this.duel = new FaceAFaceDuelGame(String(this.room.id), this.gameIo, faceAFaceConfig, loadQuestions);
        } else {
            const config: DuelConfig = {
                questions: (quizz.questions ?? []).map(Number),
                timePerPlayerMs: step.duelTimePerPlayerMs ?? 60000,
            };
            this.duel = new DuelGame(String(this.room.id), this.gameIo, config, loadQuestions);
        }
        this.duel.setSocketIdResolver((name) => this.players[name]?.socketId);
        this.duel.onFinished((ranking) => this.finishStep(ranking));
        await this.duel.start(participants);
    }

    /**
     * Construit le tirage aléatoire par tag partagé par Points et BR : les
     * tags sont stockés en texte libre sur l'étape (comme partout ailleurs,
     * cf. Tags.tsx) et résolus une seule fois ici en ids canoniques
     * (tagManager.lookupTagIds, jamais resolveTags — on filtre des questions
     * existantes, on ne crée pas de nouveaux tags). `wantedTagNames` (mode
     * "Choisir" côté client) et `blockedTagNames` (mode "Bloquer") sont
     * mutuellement exclusifs : le client n'envoie jamais les deux à la fois.
     */
    private async buildQuestionDrawer(
        wantedTagNames: string[],
        blockedTagNames: string[],
        forcedType: ForcedQuestionType,
        allowedModesOverride?: string[]
    ): Promise<QuestionDrawer> {
        const [wantedTagIds, blockedTagIds] = await Promise.all([
            tagManager.lookupTagIds(wantedTagNames ?? []),
            tagManager.lookupTagIds(blockedTagNames ?? []),
        ]);
        const allowedModes = allowedModesOverride ?? FORCED_TYPE_ALLOWED_MODES[forcedType];
        const roomId = String(this.room.id);
        return async (excludedIds: number[]) => {
            const drawn = await getterPlay.getRandomDocWithTags({
                wantedTags: (wantedTagNames?.length ?? 0) > 0 ? wantedTagIds : undefined,
                excludedTags: blockedTagIds,
                allowedModes,
                excludedQuestionIds: excludedIds,
            });
            // INTRUS n'est jamais servie sous sa forme native (7 entrées) hors
            // de son quizz Coup par Coup dédié : ici (Points/BR), toujours
            // déjà convertie en QCM — cf. FORCED_TYPE_ALLOWED_MODES.QCM.
            if (drawn?.mode === "INTRUS") {
                return resolveIntrusAsQcm(drawn, `${roomId}:${drawn.question_id}:intrusAsQcm`);
            }
            return drawn;
        };
    }

    private async startPoints(step: any): Promise<void> {
        const forcedType: ForcedQuestionType = step.pointsForcedType ?? "ALL";
        const drawQuestion = await this.buildQuestionDrawer(step.pointsWantedTags, step.pointsBlockedTags, forcedType);

        const config: PointsConfig = {
            roundCount: Number(step.pointsRoundCount) > 0 ? Number(step.pointsRoundCount) : 10,
            answerDurationMs: 20000,
            scoring: {
                correctPoints: step.pointsCorrectPoints ?? DEFAULT_POINTS_SCORING.correctPoints,
                wrongPoints: step.pointsWrongPoints ?? DEFAULT_POINTS_SCORING.wrongPoints,
            },
            dccPoints: forcedType === "DCC" ? DEFAULT_DCC_POINTS : undefined,
            difficultyScoring: Boolean(step.pointsDifficultyScoring),
            forcedType,
            hosted: this.room.withPresentator,
            presentatorName: this.stepRunner.presentatorName(),
            hasReferee: this.room.withRef,
            refereeName: this.stepRunner.refereeName(),
        };

        this.points = new PointsGame(String(this.room.id), this.gameIo, config, drawQuestion);
        this.points.setSocketIdResolver((name) => this.socketTarget(name));
        this.points.onFinished((ranking) => this.finishStep(ranking));
        await this.points.start(this.playingActors());
    }

    private startMasqueMot(step: any): void {
        const rounds = this.masqueMotDraw;
        this.masqueMotDraw = null;
        if (!rounds) return;
        const names = this.stepRunner.playingPlayerNames();
        // Le chef du salon est émetteur à la première manche.
        const creator = names.find((n) => this.players[n]?.role === "creator") ?? names[0];
        const other = names.find((n) => n !== creator) ?? "";
        this.masqueMot = new MasqueMotGame(String(this.room.id), this.gameIo, masqueMotSettingsOf(step), rounds);
        this.masqueMot.setSocketIdResolver((name) => this.socketTarget(name));
        this.masqueMot.onFinished((ranking) => this.finishStep(ranking));
        this.masqueMot.start([creator, other], [this.players[creator]?.userId, this.players[other]?.userId]);
    }

    /** Phare Ouest : tirage façon BR, restreint aux QCM, réponses libres et Intrus (servi en QCM). */
    private async startPhareOuest(step: any): Promise<void> {
        const drawQuestion = await this.buildQuestionDrawer(step.phareOuestWantedTags, step.phareOuestBlockedTags, "ALL", ["QCM", "FREE", "INTRUS"]);
        const settings = sanitizePhareOuestSettings({
            lives: step.phareOuestLives, target: step.phareOuestTarget, lastStandMin: step.phareOuestLastStand, answerMs: step.phareOuestAnswerMs,
        });
        this.phareOuest = new PhareOuestGame(String(this.room.id), this.gameIo, settings, drawQuestion);
        this.phareOuest.setSocketIdResolver((name) => this.socketTarget(name));
        this.phareOuest.onFinished((ranking) => this.finishStep(ranking));
        await this.phareOuest.start(this.stepRunner.playingPlayerNames());
    }

    /** Cinq Étages : thèmes du quizz choisi, ou plateau tiré pendant preflightError. */
    private async startCinqEtages(step: any): Promise<void> {
        let themes = this.cinqEtagesDraw;
        this.cinqEtagesDraw = null;
        if (!themes) {
            const quizz: any = await this.stepQuizz(step, (id) => quizzManager.getCinqEtagesQuizz(id));
            themes = (quizz?.themes ?? []).map((t: any) => ({ title: String(t.title), questions: (t.questions ?? []).map(Number) }));
        }
        if (!themes?.length) {
            io.to(String(this.room.id)).emit("cinqetages:error", { message: "Quizz Cinq Étages introuvable." });
            this.started = false;
            return;
        }
        this.cinqEtages = new CinqEtagesGame(String(this.room.id), this.gameIo, {
            themes,
            settings: cinqEtagesSettingsOf(step),
            hasReferee: this.room.withRef,
        }, {
            getQuestions: (ids) => questionManager.getQuestionsByIds(ids),
            isConnected: (name) => this.isActorConnected(name),
        });
        this.cinqEtages.setSocketIdResolver((name) => this.socketTarget(name));
        this.cinqEtages.onFinished((ranking) => this.finishStep(ranking));
        await this.cinqEtages.start(this.playingActors());
    }

    /** Conquête : grille du quizz choisi (sa taille prime), ou grille tirée pendant preflightError. */
    private async startConquete(step: any): Promise<void> {
        const settings = conqueteSettingsOf(step);
        let cells = this.conqueteDraw;
        this.conqueteDraw = null;
        let size = settings.size;
        if (!cells) {
            const quizz: any = await this.stepQuizz(step, (id) => quizzManager.getConqueteQuizz(id));
            cells = (quizz?.cells ?? []).map((c: any) => ({ question: Number(c.question), hint: String(c.hint ?? "") }));
            if (quizz?.size) size = Number(quizz.size);
            // Un quizz incohérent en base (taille et cases) ne doit pas atteindre le moteur.
            if (conqueteQuizzError(size, cells)) cells = [];
        }
        if (!cells?.length) {
            io.to(String(this.room.id)).emit("conquete:error", { message: "Quizz Conquête introuvable." });
            this.started = false;
            return;
        }
        this.conquete = new ConqueteGame(String(this.room.id), this.gameIo, {
            size,
            cells,
            settings,
            hasReferee: this.room.withRef,
        }, {
            getQuestions: (ids) => questionManager.getQuestionsByIds(ids),
            isConnected: (name) => this.isActorConnected(name),
        });
        this.conquete.setSocketIdResolver((name) => this.socketTarget(name));
        this.conquete.onFinished((ranking) => this.finishStep(ranking));
        await this.conquete.start(this.playingActors());
    }

    private async startBR(step: any): Promise<void> {
        const forcedType: ForcedQuestionType = step.brForcedType ?? "ALL";
        const drawQuestion = await this.buildQuestionDrawer(step.brWantedTags, step.brBlockedTags, forcedType);

        const config: BrConfig = {
            numberOfLife: Number(step.brNumberOfLife) > 0 ? Number(step.brNumberOfLife) : 3,
            answerDurationMs: 20000,
            forcedType,
            hosted: this.room.withPresentator,
            presentatorName: this.stepRunner.presentatorName(),
            hasReferee: this.room.withRef,
            refereeName: this.stepRunner.refereeName(),
            isRefereeConnected: () => this.isActorConnected(this.stepRunner.refereeName() ?? ""),
        };

        this.br = new BrGame(String(this.room.id), this.gameIo, config, drawQuestion);
        this.br.setSocketIdResolver((name) => this.socketTarget(name));
        this.br.onFinished((ranking) => this.finishStep(ranking));
        await this.br.start(this.stepRunner.playingPlayerNames());
    }

    /**
     * Erreur bloquante détectable avant "Starting game" : quizz Joker devenu
     * invalide (question supprimée) ou moins de 2 joueurs.
     */
    private async startJokerGame(config: { questions: number[]; choiceCount: number }): Promise<void> {
        this.joker = new JokerGame(String(this.room.id), this.gameIo, config, (ids: number[]) => questionManager.getQuestionsByIds(ids));
        this.joker.setSocketIdResolver((name) => this.socketTarget(name));
        this.joker.onFinished((ranking) => this.finishStep(ranking));
        await this.joker.start(this.playingActors());
    }

    /** Partie Joker sans quizz : tirage des questions approuvées (cf. remplissage automatique, profil JOKER). */
    private async drawJokerQuestions(step: any): Promise<string | null> {
        const { questions } = await autoFillQuestions({
            profile: "JOKER",
            // Valeur du client, hors du schéma zod de /question/auto-fill : même plafond (200), sinon
            // un jokerCount géant faisait allouer un tableau de cette taille au serveur.
            count: Math.min(Math.max(Math.trunc(Number(step.jokerCount)) || JOKER_MIN_QUESTIONS, JOKER_MIN_QUESTIONS), 200),
            wantedTags: step.jokerWantedTags ?? [],
            excludedTags: step.jokerBlockedTags ?? [],
            level: "all",
            excludedIds: [],
            currentCount: 0,
            currentChoice: 0,
            currentFree: 0,
        }, null);
        const idsOf = (column: string) => questions.filter((q: any) => q.column === column).map((q: any) => Number(q.question_id));
        const draw = trimJokerDraw(idsOf("choice"), idsOf("free"));
        if (draw.questions.length < JOKER_MIN_QUESTIONS) {
            return `Pas assez de questions publiques pour ces tags (${draw.questions.length} utilisables, il en faut au moins ${JOKER_MIN_QUESTIONS}).`;
        }
        this.jokerDraw = draw;
        return null;
    }

    /** Quizz de l'étape : celui généré pour une émission automatique, sinon celui de la bibliothèque. */
    private async stepQuizz(step: any, load: (id: number) => Promise<any>): Promise<any> {
        const auto = this.autoQuizzes?.[this.stepRunner.currentStep];
        if (auto) return auto;
        const quizz = await load(Number(step.quizz));
        // L'émission vient du client : on ne joue qu'un quizz du créateur du salon ou réellement public.
        return quizz && await canRoomUse(quizz, this.room.creatorUserId, isQuizzEffectivelyPublic) ? quizz : null;
    }

    /**
     * Au lancement de l'émission, un « 4 à la suite » plus loin dans le déroulé (2ᵉ étape du modèle QPUC)
     * aux thèmes trop courts est refusé dès le lobby, plutôt qu'au milieu de la partie.
     */
    private async laterFourInARowError(): Promise<string | null> {
        if (this.stepRunner.currentStep !== 0 || this.autoQuizzes) return null;
        const steps: any[] = Array.isArray(this.room.emission?.steps) ? this.room.emission.steps : [];
        for (const s of steps.slice(1)) {
            if (!s.fourInARowStep || !s.quizz) continue;
            const quizz: any = await quizzManager.getTimerOrFourInARowQuizz(Number(s.quizz));
            if (quizz?.mode !== "FOUR_IN_A_ROW") continue;
            const invalid = fourInARowQuizzError(quizz.themes ?? [], quizz.mysteryThemeId);
            const name = s.title || s.name;
            if (invalid) return `${name ? `Épreuve « ${name} » : ` : ""}${invalid}`;
        }
        return null;
    }

    /** Équipes comprises : preflightError tourne avant formTeams, donc `playingActors()` rendrait encore les pseudos. */
    private actorCountBeforeStart(): number {
        return this.room.isTeamRoom()
            ? this.room.lobbyTeamsFor(this.stepRunner.playingPlayerNames()).length
            : this.playingActors().length;
    }

    private async preflightError(step: any): Promise<string | null> {
        const laterFourInARow = await this.laterFourInARowError();
        if (laterFourInARow) return laterFourInARow;
        if (this.room.isTeamRoom()) {
            const steps: any[] = Array.isArray(this.room.emission?.steps) ? this.room.emission.steps : [];
            const blocked = steps.map((s) => teamStepError(s)).find(Boolean);
            if (blocked) return blocked;
            if (this.room.lobbyTeamsFor(this.stepRunner.playingPlayerNames()).length < 2) {
                return "Il faut au moins 2 équipes avec des joueurs.";
            }
        }
        const auto = this.room.emission?.auto;
        if (auto && !this.autoQuizzes) {
            // Les entrées/sorties viennent du formulaire : on les recale sur les joueurs réellement présents.
            this.room.emission.steps = recalcStepCounts(this.room.emission.steps, this.stepRunner.playingPlayerNames().length);
            let result;
            try {
                result = await generateAutoEmission(this.room.emission.steps, auto, autoEmissionDeps(auto));
            } catch (error) {
                logger.error(`[thread ${this.room.id}] génération de l'émission automatique impossible`, error);
                return "Génération de l'émission impossible, réessayez.";
            }
            if (!result.ok) return result.error;
            this.autoQuizzes = result.quizzes;
        }
        if (step.mode === "CINQETAGES" && !step.quizz) {
            const [wanted, blocked] = await Promise.all([
                tagManager.lookupTagIds(step.cinqEtagesWantedTags ?? []),
                tagManager.lookupTagIds(step.cinqEtagesBlockedTags ?? []),
            ]);
            const draw = await drawCinqEtagesBoard({ themes: cinqEtagesSettingsOf(step).themes }, {
                candidates: () => mongoCandidates((step.cinqEtagesWantedTags?.length ?? 0) > 0 ? wanted : undefined, blocked),
            });
            if (!draw.ok) return draw.error;
            this.cinqEtagesDraw = draw.themes;
            return null;
        }
        // La palette n'a que 10 couleurs : au-delà, le client retombait sur celle du premier joueur.
        if (step.mode === "CONQUETE" && this.actorCountBeforeStart() > CONQUETE_PALETTE.length) {
            return `Conquête se joue à ${CONQUETE_PALETTE.length} joueurs au plus.`;
        }
        if (step.mode === "CONQUETE" && !step.quizz) {
            const [wanted, blocked] = await Promise.all([
                tagManager.lookupTagIds(step.conqueteWantedTags ?? []),
                tagManager.lookupTagIds(step.conqueteBlockedTags ?? []),
            ]);
            const draw = await drawConqueteBoard({ size: conqueteSettingsOf(step).size }, {
                candidates: () => mongoCandidates((step.conqueteWantedTags?.length ?? 0) > 0 ? wanted : undefined, blocked, 1),
            });
            if (!draw.ok) return draw.error;
            this.conqueteDraw = draw.cells;
            return null;
        }
        if (step.mode === "PHAREOUEST" && this.stepRunner.playingPlayerNames().length < 2) {
            return "Phare Ouest se joue à 2 joueurs ou plus.";
        }
        if (step.mode === "MASQUEMOT") {
            if (this.stepRunner.playingPlayerNames().length !== 2) return "Le Masque-mot se joue à deux exactement.";
            const { rounds } = masqueMotSettingsOf(step);
            this.masqueMotDraw = await drawMasqueMotRounds(rounds);
            return this.masqueMotDraw ? null : `Pas assez de questions courtes pour ${rounds} manches.`;
        }
        if (step.mode === "JOKER") {
            if (this.stepRunner.playingPlayerNames().length < 2) return "Il faut au moins 2 joueurs pour Joker en folie.";
            return this.drawJokerQuestions(step);
        }
        // Étape qui joue un quizz de la bibliothèque : sans ce contrôle, le refus
        // ne partait qu'après "Starting game", sur `<mode>:error`, et le plateau
        // encore sans état restait bloqué sur son écran d'attente (émission
        // enregistrée avec une étape Grid sans quizz, quizz supprimé ou devenu privé).
        const needed = STEP_QUIZZ[step.mode];
        if (!needed || this.stepRunner.isDynamicThemeStep(step)) return null;
        const quizz: any = await this.stepQuizz(step, needed.load);
        if (!quizz) {
            const name = step.title || step.name;
            return `${name ? `Épreuve « ${name} » : ` : ""}${needed.label} introuvable. Choisis-en un dans l'émission (ou vérifie qu'il est toujours accessible).`;
        }
        if (quizz.mode === "FOUR_IN_A_ROW") {
            // Ancien quizz enregistré avant la règle des 12 questions : refusé dès le lobby.
            const invalid = fourInARowQuizzError(quizz.themes ?? [], quizz.mysteryThemeId);
            const name = step.title || step.name;
            return invalid ? `${name ? `Épreuve « ${name} » : ` : ""}${invalid}` : null;
        }
        if (step.mode !== "LIST" || quizz.mode !== "JOKER") return null;
        const playabilityError = await quizzManager.jokerQuizzPlayabilityError(quizz);
        if (playabilityError) return playabilityError;
        if (this.stepRunner.playingPlayerNames().length < 2) return "Il faut au moins 2 joueurs pour Joker en folie.";
        return null;
    }

    /** Renvoie l'état courant à un joueur qui (re)rejoint la partie. */
    // --- Équipes de salon : l'équipe joue comme un joueur -----------------------
    // Seulement dans un salon en équipes : les duos d'une étape TEAM_FORMATION
    // gardent leur fonctionnement (Timer et Pick & Ban seulement).

    /** Id de l'équipe du joueur dans un salon en équipes, sinon son pseudo. */
    public actorOf(username: string): string {
        if (!this.room.isTeamRoom()) return username;
        return this.room.teamOf(username)?.id ?? username;
    }

    /** Équipes ayant au moins un joueur en lice, sinon les joueurs. */
    public playingActors(): string[] {
        const names = this.stepRunner.playingPlayerNames();
        if (!this.room.isTeamRoom() || this.room.getTeams().length === 0) return names;
        return this.room.getTeams().filter((t) => t.members.some((m) => names.includes(m))).map((t) => t.id);
    }

    private teamOfActor(actor: string) {
        return this.room.isTeamRoom() ? this.room.getTeams().find((t) => t.id === actor) : undefined;
    }

    public socketsOf(actor: string): string[] {
        const names = this.teamOfActor(actor)?.members ?? [actor];
        return names.map((n) => this.players[n]?.socketId).filter((id): id is string => Boolean(id));
    }

    /** Cible des envois d'un moteur : les sockets d'une équipe, ou celui du joueur. */
    private socketTarget(actor: string): string | string[] | undefined {
        return this.teamOfActor(actor) ? this.socketsOf(actor) : this.players[actor]?.socketId;
    }

    public isActorConnected(actor: string): boolean {
        const names = this.teamOfActor(actor)?.members ?? [actor];
        return names.some((n) => this.players[n] && this.players[n].connected !== false);
    }

    /** Sockets des coéquipiers (réponse commune), pendant une partie seulement. */
    public teammateSockets(username: string): string[] {
        const team = this.started && this.room.isTeamRoom() ? this.room.teamOf(username) : undefined;
        if (!team) return [];
        return team.members
            .filter((m) => m !== username)
            .map((m) => this.players[m]?.socketId)
            .filter((id): id is string => Boolean(id));
    }

    public sendStateTo(username: string): void {
        const actor = this.actorOf(username);
        this.grid?.sendStateTo(actor);
        this.pickBan?.sendStateTo(username);
        this.list?.sendStateTo(actor);
        this.ninePoints?.sendStateTo(username);
        this.joker?.sendStateTo(actor);
        this.timer?.sendStateTo(username);
        this.duel?.sendStateTo(username);
        this.points?.sendStateTo(actor);
        this.br?.sendStateTo(username);
        this.masqueMot?.sendStateTo(username);
        this.phareOuest?.sendStateTo(username);
        this.cinqEtages?.sendStateTo(actor);
        this.conquete?.sendStateTo(actor);

        this.stepRunner.resendPendingBonusMalus();
        this.stepRunner.resendPendingTieBreak(this.players[username]?.socketId);
    }

    /** Renvoie l'état public courant à un spectateur `/show` (jamais de joueur inscrit). */
    public sendPublicStateTo(socketId: string): void {
        this.list?.sendPublicStateTo(socketId);
        this.ninePoints?.sendPublicStateTo(socketId);
        this.joker?.sendPublicStateTo(socketId);
        this.grid?.sendPublicStateTo(socketId);
        this.pickBan?.sendPublicStateTo(socketId);
        this.timer?.sendPublicStateTo(socketId);
        this.points?.sendPublicStateTo(socketId);
        this.br?.sendPublicStateTo(socketId);
        this.phareOuest?.sendPublicStateTo(socketId);
        this.cinqEtages?.sendPublicStateTo(socketId);
        this.conquete?.sendPublicStateTo(socketId);
    }

    // --- Mode Grid ---------------------------------------------------------
    public pick(username: string, index: number): void {
        this.grid?.pick(this.actorOf(username), index);
        this.cinqEtages?.pick(this.actorOf(username), index);
        this.conquete?.pick(this.actorOf(username), index);
    }

    public answer(username: string, given: unknown): void {
        // Salon en équipes : un membre répond pour son équipe. Timer (manche par
        // joueur) et Pick & Ban (config `teams`) gèrent leurs équipes eux-mêmes.
        const actor = this.actorOf(username);
        if (actor !== username) this.lastAnswerer.set(actor, username);
        this.grid?.answer(actor, given);
        this.pickBan?.answer(username, given);
        this.list?.answer(actor, given);
        this.ninePoints?.answer(username, given);
        this.joker?.answer(actor, given);
        this.timer?.answer(username, given);
        this.duel?.answer(username, given);
        this.points?.answer(actor, given);
        this.br?.answer(username, given);
        this.masqueMot?.answer(username, given);
        this.phareOuest?.answer(username, given);
        this.cinqEtages?.answer(actor, given);
        this.conquete?.answer(actor, given);
    }

    /**
     * Réservé à l'arbitre (créateur du salon avec l'option "avec un
     * arbitre") : inverse le verdict d'un joueur sur une réponse libre
     * (juste ↔ faux), pendant la pause qui suit chaque résolution. Un seul
     * moteur est actif à la fois, les autres sont `null` — pas besoin de
     * distinguer explicitement lequel.
     */
    public refereeOverride(requester: string, target: string, correct: boolean): void {
        if (this.players[requester]?.role !== "creator" || !this.room.withRef) return;
        this.list?.overrideAnswer(target, correct);
        this.grid?.overrideAnswer(target, correct);
        this.pickBan?.overrideAnswer(target, correct);
        this.points?.overrideAnswer(target, correct);
        this.br?.overrideAnswer(target, correct);
        this.cinqEtages?.overrideAnswer(target, correct);
        this.conquete?.overrideAnswer(target, correct);
    }

    /** Battle Royale : l'arbitre valide le panneau de correction. */
    public refereeValidate(requester: string): void {
        if (this.players[requester]?.role !== "creator" || !this.room.withRef) return;
        this.br?.validateReview();
    }

    // --- Mode Points ---------------------------------------------------------
    public pointsHostAdvance(username: string): void {
        this.points?.hostAdvance(username);
    }

    // --- Masque-mot -------------------------------------------------------------
    public masqueMotReveal(username: string, visible: unknown): void {
        this.masqueMot?.reveal(username, visible);
    }

    public masqueMotSync(username: string): void {
        this.masqueMot?.sendStateTo(username);
    }

    public masqueMotNext(username: string): void {
        this.masqueMot?.next(username);
    }

    /** Un partenaire parti met la partie en pause (arrêt au bout de 30 s, cf. MasqueMotGame). */
    public masqueMotPresence(username: string, present: boolean): void {
        this.masqueMot?.setPresence(username, present);
    }

    // --- Mode Battle Royale ----------------------------------------------------
    public brHostAdvance(username: string): void {
        this.br?.hostAdvance(username);
    }

    // --- Mode Timer (quizz "avec présentateur") -----------------------------
    public timerHostJudge(username: string, verdict: TimerHostVerdict): void {
        this.timer?.hostJudge(username, verdict);
    }

    // --- Mode Duel (quizz "Face à Face" hébergé uniquement) -------------------
    public duelHostJudge(username: string, verdict: DuelHostVerdict): void {
        this.duel?.hostJudge(username, verdict);
    }

    // --- Mode Duel (quizz "Face à Face" uniquement) ----------------------------
    public duelChoose(username: string, start: boolean): void {
        if (this.duel instanceof FaceAFaceDuelGame) this.duel.choose(username, start);
    }

    public duelBuzz(username: string): void {
        if (this.duel instanceof FaceAFaceDuelGame) this.duel.buzz(username);
    }

    /**
     * Face à Face sans équipes : les 2 finalistes dans l'ordre du classement de
     * l'étape précédente — le mieux classé voit le 1er thème. `null` : ordre par défaut.
     */
    private faceAFaceParticipants(quizz: any): [string, string] | null {
        if (quizz.mode !== "FACE_A_FACE_LIST" || this.room.getTeams().length > 0) return null;
        const ordered = this.stepRunner.activePlayersInLastRankingOrder();
        return ordered.length === 2 ? [ordered[0], ordered[1]] : null;
    }

    // --- Mode Timer (mode équipe) --------------------------------------------
    public timerClaimTurn(username: string): void {
        this.timer?.claimTurn(username);
    }

    // --- Mode Timer (quizz "4 à la suite" uniquement) -------------------------
    public timerPickTheme(username: string, themeId: number): void {
        this.timer?.pickTheme(username, themeId);
    }

    // --- Quizz "9 points gagnants" --------------------------------------------
    public ninePointsBuzz(username: string): void {
        this.ninePoints?.buzz(username);
    }

    public ninePointsHostJudge(username: string, verdict: NinePointsHostVerdict, target: string): void {
        this.ninePoints?.hostJudge(username, verdict, target);
    }

    // --- Mode "Joker en folie" ---------------------------------------------------
    public jokerUse(username: string, joker: JokerKind, target?: string): void {
        this.joker?.useJoker(this.actorOf(username), joker, target);
    }

    public jokerBuzz(username: string): void {
        this.joker?.buzz(this.actorOf(username));
    }

    // --- Mode List (quizz "avec présentateur") --------------------------------
    public listHostAdvance(username: string): void {
        this.list?.hostAdvance(username);
    }

    /** Réservé au présentateur : choisit ce que l'écran `/show` affiche en ce moment. */
    public setShowView(requester: string, view: ShowView): boolean {
        return this.stepRunner.setShowView(requester, view);
    }

    // --- Mode Pick & Ban -----------------------------------------------------
    public pbDraftPick(username: string, theme_id: number): void {
        this.pickBan?.draftPick(username, theme_id);
    }

    public pbDraftGive(username: string, theme_id: number): void {
        this.pickBan?.draftGive(username, theme_id);
    }

    public pbDraftBan(username: string, theme_id: number): void {
        this.pickBan?.draftBan(username, theme_id);
    }

    public pbChoose(username: string, theme_id: number): void {
        this.pickBan?.choose(username, theme_id);
    }

    // --- Émission (multi-épreuves) ------------------------------------------
    public assignPlayerTheme(requester: string, target: string, stepIndex: number, theme: any): boolean {
        return this.stepRunner.assignPlayerTheme(requester, target, stepIndex, theme);
    }

    public eliminatePlayer(requester: string, target: string): boolean {
        return this.stepRunner.eliminatePlayer(requester, target);
    }

    public resetScores(requester: string): boolean {
        return this.stepRunner.resetScores(requester);
    }

    public send(message: string, all: boolean = true, _players: number[] | null = null): void {
        if (all) {
            io.to(String(this.room.id)).emit("message", message);
        }
    }

    public dispose(): void {
        this.disposeGames();
    }
}
