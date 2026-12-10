import type { Server } from "socket.io";
import Room from "../Room";
import User from "../../Interface/User";
import { SHOW_EVENTS, type ShowView } from "../../../shared-types/show";
import logger from "../../utils/logger";
import { computeStepCut } from "../../function/stepCut";
import { EMISSION_TIEBREAK_EVENTS, type TieBreakState } from "../../../shared-types/emission";

/**
 * Orchestration d'une émission (score, bonus/malus, élimination, équipes,
 * quelle étape est en cours) — indépendante de quel moteur de jeu (`*Game.ts`)
 * fait tourner l'étape en cours. Extrait de `Thread` (cf. CODE_QUALITY.md,
 * point 2 : « un EmissionStepRunner séparé du dispatch par mode »).
 *
 * Le seul point de jonction avec le dispatcher (`Thread`) : `finishStep` ne
 * nettoie plus le moteur actif elle-même (`disposeGames()`), c'est la
 * responsabilité de l'appelant — cf. `Thread.finishStep`.
 */
/**
 * `keepOrder` : le moteur fournit déjà le classement dans l'ordre voulu (ex.
 * ordre de qualification de NinePointsGame) — ni `lastRankingOrder` ni
 * l'élimination ne le retrient par score.
 */
export interface FinishStepOpts {
    keepOrder?: boolean;
}

export default class EmissionStepRunner {
    public started = false;
    public currentStep = 0;
    /** Appelé après `emission:finished`, avec le classement de la dernière étape (cf. Thread.onEmissionFinished). */
    public onEmissionFinished: ((stepRanking: { name: string; score: number }[]) => void) | null = null;
    /** Appelé après `emission:finished`, avec le classement final (succès, cf. Thread). */
    public onFinalRanking: ((finalRanking: { rank: number; name: string; score: number; eliminatedAt?: string }[]) => void) | null = null;

    /**
     * Score brut de l'épreuve qui vient de se terminer, en attente de
     * validation (avec ajustements bonus/malus éventuels) par le
     * présentateur — cf. `finishStep`/`confirmBonusMalus`. Toujours `null`
     * sans présentateur (application immédiate, jamais de mise en attente).
     */
    private pendingStepRanking: { name: string; score: number }[] | null = null;
    private pendingStepOpts: FinishStepOpts = {};

    /**
     * Ex æquo à la coupe, en attente du choix du présentateur (scores déjà
     * crédités) : `cut` garde ce qui reste à jouer pour finir l'étape.
     */
    private pendingTieBreak: {
        state: TieBreakState;
        ranking: { name: string; score: number }[];
        finishedStep: any;
        eliminated: string[];
    } | null = null;

    /**
     * Classement (noms, meilleur score en tête) de la dernière étape
     * terminée, ajustements bonus/malus inclus — sert d'ordre de
     * qualification à une étape suivante qui en a besoin (ex. FourInARowTimerGame,
     * cf. Thread.startTimer). Vide avant la 1ère étape.
     */
    private lastRankingOrder: string[] = [];

    /** Ce que l'écran `/show` doit afficher (mode LIST hébergé uniquement, cf. setShowView). */
    private showView: ShowView = "live";

    constructor(
        private readonly room: Room,
        private readonly players: { [name: string]: User },
        private readonly io: Server
    ) {}

    public currentStepData(): any | null {
        const steps = this.room?.emission?.steps;
        if (!Array.isArray(steps)) return null;
        return steps[this.currentStep] ?? null;
    }

    public getMode(): string | null {
        return this.currentStepData()?.mode ?? null;
    }

    /** Toutes les étapes ont été jouées (classement final déjà envoyé). */
    public isOver(): boolean {
        const steps = this.room?.emission?.steps;
        return Array.isArray(steps) && steps.length > 0 && this.currentStep >= steps.length;
    }

    /**
     * Revanche : l'émission repart de la 1ʳᵉ étape, scores à zéro, sans
     * éliminés ni équipes. Sans ça, de retour au salon après le classement
     * final, « Lancer la partie » ne faisait plus rien (plus d'étape à jouer).
     */
    public restart(): void {
        this.currentStep = 0;
        this.pendingStepRanking = null;
        this.pendingStepOpts = {};
        this.pendingTieBreak = null;
        this.lastRankingOrder = [];
        this.room.resetSession();
        for (const player of Object.values(this.players)) player.score = 0;
        this.broadcastRoomInfo();
    }

