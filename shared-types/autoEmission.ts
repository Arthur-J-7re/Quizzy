import type { Step } from "./emission";
import type { ForcedQuestionType } from "./scoring";

/** Type réel d'une étape d'émission automatique : drapeau de modèle d'abord, sinon son mode. */
export type AutoStepKind =
  | "LIST" | "DUEL" | "COUP_PAR_COUP" | "NINE_POINTS" | "FACE_A_FACE"
  | "GRID" | "PICKANDBAN" | "TIMER" | "FOUR_IN_A_ROW" | "TEAM_FORMATION";

/** Seules ces étapes ont « Plus de détails » ; les épreuves de modèle ont un format fixe. */
export const AUTO_STEP_CONFIGURABLE: AutoStepKind[] = ["LIST", "DUEL", "GRID", "PICKANDBAN", "TIMER"];

export interface AutoStepSettings {
  count: number;
  forcedType: ForcedQuestionType;
  correctPoints: number;
  wrongPoints: number;
  width: number;
  height: number;
  cellsPerTheme: number;
  themeCount: number;
  questionsPerTheme: number;
  neutralCount: number;
}

export function autoStepKind(step: Step): AutoStepKind {
  if (step.ninePointsStep) return "NINE_POINTS";
  if (step.coupParCoupStep) return "COUP_PAR_COUP";
  if (step.faceAFaceStep) return "FACE_A_FACE";
  if (step.fourInARowStep) return "FOUR_IN_A_ROW";
  return step.mode as AutoStepKind;
}

const FIXED_COUNT: Partial<Record<AutoStepKind, number>> = { COUP_PAR_COUP: 10, NINE_POINTS: 30, FACE_A_FACE: 30 };
const DEFAULT_COUNT: Partial<Record<AutoStepKind, number>> = { LIST: 15, DUEL: 30 };

const KNOWN_KINDS: AutoStepKind[] = ["LIST", "DUEL", "COUP_PAR_COUP", "NINE_POINTS", "FACE_A_FACE", "GRID", "PICKANDBAN", "TIMER", "FOUR_IN_A_ROW", "TEAM_FORMATION"];

/** `players` : personnes qui jouent l'étape (cf. stepPlayerCounts), `inputCount` par défaut. */
export function autoStepSettings(step: Step, players: number = step.inputCount): AutoStepSettings {
  const kind = autoStepKind(step);
  const own = AUTO_STEP_CONFIGURABLE.includes(kind);
  const pick = <T>(value: T | undefined, fallback: T): T => (own && value !== undefined ? value : fallback);
  const perPlayer = Math.max(2, players || 0);

  const width = kind === "GRID" ? pick(step.gridWidth, 4) : 0;
  const height = kind === "GRID" ? pick(step.gridHeight, 4) : 0;
  const cellsPerTheme = kind === "GRID" ? pick(step.gridCellsPerTheme, 3) : 0;
  const themeDefaults: Partial<Record<AutoStepKind, [number, number]>> = {
    GRID: [perPlayer, cellsPerTheme],
    PICKANDBAN: [6, 5],
    TIMER: [perPlayer, 15],
    FOUR_IN_A_ROW: [4, 15],
  };
  const [defThemes, defPerTheme] = themeDefaults[kind] ?? [0, 0];
  // Grid : un thème par joueur exactement (GridGame n'en utilise pas d'autre).
  const themeCount = kind === "GRID" ? perPlayer : pick(step.autoThemeCount, defThemes);
  // Grid : une question par case de thème, toujours.
  const questionsPerTheme = kind === "GRID" ? cellsPerTheme : pick(step.autoQuestionsPerTheme, defPerTheme);

  return {
    count: FIXED_COUNT[kind] ?? pick(step.autoCount, DEFAULT_COUNT[kind] ?? 0),
    forcedType: pick(step.autoForcedType, "ALL"),
    correctPoints: pick(step.autoCorrectPoints, 1),
    wrongPoints: pick(step.autoWrongPoints, 0),
    width,
    height,
    cellsPerTheme,
    themeCount,
    questionsPerTheme,
    neutralCount: kind === "GRID" ? Math.max(0, width * height - themeCount * cellsPerTheme) : 0,
  };
}

export function autoStepProblems(step: Step, players: number = step.inputCount): string[] {
  const kind = autoStepKind(step);
  if (!KNOWN_KINDS.includes(kind)) return [`« ${step.name} » : mode inconnu.`];
  const s = autoStepSettings(step, players);
  const minPerPlayer = Math.max(2, players || 0);
  const problems: string[] = [];
  // Le serveur reçoit ces valeurs du client : bornes à vérifier ici.
  const sized: number[] =
    kind === "LIST" || kind === "DUEL" ? [s.count]
    : kind === "GRID" ? [s.width, s.height, s.cellsPerTheme]
    : kind === "PICKANDBAN" || kind === "TIMER" ? [s.themeCount, s.questionsPerTheme]
    : [];
  if (sized.some((n) => !Number.isInteger(n) || n < 1) || ![s.correctPoints, s.wrongPoints].every(Number.isFinite)) {
    problems.push("les réglages doivent être des nombres entiers positifs.");
  }
  if (kind === "TIMER" && s.themeCount < minPerPlayer) problems.push(`au moins ${minPerPlayer} thèmes (un par joueur).`);
  if (kind === "PICKANDBAN" && s.themeCount < 2) problems.push("au moins 2 thèmes.");
  if (kind === "PICKANDBAN" && s.questionsPerTheme < 2) problems.push("au moins 2 questions par thème.");
  if (kind === "TIMER" && s.questionsPerTheme < 1) problems.push("au moins 1 question par thème.");
  if (kind === "GRID" && s.themeCount * s.cellsPerTheme > s.width * s.height) {
    problems.push(`${s.themeCount} thèmes × ${s.cellsPerTheme} cases = ${s.themeCount * s.cellsPerTheme} cases, mais la grille n'en compte que ${s.width * s.height}.`);
  }
  return problems.map((p) => `« ${step.name} » : ${p}`);
}

export function autoStepQuestionsNeeded(step: Step, players: number = step.inputCount): number {
  const kind = autoStepKind(step);
  const s = autoStepSettings(step, players);
  if (kind === "TEAM_FORMATION") return 0;
  if (["GRID", "PICKANDBAN", "TIMER", "FOUR_IN_A_ROW"].includes(kind)) return s.themeCount * s.questionsPerTheme + s.neutralCount;
  return s.count;
}
