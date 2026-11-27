import type { Server } from "socket.io";
import TimerGame, {
    type TimerConfig,
    type TimerPlayer,
    type TimerThemeInput,
    type QuestionLoader,
} from "./TimerGame";
import type { TimerState } from "../../../shared-types/timer";

/** Thème du quizz "4 à la suite" : comme un thème Timer classique, avec le marqueur mystère. */
export interface FourInARowTheme extends TimerThemeInput {
    /** Titre masqué dans l'écran de choix tant qu'il n'a pas été pris — révélé comme les autres au tour de jeu. */
    mystery?: boolean;
}

export interface FourInARowConfig extends Omit<TimerConfig, "themes"> {
    /** Exactement 4 thèmes, dont 1 marqué `mystery` — cf. FourInARowTimerGame. */
    themes: FourInARowTheme[];
    /**
     * Ordre de qualification de l'étape précédente (ex. "Les 9 points
     * gagnants") : à la fois l'ordre de choix des thèmes et l'ordre de
     * passage au tour, dans le même sens que le vrai "4 à la suite" de
     * Questions pour un Champion.
     */
    qualificationOrder: string[];
}

/**
 * Variante Timer du round "4 à la suite" (Questions pour un Champion, cf.
 * blueprint QPUC dans shared-types/emission.ts) : réservée à un quizz
 * `FOUR_IN_A_ROW` (4 thèmes exactement, 1 marqué mystère), jamais un quizz
 * Timer classique — cf. Thread.startTimer, qui choisit ce moteur au vu du
 * `mode` du quizz chargé.
 *
 * Déroulé, dans l'ordre de qualification de l'étape précédente :
 *  1. Phase "themeChoice" : chaque joueur, à son tour, choisit un des thèmes
 *     encore disponibles (titre masqué pour le mystère) — 3 joueurs sur 4
 *     thèmes, donc 1 thème ne sera jamais choisi.
 *  2. Dans le même ordre, chacun joue son thème comme un tour Timer normal
 *     (même file de questions, même remise en fin de file sur une erreur),
 *     mais le score du tour n'est pas un cumul : c'est le plus long streak de
 *     bonnes réponses d'affilée atteint pendant le tour (0 à 4), et le tour
 *     s'arrête dès que ce streak atteint 4 sans attendre la fin du chrono.
 */
export default class FourInARowTimerGame extends TimerGame {
    /** Cible du round : 4 bonnes réponses d'affilée mettent fin au tour immédiatement. */
    private static readonly TARGET_STREAK = 4;

    private pickOrder: string[] = [];
    private pickIndex = 0;
    private remainingThemes: FourInARowTheme[] = [];
    private pickedAssignments: { name: string; theme: TimerThemeInput }[] = [];
    private pendingResolve: ((result: { name: string; theme: TimerThemeInput }[] | null) => void) | null = null;
    /** Meilleur streak déjà atteint pendant le tour en cours, par joueur — sert à ne créditer qu'un nouveau palier franchi. */
    private readonly bestStreakThisTurn = new Map<string, number>();

    constructor(
        roomId: string,
        io: Server,
        private readonly fourInARowConfig: FourInARowConfig,
        loadQuestions: QuestionLoader
    ) {
        super(roomId, io, fourInARowConfig, loadQuestions);
    }

    /**
     * Ne résout rien tout de suite : ouvre la phase de choix interactive et
     * ne répond qu'une fois le dernier joueur choisi (cf. `pickTheme`).
     */
    protected override resolvePlayerThemes(
        playerNames: string[]
    ): Promise<{ name: string; theme: TimerThemeInput }[] | null> {
        const themes = this.fourInARowConfig.themes;
        const order = this.fourInARowConfig.qualificationOrder;

        if (themes.length !== 4) {
            this.emitError('Ce quizz "4 à la suite" doit avoir exactement 4 thèmes.');
            return Promise.resolve(null);
        }
        const sameNames =
            order.length === playerNames.length && playerNames.every((name) => order.includes(name));
        if (!sameNames) {
            this.emitError("L'ordre de qualification ne correspond pas aux joueurs en lice.");
            return Promise.resolve(null);
        }

        this.pickOrder = order;
        this.pickIndex = 0;
        this.remainingThemes = [...themes];
        this.pickedAssignments = [];

        return new Promise((resolve) => {
            this.pendingResolve = resolve;
            this.phase = "themeChoice";
            this.broadcastState();
        });
    }

    /** Même ordre pour jouer que pour choisir : celui de qualification, jamais mélangé. */
    protected override buildTurnOrder(_playerNames: string[]): string[] {
        return [...this.fourInARowConfig.qualificationOrder];
    }

    /** Choix d'un thème par le joueur dont c'est le tour, en phase "themeChoice". */
    public override pickTheme(username: string, themeId: number): void {
        if (this.phase !== "themeChoice") return;
        if (this.pickOrder[this.pickIndex] !== username) return;

        const index = this.remainingThemes.findIndex((t) => t.theme_id === themeId);
        if (index === -1) return;

        const [theme] = this.remainingThemes.splice(index, 1);
        this.pickedAssignments.push({ name: username, theme });
        this.pickIndex += 1;
        this.broadcastState();

        if (this.pickIndex >= this.pickOrder.length) {
            const resolve = this.pendingResolve;
            this.pendingResolve = null;
            resolve?.(this.pickedAssignments);
        }
    }

    protected override buildState(): TimerState {
        const base = super.buildState();
        if (this.phase === "themeChoice" && this.pickIndex < this.pickOrder.length) {
            base.themeChoice = {
                picker: this.pickOrder[this.pickIndex],
                options: this.remainingThemes.map((t) => ({
                    theme_id: t.theme_id,
                    title: t.mystery ? null : t.title,
                })),
            };
        }
        return base;
    }

    /**
     * Score = plus long streak atteint pendant le tour, jamais un cumul :
     * `Thread.startTimer` fige `scoring` à 0 partout pour ce quizz, donc
     * `resolveAnswer` (classe de base) n'ajoute déjà rien lui-même — ce hook
     * est la seule source de points, +1 à chaque nouveau palier de streak
     * franchi. Le tour s'arrête dès que le streak cible est atteint.
     */
    protected override onAnswerScored(player: TimerPlayer, correct: boolean, streak: number): boolean {
        if (!correct) return false;

        const best = this.bestStreakThisTurn.get(player.name) ?? 0;
        if (streak > best) {
            this.bestStreakThisTurn.set(player.name, streak);
            player.score += 1;
        }
        return streak >= FourInARowTimerGame.TARGET_STREAK;
    }
}