    public playingPlayerNames(): string[] {
        // Le présentateur ne joue pas : le créateur du salon endosse le rôle
        // plutôt que de jouer. L'arbitre, lui, continue à jouer normalement
        // (sinon aucune différence avec le présentateur) — il peut même
        // corriger son propre verdict, cf. overrideAnswer de chaque moteur.
        // Un joueur éliminé (outputCount d'une étape passée, ou présentateur) ne joue plus.
        return Object.values(this.players)
            .filter((p) => p.role === "player" || (p.role === "creator" && !this.room.withPresentator))
            .filter((p) => !this.room.isEliminated(p.name))
            .map((p) => p.name);
    }

    /** Nom du créateur, quand il est présentateur (n'existe pas sinon). */
    public presentatorName(): string | undefined {
        if (!this.room.withPresentator) return undefined;
        return Object.values(this.players).find((p) => p.role === "creator")?.name;
    }

    /** Nom du créateur, quand il est arbitre (n'existe pas sinon). */
    public refereeName(): string | undefined {
        if (!this.room.withRef) return undefined;
        return Object.values(this.players).find((p) => p.role === "creator")?.name;
    }

    /** Étape "dynamique" : pas de quizz en base, thème par joueur assigné dans le salon pour cette étape précise. */
    public isDynamicThemeStep(step: any): boolean {
        return Boolean(step?.dynamicThemeStep) && (step?.mode === "GRID" || step?.mode === "TIMER");
    }

    /**
     * Vérifie que TOUTES les étapes dynamiques de l'émission (pas seulement
     * celle sur le point d'être lancée) ont un thème assigné pour chaque
     * joueur actuellement actif : sans ça, rien n'empêchait de lancer une
     * émission qui exige des thèmes plus loin dans le déroulé sans les avoir
     * préparés à l'avance.
     */
    public allDynamicStepsFilled(): boolean {
        const steps = this.room?.emission?.steps;
        if (!Array.isArray(steps)) return true;
        const activeNames = this.playingPlayerNames();
        return steps.every((s: any, index: number) => {
            if (!this.isDynamicThemeStep(s)) return true;
            return activeNames.every((name) => Boolean(this.room.getPlayerTheme(index, name)));
        });
    }

    /**
     * Joueurs encore en lice, dans l'ordre du classement de la dernière étape
     * terminée (meilleur en tête) — vide avant la 1ère étape, ou si l'étape
     * n'a jamais produit de classement (ex. TEAM_FORMATION).
     */
    public activePlayersInLastRankingOrder(): string[] {
        const active = new Set(this.playingPlayerNames());
        return this.lastRankingOrder.filter((name) => active.has(name));
    }

    /**
     * Appelée via `onFinished` par le moteur de jeu actif, quel qu'il soit,
     * une fois l'épreuve terminée avec le score gagné par chacun.
     *
     * Sans présentateur : comportement inchangé, application immédiate et
     * passage à l'étape suivante. Avec un présentateur : les scores restent
     * en attente le temps qu'il valide (ou ajuste) un écran bonus/malus —
     * cf. `confirmBonusMalus`.
     */
    public finishStep(ranking: { name: string; score: number }[], opts: FinishStepOpts = {}): void {
        if (this.room.withPresentator) {
            this.pendingStepRanking = ranking;
            this.pendingStepOpts = opts;
            this.io.to(String(this.room.id)).emit("emission:bonusMalus", { ranking });
            logger.debug(`[thread] étape ${this.currentStep} terminée, en attente du bonus/malus du présentateur`);
            return;
        }

        this.finalizeStep(ranking, {}, opts);
    }

    /**
     * Réservé au présentateur : valide le score de l'épreuve qui vient de se
     * terminer, avec d'éventuels ajustements bonus/malus par joueur, puis
     * passe à la suite. Renvoie false si le présentateur n'a pas les droits
     * ou qu'aucune épreuve n'attend de validation.
     */
    public confirmBonusMalus(requester: string, adjustments: Record<string, number>): boolean {
        if (this.players[requester]?.role !== "creator") return false;
        if (!this.pendingStepRanking) return false;

        const ranking = this.pendingStepRanking;
        this.pendingStepRanking = null;
        this.finalizeStep(ranking, adjustments, this.pendingStepOpts);
        this.pendingStepOpts = {};
        return true;
    }

