import { QuestionModel } from "../Collection/questions";
import { QuizzModel } from "../Collection/quizz";
import { ThemeModel } from "../Collection/theme";
import EmissionModel from "../Collection/emission";
import type { CreationKind, CreationsSummary, RecentCreation } from "../../shared-types/creations";

const RECENT_COUNT = 6;

/**
 * Tableau de bord de « Mes créations » en une requête HTTP : compteurs par
 * type, questions par statut de publication, et dernières créations tous
 * types confondus. Des countDocuments et des find bornés plutôt qu'un
 * pipeline d'agrégation, comme le reste du code (cf. messageManager).
 */
export async function getCreationsSummary(userId: number): Promise<CreationsSummary> {
    const mine = { creator: userId };
    const recent = <T>(model: { find: (q: object) => any }, select: string): Promise<T[]> =>
        model.find(mine).sort({ createdAt: -1 }).limit(RECENT_COUNT).select(select).lean();

    const [questions, approved, pending, rejected, quizzes, themes, emissions, rq, rz, rt, re] = await Promise.all([
        QuestionModel.countDocuments(mine),
        QuestionModel.countDocuments({ ...mine, status: "approved" }),
        QuestionModel.countDocuments({ ...mine, status: "pending" }),
        QuestionModel.countDocuments({ ...mine, status: "rejected" }),
        QuizzModel.countDocuments(mine),
        ThemeModel.countDocuments(mine),
        EmissionModel.countDocuments(mine),
        recent<{ question_id: number; title: string; mode: string; status: string; createdAt: Date }>(QuestionModel, "question_id title mode status createdAt"),
        recent<{ quizz_id: number; title: string; mode: string; createdAt: Date }>(QuizzModel, "quizz_id title mode createdAt"),
        recent<{ theme_id: number; title: string; createdAt: Date }>(ThemeModel, "theme_id title createdAt"),
        recent<{ emission_id: number; title: string; createdAt: Date }>(EmissionModel, "emission_id title createdAt"),
    ]);

    const item = (kind: CreationKind, id: number, title: string | undefined, createdAt: Date | undefined, extra: Partial<RecentCreation> = {}): RecentCreation =>
        ({ kind, id, title: title || "Sans titre", createdAt: (createdAt ?? new Date(0)).toISOString(), ...extra });

    const latest = [
        ...rq.map((q) => item("question", q.question_id, q.title, q.createdAt, { mode: q.mode, status: q.status })),
        ...rz.map((q) => item("quizz", q.quizz_id, q.title, q.createdAt, { mode: q.mode })),
        ...rt.map((t) => item("theme", t.theme_id, t.title, t.createdAt)),
        ...re.map((e) => item("emission", e.emission_id, e.title, e.createdAt)),
    ]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, RECENT_COUNT);

    return {
        counts: { question: questions, quizz: quizzes, theme: themes, emission: emissions },
        questionStatus: { approved, pending, rejected, private: questions - approved - pending - rejected },
        latest,
    };
}
