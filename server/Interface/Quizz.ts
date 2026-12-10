import mongoose from "../db";
import {Theme} from "./Theme";
import { BaseScoringConfig, ForcedQuestionType, PickBanScoringConfig, TimerScoringConfig } from "../../shared-types/scoring";

export enum QuizzMode {
    LIST = "LIST",
    GRID = "GRID",
    PICKANDBAN = "PICKANDBAN",
    CINQETAGES = "CINQETAGES",
    CONQUETE = "CONQUETE",
    TIMER = "TIMER",
    /**
     * Round "4 à la suite" (Questions pour un Champion) : 4 thèmes exactement,
     * dont 1 marqué mystère — cf. FourInARowTimerGame. Pas de nav de création
     * générale : ce mode n'est proposé que depuis l'éditeur de l'étape "Les
     * Thèmes" du blueprint QPUC (cf. shared-types/emission.ts).
     */
    FOUR_IN_A_ROW = "FOUR_IN_A_ROW",
    /**
     * Round "Coup par Coup" (12 Coups de Midi) : uniquement des questions
     * INTRUS à exactement 7 entrées, vérifié à la création/l'édition (cf.
     * quizzManager.assertOnlyCoupParCoupCompatible) et recascadé si une
     * édition de question en change le nombre d'entrées (cf.
     * quizzManager.cascadeIntrusEntryCountChange).
     */
    COUP_PAR_COUP = "COUP_PAR_COUP",
    /**
     * Round "Face à Face" (Questions pour un Champion) : rejoue le moteur
     * LIST/DUEL, mais réservé aux questions FACE_A_FACE — pas de nav de
     * création générale, cf. FOUR_IN_A_ROW ci-dessus pour le même principe.
     *
     * Valeur "FACE_A_FACE_LIST" (pas "FACE_A_FACE" tout court) : un
     * discriminator Mongoose enregistre son nom dans un registre global à la
     * connexion, pas scopé au modèle de base — un même nom "FACE_A_FACE" déjà
     * pris par le discriminator Question (shared-types/question.ts, Mode)
     * ferait planter celui-ci au démarrage (`OverwriteModelError`), même si
     * les 2 sont posés sur des modèles Mongoose différents (Question/Quizz).
     */
    FACE_A_FACE = "FACE_A_FACE_LIST",
    /**
     * Round "Les 9 points gagnants" (Questions pour un Champion) : moteur
     * buzzer dédié (NinePointsGame), au moins 30 questions à réponse libre
     * (FREE/DCC, cf. quizzManager.assertOnlyNinePointsCompatible). Pas de nav
     * de création générale, réservé au blueprint QPUC.
     */
    NINE_POINTS = "NINE_POINTS",
    /**
     * Mode "Joker en folie" (partie autonome) : moteur dédié (JokerGame),
     * `questions` = questions à choix (`choiceCount` premières) puis réponses
     * libres — cf. shared-types/joker.ts jokerCompatibilityError.
     */
    JOKER = "JOKER",
}

export interface Quizz {
    quizz_id: number, 
    creator: number,
    title : string,
    private : boolean,
    mode: QuizzMode,
    played :{type: Number, default : 0},
    tags :{type : [String], default : []} 
}

export interface ListQuizz extends Quizz {
    questions : number[],
    /** Temps laissé pour répondre à chaque question (ms). */
    answerDurationMs : number,
    scoring?: BaseScoringConfig,
    forcedType?: ForcedQuestionType,
}

/**
 * Mode Grid (mémoire) : une grille width × height. Chaque case cache une
 * question issue d'un thème, chaque thème est attribué à un joueur avec une
 * couleur. Les couleurs sont montrées quelques secondes en début de partie
 * puis masquées : aux joueurs de mémoriser où sont leurs points forts.
 *
 * Les cases excédentaires (width*height - cases distribuées aux thèmes) tirent
 * dans `neutralQuestions` et n'appartiennent à personne.
 */
export interface GridQuizz extends Quizz {
    themes : Theme[],
    width : number,
    height : number,
    /** Nombre de cases attribuées à chaque thème. */
    cellsPerTheme : number,
    /** Pool de questions génériques pour les cases sans thème. */
    neutralQuestions : number[],
    /** Durée d'affichage des couleurs en début de partie (ms). */
    memorizeDurationMs : number,
    /** Temps laissé pour répondre à une question (ms). */
    answerDurationMs : number,
    scoring?: BaseScoringConfig,
    forcedType?: ForcedQuestionType,
}