    /**
     * Cumule le score (+ ajustements) sur le score persistant, puis avance.
     * En mode équipe, une épreuve (Timer/Pick&Ban) peut renvoyer un
     * classement dont `name` est un id d'équipe plutôt qu'un joueur — on
     * crédite alors l'équipe plutôt qu'un joueur inexistant.
     */
    private finalizeStep(
        ranking: { name: string; score: number }[],
        adjustments: Record<string, number>,
        opts: FinishStepOpts = {}
    ): void {
        const finishedStep = this.currentStepData();
        const teamIds = new Set(this.room.getTeams().map((t) => t.id));
        for (const entry of ranking) {
            const delta = entry.score + (adjustments[entry.name] ?? 0);
            if (teamIds.has(entry.name)) {
                this.room.addTeamScore(entry.name, delta);
            } else if (this.players[entry.name]) {
                this.players[entry.name].score += delta;
            }
        }

        const cut = computeStepCut(ranking, adjustments, finishedStep?.outputCount, Boolean(opts.keepOrder));
        this.lastRankingOrder = cut.ordered.map((entry) => entry.name);

        if (cut.tie && this.room.withPresentator) {
            this.pendingTieBreak = {
                state: { ranking: cut.ordered, cut: cut.cut, tied: cut.tie.tied, slots: cut.tie.slots },
                ranking,
                finishedStep,
                eliminated: cut.eliminated,
            };
            this.io.to(String(this.room.id)).emit(EMISSION_TIEBREAK_EVENTS.tieBreak, this.pendingTieBreak.state);
            logger.debug(`[thread] ex æquo à la coupe, en attente du choix du présentateur`);
            return;
        }

        this.completeStep(cut.eliminated, ranking, finishedStep);
    }

    /**
     * Réservé au présentateur, pendant la pause de départage : `qualified` =
     * exactement `slots` noms du groupe d'ex æquo. Les autres du groupe sortent.
     */
    public resolveTie(requester: string, qualified: unknown): boolean {
        if (this.players[requester]?.role !== "creator" || !this.room.withPresentator) return false;
        const pending = this.pendingTieBreak;
        if (!pending || !Array.isArray(qualified)) return false;
        const { tied, slots } = pending.state;
        const chosen = new Set(qualified);
        if (chosen.size !== slots || qualified.length !== slots || ![...chosen].every((n) => tied.includes(n as string))) return false;

        this.pendingTieBreak = null;
        // `pending.eliminated` a tranché le groupe dans l'ordre du tri : on rend leur place aux choisis.
        const eliminated = [
            ...pending.eliminated.filter((n) => !chosen.has(n)),
            ...tied.filter((n) => !chosen.has(n) && !pending.eliminated.includes(n)),
        ];
        // Le bandeau de fin d'étape et l'ordre de qualification montrent les choisis devant les autres du groupe.
        const chosenFirst = <T>(list: T[], nameOf: (item: T) => string): T[] => {
            const out = [...list];
            const idx = out.map((item, i) => (tied.includes(nameOf(item)) ? i : -1)).filter((i) => i >= 0);
            const group = idx.map((i) => out[i]).sort((a, b) => Number(chosen.has(nameOf(b))) - Number(chosen.has(nameOf(a))));
            idx.forEach((i, k) => (out[i] = group[k]));
            return out;
        };
        this.lastRankingOrder = chosenFirst(this.lastRankingOrder, (n) => n);
        this.completeStep(eliminated, chosenFirst(pending.ranking, (e) => e.name), pending.finishedStep);
        return true;
    }

    /** Fin d'étape une fois les éliminés connus : sortie des éliminés, équipes, avancement, événement de fin. */
    private completeStep(eliminated: string[], ranking: { name: string; score: number }[], finishedStep: any): void {
        const teams = this.room.getTeams();
        for (const name of eliminated) {
            const team = teams.find((t) => t.id === name);
            if (team) team.members.forEach((m) => this.room.eliminatePlayer(m, this.currentStep));
            else this.room.eliminatePlayer(name, this.currentStep);
        }
        if (eliminated.length > 0) logger.debug(`[thread] élimination auto : ${eliminated.length} sorti(s) après l'étape`);

        if (finishedStep?.dissolveTeamsAfter) {
            this.room.clearTeams();
            for (const name of this.playingPlayerNames()) {
                if (this.players[name]) this.players[name].score = 0;
            }
            logger.debug(`[thread] équipes dissoutes et points remis à zéro après l'étape ${this.currentStep}`);
        }

        this.currentStep += 1;
        this.started = false;
        this.broadcastRoomInfo();

        const nextStep = this.currentStepData();
        const roomId = String(this.room.id);
        if (nextStep) {
            this.io.to(roomId).emit("emission:stepFinished", {
                ranking,
                nextStepIndex: this.currentStep,
                nextStepMode: nextStep.mode,
                nextStepName: nextStep.name,
                eliminated,
            });
            logger.debug(`[thread] étape ${this.currentStep - 1} terminée, passage à l'étape ${this.currentStep} (${nextStep.mode})`);
        } else {
            // Pendant une phase en équipe, les points gagnés sont crédités à
            // l'équipe (cf. plus haut), jamais recopiés sur le score
            // individuel des membres — sauf dissolution, qui le remet à 0
            // plutôt que de le créditer. Si l'émission se termine directement
            // sur une étape en équipe (duo gagnant sans duel décisif, cas
            // volontairement accepté comme fin de partie), il faut donc
            // rajouter le score de l'équipe courante de chacun pour que le
            // classement final reflète ce qu'ils ont réellement gagné.
            const finalRanking = this.buildFinalRanking();
            this.io.to(roomId).emit("emission:finished", { ranking: finalRanking });
            try {
                this.onFinalRanking?.(finalRanking);
            } catch (error) {
                // Les succès ne doivent jamais empêcher la fin de partie (duel : résultat et Elo).
                logger.error("[thread] succès de fin de partie non comptés", error);
            }
            this.onEmissionFinished?.(ranking);
            logger.debug(`[thread] émission terminée`);
        }
    }

