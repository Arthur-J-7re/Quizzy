import { QuestionModel } from "../Collection/questions";
import { HttpError } from "../utils/errorHandler";

/**
 * Tous les ids de questions qu'un corps de requête quizz/thème veut enregistrer,
 * quelle que soit la forme du mode (LIST, Grid, thèmes embarqués...).
 */
export function referencedQuestionIds(body: any): number[] {
    const ids = new Set<number>();
    const add = (list: unknown) => Array.isArray(list) && list.forEach((id) => ids.add(Number(id)));
    add(body?.questions);
    add(body?.questionList);
    add(body?.neutralQuestions);
    if (Array.isArray(body?.themes)) body.themes.forEach((theme: any) => add(theme?.questions));
    if (Array.isArray(body?.cells)) body.cells.forEach((cell: any) => ids.add(Number(cell?.question)));
    return [...ids];
}

/**
 * Un quizz ou un thème ne peut référencer que des questions de son créateur
 * ou approuvées : sinon n'importe qui embarquait (puis jouait) les questions
 * privées des autres. `alreadyReferenced` = ids déjà présents avant la
 * modification, tolérés même si leur statut a changé depuis (sinon une
 * question repassée en relecture bloquerait toute sauvegarde).
 */
export async function assertUsableQuestionIds(body: any, userId: number, alreadyReferenced: number[] = []): Promise<void> {
    const known = new Set(alreadyReferenced.map(Number));
    const toCheck = referencedQuestionIds(body).filter((id) => !known.has(id));
    if (toCheck.length === 0) return;
    if (toCheck.some((id) => !Number.isFinite(id))) {
        throw new HttpError(400, "Identifiant de question invalide.");
    }
    const usable = await QuestionModel.find({
        question_id: { $in: toCheck },
        $or: [{ creator: userId }, { status: "approved" }],
    }).select("question_id").lean();
    const usableIds = new Set(usable.map((q: any) => Number(q.question_id)));
    const refused = toCheck.filter((id) => !usableIds.has(id));
    if (refused.length > 0) {
        throw new HttpError(403, `Questions inaccessibles (privées ou inexistantes) : ${refused.join(", ")}.`);
    }
}