/**
 * Mode Pick & Ban : un vivier de thèmes (chaque thème = une case avec une
 * image, associée à 2-3 questions), visible de tous dès le départ.
 *
 * Phase de draft : à tour de rôle, chaque joueur choisit un thème disponible
 * pour lui-même, le donne à un autre joueur, ou le bannit (indisponible pour
 * le reste de la partie). La draft se termine quand tous les thèmes ont un
 * statut définitif (possédé ou banni).
 *
 * Phase de jeu : à tour de rôle, chaque joueur choisit un de ses thèmes
 * (pické ou reçu) et répond à toutes ses questions pour marquer des points.
 */
export interface PickAndBanQuizz extends Quizz {
    themes : Theme[],
    /** Colonnes d'affichage de la grille de thèmes (mise en page uniquement). */
    columns : number,
    /** Temps laissé pour choisir une action de draft (ms). */
    draftTurnDurationMs : number,
    /** Temps laissé pour répondre à une question (ms). */
    answerDurationMs : number,
    scoring?: PickBanScoringConfig,
    forcedType?: ForcedQuestionType,
    /** Phase "Ban" présente dans le roulement de draft (Pick, Ban si activé, Give). Défaut : oui. */
    allowBan?: boolean,
}

/** Cinq Étages : chaque thème est une échelle de 5 questions (1 à 5 points). */
export interface CinqEtagesQuizz extends Quizz {
    themes : Theme[],
}

/** Conquête : grille carrée size×size, chaque case a une question (id) et un indice. */
export interface ConqueteQuizz extends Quizz {
    size : number,
    cells : { question : number, hint : string }[],
}

/**
 * Mode Timer : chacun son tour, un décompte personnel (par défaut 100s)
 * tourne pendant le passage d'un joueur, qui répond aux questions de son
 * thème en enchaînant le plus vite possible. Une mauvaise réponse remet la
 * question en fin de file plutôt que de l'écarter.
 */
export interface TimerQuizz extends Quizz {
    themes : Theme[],
    /** Temps laissé à chaque joueur pour son tour (ms). */
    turnDurationMs : number,
    /**
     * Réservé aux émissions "avec un présentateur" : le présentateur juge
     * lui-même chaque réponse (au lieu d'une validation automatique), donc ce
     * quizz ne peut être joué que via une émission ayant elle aussi
     * `options.hostModeEnabled`.
     */
    hostModeEnabled : boolean,
    scoring?: TimerScoringConfig,
    forcedType?: ForcedQuestionType,
}

/**
 * Round "4 à la suite" (Questions pour un Champion) : exactement 4 thèmes,
 * choisis à tour de rôle par les joueurs (ordre de qualification de l'étape
 * précédente) avant d'être joués dans ce même ordre — cf. FourInARowTimerGame.
 * Pas de `scoring` : le score du tour est toujours le plus long streak de
 * bonnes réponses d'affilée (0 à 4), jamais un cumul configurable.
 */
export interface FourInARowQuizz extends Quizz {
    /** Exactement 4 thèmes. */
    themes : Theme[],
    /** `theme_id` (parmi `themes`) du thème mystère, masqué à l'écran de choix. */
    mysteryThemeId : number,
    /** Temps laissé à chaque joueur pour son tour (ms). */
    turnDurationMs : number,
    hostModeEnabled : boolean,
    forcedType?: ForcedQuestionType,
}

/**
 * Round "Coup par Coup" (12 Coups de Midi) : rejoue ListGame tel quel (donc
 * la même forme que ListQuizz), restreint aux questions INTRUS à exactement
 * 7 entrées — cf. QuizzMode.COUP_PAR_COUP.
 */
export interface CoupParCoupQuizz extends Quizz {
    questions : number[],
    answerDurationMs : number,
    scoring?: BaseScoringConfig,
}

/**
 * Round "Face à Face" (Questions pour un Champion) : rejoue ListGame/DuelGame
 * tel quel, restreint aux questions FACE_A_FACE — cf. QuizzMode.FACE_A_FACE.
 */
/** Mode "Joker en folie" : barème et délais fixes, codés dans JokerGame. */
export interface JokerQuizz extends Quizz {
    questions : number[],
    choiceCount : number,
}

/** Round "Les 9 points gagnants" : barème et délais fixes, codés dans NinePointsGame. */
export interface NinePointsQuizz extends Quizz {
    questions : number[],
}

export interface FaceAFaceQuizz extends Quizz {
    questions : number[],
    answerDurationMs : number,
    scoring?: BaseScoringConfig,
}