    /**
     * `step.outputCount` élimine automatiquement les entrées du classement qui
     * ne rentrent pas dans le quota, sans intervention du MJ. En mode équipe,
     * `ranking` est keyed par id d'équipe (comme le crédit de score juste
     * au-dessus) : une entrée = un duo, jamais un seul de ses 2 membres.
     */
    /**
     * Joueurs encore en lice d'abord (score décroissant), puis les éliminés du
     * plus tardif au plus précoce — à étape égale, dans l'ordre d'élimination,
     * qui suit le classement de l'étape. Un éliminé n'a pas de points affichés :
     * seule compte l'étape où il est sorti (`eliminatedAt`).
     */
    public buildFinalRanking(): { rank: number; name: string; score: number; eliminatedAt?: string }[] {
        // Salon en équipes : l'équipe joue comme un joueur, le podium range donc les équipes.
        if (this.room.isTeamRoom() && this.room.getTeams().length > 0) {
            return [...this.room.getTeams()]
                .sort((a, b) => b.score - a.score)
                .map((t, i) => ({ rank: i + 1, name: t.id, score: t.score }));
        }
        const steps = this.room?.emission?.steps ?? [];
        const players = Object.values(this.players)
            .filter((p) => p.role === "player" || (p.role === "creator" && !this.room.withPresentator));
        const alive = players
            .filter((p) => !this.room.isEliminated(p.name))
            .map((p) => ({ name: p.name, score: p.score + (this.room.teamOf(p.name)?.score ?? 0) }))
            .sort((a, b) => b.score - a.score);
        const names = new Set(players.map((p) => p.name));
        // sort stable sur l'ordre d'élimination : à étape égale, le mieux classé de l'étape reste devant.
        const out = this.room.getEliminations()
            .filter(([name]) => names.has(name))
            .sort((a, b) => b[1] - a[1])
            .map(([name, step]) => ({ name, score: 0, eliminatedAt: steps[step]?.name || (step >= 0 ? `Étape ${step + 1}` : "") }));
        return [...alive, ...out].map((p, i) => ({ rank: i + 1, ...p }));
    }

    /**
     * Étape sans moteur de jeu : forme des équipes par classement (score
     * cumulé décroissant, appariées par extrémités opposées — 1er+dernier,
     * 2e+avant-dernier...) puis enchaîne aussitôt sur la suite. Les étapes
     * Timer/Pick&Ban qui suivent basculent alors automatiquement en jeu par
     * équipe dès qu'elles constatent que `room.getTeams()` n'est plus vide.
     */
    public startTeamFormation(step: any): void {
        const teamSize = step.teamSize ?? 2;
        const ranked = [...this.playingPlayerNames()]
            .sort((a, b) => (this.players[b]?.score ?? 0) - (this.players[a]?.score ?? 0));

        const pairs: { members: string[] }[] = [];
        if (teamSize === 2) {
            for (let i = 0; i < Math.floor(ranked.length / 2); i++) {
                pairs.push({ members: [ranked[i], ranked[ranked.length - 1 - i]] });
            }
        } else {
            // Pas le cas d'usage visé (toujours des duos) : repli simple par
            // tranches contiguës du classement plutôt que par extrémités.
            for (let i = 0; i + teamSize <= ranked.length; i += teamSize) {
                pairs.push({ members: ranked.slice(i, i + teamSize) });
            }
        }

        this.room.formTeams(pairs);
        logger.debug(`[thread] ${pairs.length} équipe(s) formée(s) par classement`);

        // Enchaîne directement, même avec un présentateur : il n'y a aucun
        // score à réviser sur une étape qui ne fait que composer les équipes,
        // inutile de lui montrer un écran bonus/malus vide.
        this.finalizeStep([], {});
    }

