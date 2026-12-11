import { fourInARowQuizzError } from "shared-types";

/** Le mode Duel n'a pas son propre type de quizz : il rejoue un quizz LIST. */
const QUIZZ_MODE_FOR_STEP: Record<string, string> = { DUEL: "LIST" };

type StepLike = { mode: string; ninePointsStep?: boolean; coupParCoupStep?: boolean; faceAFaceStep?: boolean; fourInARowStep?: boolean; minQuestionsRequired?: number };

/**
 * Mode de quizz qu'une étape joue. Les étapes des modèles exigent un discriminator dédié
 * (Coup par Coup, Face à face, 9 points, 4 à la suite) au lieu du mode de l'étape (cf. shared-types/emission.ts).
 */
export function requiredQuizzModeOf(step: StepLike): string {
    if (step.ninePointsStep) return "NINE_POINTS";
    if (step.coupParCoupStep) return "COUP_PAR_COUP";
    if (step.faceAFaceStep) return "FACE_A_FACE_LIST";
    if (step.fourInARowStep) return "FOUR_IN_A_ROW";
    return QUIZZ_MODE_FOR_STEP[step.mode] ?? step.mode;
}

/**
 * Le quizz est-il jouable dans cette étape ? Un quizz Timer « avec présentateur » ne l'est que dans une
 * émission qui a l'option ; une étape peut exiger un minimum de questions (9 points, Face à face) ;
 * un ancien 4 à la suite aux thèmes trop courts serait refusé au lancement.
 */
export function isQuizzCompatible(
    q: { mode: string; hostModeEnabled?: boolean; questions?: unknown[]; themes?: { theme_id: number; questions: unknown[] }[]; mysteryThemeId?: number },
    step: StepLike,
    hostModeEnabled: boolean,
): boolean {
    return q.mode === requiredQuizzModeOf(step)
        && (!q.hostModeEnabled || hostModeEnabled)
        && (!step.minQuestionsRequired || (q.questions?.length ?? 0) >= step.minQuestionsRequired)
        && (q.mode !== "FOUR_IN_A_ROW" || fourInARowQuizzError(q.themes ?? [], q.mysteryThemeId) === null);
}
