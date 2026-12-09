import type { ForcedQuestionType } from "./scoring";

/**
 * Étape d'émission (cf. server/Collection/step.ts pour le schéma Mongoose
 * correspondant). Type partagé client/serveur : c'est exactement la forme
 * envoyée par le formulaire de création d'émission.
 */
export interface Step {
  name: string;
  mode: string;
  quizz: any;
  inputCount: number;
  outputCount: number;
  resetPoint: boolean;
  last: boolean;
  played: boolean;
  /** TEAM_FORMATION : taille des équipes formées (toujours 2 pour l'instant). */
  teamSize?: number;
  /** DUEL : temps de réflexion total par joueur (ms). */
  duelTimePerPlayerMs?: number;
  /** DUEL : d'où viennent les 2 participants — seul "topTeam" est géré aujourd'hui. */
  duelParticipants?: "topTeam";
  /** Dissout les équipes courantes une fois cette étape terminée (et remet les points à 0). */
  dissolveTeamsAfter?: boolean;
  /** Étape Grid/Timer "dynamique" : thème par joueur assigné dans le salon, pas de quizz en base. */
  dynamicThemeStep?: boolean;
  /**
   * Étape TIMER "4 à la suite" (round "Le 4 à la suite" du blueprint QPUC) :
   * l'éditeur d'étape affiche la création/sélection d'un quizz `FOUR_IN_A_ROW`
   * (4 thèmes exactement, 1 marqué mystère) à la place du picker de quizz
   * Timer classique — cf. FourInARowTimerGame côté serveur.
   */
  fourInARowStep?: boolean;
  /**
   * Étape LIST "Coup par Coup" (blueprint "12 Coups de Midi") : l'éditeur
   * d'étape ne propose que des quizz `COUP_PAR_COUP` (questions INTRUS à
   * exactement 7 entrées) au lieu du picker de quizz LIST classique.
   */
  coupParCoupStep?: boolean;
  /**
   * Étape LIST ou DUEL "Face à Face" (blueprint QPUC) : l'éditeur d'étape ne
   * propose que des quizz `FACE_A_FACE_LIST` au lieu du picker classique — ces
   * questions ne sont jamais tirées ailleurs (cf. shared-types/scoring.ts,
   * FORCED_TYPE_ALLOWED_MODES).
   */
  faceAFaceStep?: boolean;
  /**
   * Étape LIST "Les 9 points gagnants" (blueprint QPUC) : l'éditeur d'étape
   * ne propose que des quizz `NINE_POINTS` (≥ 30 questions à réponse libre),
   * joués par le moteur buzzer NinePointsGame côté serveur.
   */
  ninePointsStep?: boolean;
  /**
   * Nombre minimum de questions que doit avoir un quizz LIST pour être
   * sélectionnable sur cette étape (ex. "Les 9 points gagnants" du blueprint
   * QPUC : assez de questions pour tenir sur 4 joueurs à plusieurs niveaux de
   * difficulté). Purement un filtre côté éditeur d'étape, rien côté moteur.
   */
  minQuestionsRequired?: number;
  gridWidth?: number;
  gridHeight?: number;
  gridCellsPerTheme?: number;
  gridMemorizeDurationMs?: number;
  gridAnswerDurationMs?: number;
  timerTurnDurationMs?: number;
  gridForcedType?: string;
  gridCorrectPoints?: number;
  gridWrongPoints?: number;
  timerForcedType?: string;
  timerCorrectPoints?: number;
  timerWrongPoints?: number;
  timerStreakEveryN?: number;
  timerStreakBonusPoints?: number;
  /** Émission automatique (cf. autoEmission.ts) : réglages du quizz généré, défauts sinon. */
  autoCount?: number;
  autoForcedType?: ForcedQuestionType;
  autoCorrectPoints?: number;
  autoWrongPoints?: number;
  autoThemeCount?: number;
  autoQuestionsPerTheme?: number;
}

/** Filtre de tags (de question) commun à toutes les étapes d'une émission automatique. */
export interface EmissionAutoFilter {
  wantedTags: string[];
  excludedTags: string[];
}

export interface EmissionBlueprintOptions {
  teams: boolean;
  playerThemeEnabled: boolean;
  hostModeEnabled: boolean;
}

export interface EmissionBlueprint {
  id: string;
  label: string;
  description: string;
  numberOfPlayers: number;
  options: EmissionBlueprintOptions;
  steps: Step[];
}

/** Taille d'équipe par défaut, si une étape ne la précise pas (cf. Emission.tsx, TEAM_SIZE). */
const DEFAULT_TEAM_SIZE = 2;

/**
 * Recalcule Entrées/Sorties de haut en bas à chaque changement : `outputCount`
 * reste le choix du MJ (juste capé à `inputCount`, forcé à `inputCount` sur
 * une étape TEAM_FORMATION puisqu'elle n'élimine personne), `inputCount` est
 * toujours dérivé de la sortie de l'étape précédente. Partagé entre
 * `EmissionCreationForm` (recalcul à chaque édition) et les tests de
 * blueprint (vérifie qu'un template pré-rempli est déjà un point fixe de
 * cette fonction, donc n'est jamais "corrigé" sous les yeux du créateur dès
 * qu'il touche à un champ).
 */