    /**
     * L'équipe en tête (score cumulé) fournit ses 2 membres ; sans équipe
     * (émission qui ne serait pas passée par TEAM_FORMATION), on retombe sur
     * les 2 premiers joueurs actifs — un duel a toujours besoin d'exactement
     * 2 participants.
     */
    public resolveDuelParticipants(): [string, string] | null {
        const teams = this.room.getTeams();
        if (teams.length > 0) {
            const top = [...teams].sort((a, b) => b.score - a.score)[0];
            if (top.members.length >= 2) return [top.members[0], top.members[1]];
        }
        const fallback = this.playingPlayerNames();
        if (fallback.length < 2) return null;
        return [fallback[0], fallback[1]];
    }

    /**
     * Une épreuve vient de se terminer et attend le bonus/malus du
     * présentateur : sans ça, quiconque recharge la page pendant cette
     * attente ne revoit plus jamais cet écran (émis une seule fois). Appelée
     * par `Thread.sendStateTo` en plus de l'état des moteurs de jeu.
     */
    public resendPendingBonusMalus(): void {
        if (this.pendingStepRanking) {
            this.io.to(String(this.room.id)).emit("emission:bonusMalus", { ranking: this.pendingStepRanking });
        }
    }

    /** Reconnexion pendant la pause de départage : l'écran du présentateur doit réapparaître. */
    public resendPendingTieBreak(socketId?: string): void {
        // Au seul reconnecté : un envoi au salon remettrait à zéro les cases cochées par le présentateur.
        if (this.pendingTieBreak && socketId) {
            this.io.to(socketId).emit(EMISSION_TIEBREAK_EVENTS.tieBreak, this.pendingTieBreak.state);
        }
    }

    /** Rafraîchit la vue du salon chez tout le monde (lobby : qui a un thème, qui est éliminé...). */
    public broadcastRoomInfo(): void {
        this.io.to(String(this.room.id)).emit("infoRoom", this.room.getInfo());
    }

    // --- Émission (multi-épreuves) ------------------------------------------
    // Seul le créateur du salon peut assigner un thème ou éliminer un joueur :
    // ce sont des décisions d'orchestration de l'émission, pas du jeu en cours.
    public assignPlayerTheme(requester: string, target: string, stepIndex: number, theme: any): boolean {
        if (this.players[requester]?.role !== "creator") return false;
        if (!this.players[target]) return false;
        this.room.assignPlayerTheme(stepIndex, target, theme);
        this.broadcastRoomInfo();
        return true;
    }

    public eliminatePlayer(requester: string, target: string): boolean {
        if (this.players[requester]?.role !== "creator") return false;
        if (!this.players[target]) return false;
        // Dans le salon entre deux étapes, currentStep pointe déjà sur la suivante : l'élimination clôt la précédente.
        this.room.eliminatePlayer(target, this.started ? this.currentStep : this.currentStep - 1);
        this.broadcastRoomInfo();
        return true;
    }

    /**
     * Réservé au présentateur : remet à zéro les scores cumulés à la demande,
     * même quand l'étape courante n'a pas `resetPoint` (cf. `Thread.start`) —
     * un filet de rattrapage manuel pour un cas non prévu au montage de l'émission.
     */
    public resetScores(requester: string): boolean {
        if (this.players[requester]?.role !== "creator" || !this.room.withPresentator) return false;
        for (const name of this.playingPlayerNames()) {
            if (this.players[name]) this.players[name].score = 0;
        }
        for (const team of this.room.getTeams()) {
            this.room.resetTeamScore(team.id);
        }
        this.broadcastRoomInfo();
        logger.debug(`[thread] scores remis à zéro manuellement par le présentateur ${requester}`);
        return true;
    }

    /** Réservé au présentateur : choisit ce que l'écran `/show` affiche en ce moment. */
    public setShowView(requester: string, view: ShowView): boolean {
        if (this.players[requester]?.role !== "creator" || !this.room.withPresentator) return false;
        this.showView = view;
        this.io.to(String(this.room.id)).emit(SHOW_EVENTS.state, { view });
        return true;
    }
}