export function recalcStepCounts(steps: Step[], numberOfPlayers: number): Step[] {
  const result = steps.map((s) => ({ ...s }));
  let teamsActive = false;

  for (let i = 0; i < result.length; i++) {
    const s = result[i];
    if (i === 0) s.inputCount = numberOfPlayers;

    if (s.mode === "TEAM_FORMATION") {
      s.outputCount = s.inputCount;
    } else {
      if (s.outputCount > s.inputCount) s.outputCount = s.inputCount;
      if (s.outputCount < 1) s.outputCount = 1;
    }

    const enteringTeams = teamsActive;
    if (s.mode === "TEAM_FORMATION") teamsActive = true;
    if (s.dissolveTeamsAfter) teamsActive = false;

    if (i + 1 < result.length) {
      const teamSize = s.teamSize ?? DEFAULT_TEAM_SIZE;
      let nextInput = s.outputCount;
      if (!enteringTeams && teamsActive) nextInput = Math.max(1, Math.floor(nextInput / teamSize));
      else if (enteringTeams && !teamsActive) nextInput = nextInput * teamSize;
      result[i + 1].inputCount = nextInput;
    }
  }

  return result;
}

/**
 * Nombre de personnes qui jouent chaque étape : `inputCount` compte des
 * équipes quand des équipes sont formées, mais Grid et Timer donnent un thème
 * à chaque personne (cf. resolvePlayerThemes). Même suivi d'équipes que
 * recalcStepCounts.
 */
export function stepPlayerCounts(steps: Step[]): number[] {
  let teamsActive = false;
  let teamSize = DEFAULT_TEAM_SIZE;
  return steps.map((s) => {
    const players = teamsActive ? s.inputCount * teamSize : s.inputCount;
    if (s.mode === "TEAM_FORMATION") {
      teamsActive = true;
      teamSize = s.teamSize ?? DEFAULT_TEAM_SIZE;
    }
    if (s.dissolveTeamsAfter) teamsActive = false;
    return players;
  });
}

/**
 * Modes sélectionnables dans l'éditeur d'étape (cf. client/StepForm.tsx,
 * AVAILABLE_MODES — à garder synchronisé). POINTS et BR existent côté moteur
 * (`_Thread.ts`) mais n'ont pas encore d'entrée dans ce sélecteur : un
 * blueprint qui les utiliserait afficherait un mode d'étape vide dans le
 * formulaire, donc ils sont exclus des templates tant que ce n'est pas fait.
 */
export const EMISSION_STEP_EDITOR_MODES = ["LIST", "GRID", "PICKANDBAN", "TIMER", "TEAM_FORMATION", "DUEL", "CINQETAGES", "CONQUETE"] as const;

/** Bornes du formulaire de création (cf. Emission.tsx : slider 2-20, 5 étapes max). */
export const EMISSION_BLUEPRINT_LIMITS = { minPlayers: 2, maxPlayers: 20, maxSteps: 5 };

/**
 * Modèles de déroulé pré-remplissant le formulaire de création d'émission
 * (cf. ROADMAP.md, backlog non planifié). Choisir un blueprint ne fait que
 * préremplir title/options/steps : le résultat reste une émission normale,
 * librement éditable ensuite (pas de mode figé).
 */
export const EMISSION_BLUEPRINTS: EmissionBlueprint[] = [
  {
    id: "12-coups-de-midi",
    label: "12 Coups de Midi",
    description: "Format historique : Coup d'Envoi, Coup par Coup puis Coup Fatal, le duel qui désigne le Maître de Midi.",
    numberOfPlayers: 4,
    options: { teams: false, playerThemeEnabled: false, hostModeEnabled: true },
    steps: [
      {
        name: "Le Coup d'Envoi",
        mode: "LIST",
        quizz: "",
        inputCount: 4,
        outputCount: 3,
        resetPoint: false,
        last: false,
        played: false,
      },
      {
        name: "Le Coup par Coup",
        mode: "LIST",
        quizz: "",
        inputCount: 3,
        outputCount: 2,
        resetPoint: true,
        last: false,
        played: false,
        coupParCoupStep: true,
      },
      {
        name: "Le Coup Fatal",
        mode: "DUEL",
        quizz: "",
        inputCount: 2,
        outputCount: 1,
        resetPoint: true,
        last: true,
        played: false,
        duelTimePerPlayerMs: 60000,
      },
    ],
  },
  {
    id: "questions-pour-un-champion",
    label: "Questions pour un Champion",
    description: "Les 9 points gagnants, puis le 4 à la suite, avant le face à face qui désigne le champion.",
    numberOfPlayers: 4,
    options: { teams: false, playerThemeEnabled: false, hostModeEnabled: true },
    steps: [
      {
        name: "Les 9 points gagnants",
        mode: "LIST",
        quizz: "",
        inputCount: 4,
        outputCount: 3,
        resetPoint: false,
        last: false,
        played: false,
        minQuestionsRequired: 30,
        ninePointsStep: true,
      },
      {
        name: "Le 4 à la suite",
        mode: "TIMER",
        quizz: "",
        inputCount: 3,
        outputCount: 2,
        resetPoint: true,
        last: false,
        played: false,
        timerTurnDurationMs: 90000,
        fourInARowStep: true,
      },
      {
        name: "Le Face à Face",
        mode: "DUEL",
        quizz: "",
        inputCount: 2,
        outputCount: 1,
        resetPoint: true,
        last: true,
        played: false,
        duelTimePerPlayerMs: 60000,
        faceAFaceStep: true,
        minQuestionsRequired: 30,
      },
    ],
  },
];

/** Pause de fin d'étape : le présentateur départage les ex æquo placés sur la coupe. */
export interface TieBreakState {
    /** Classement ajusté trié ; `score` est le score ajusté. */
    ranking: { name: string; score: number }[];
    /** Nombre de qualifiés (`outputCount`). */
    cut: number;
    tied: string[];
    /** Places à pourvoir dans `tied`. */
    slots: number;
}

export const EMISSION_TIEBREAK_EVENTS = { tieBreak: "emission:tieBreak", resolveTie: "emission:resolveTie" } as const;
