import { ListQuizzModel, QuizzModel } from "../Collection/quizz";
import { QuestionModel } from "../Collection/questions";
import User from "../Collection/user";
import { HttpError } from "../utils/errorHandler";
import { getQuizzBlockingCount } from "./publicationStatus";
import userManager from "./userManager";
import notificationManager from "./notificationManager";
import ChallengeAttempt from "../Collection/challengeAttempt";
import { sanitizeAvatar } from "../../shared-types/avatar";
import { CHALLENGE_MIN_QUESTIONS, type ChallengeCard } from "../../shared-types/solo";

/**
 * Défis : un quizz Liste proposé par son créateur, validé par un admin
 * (champ `challenge` du quizz Liste). Toute modification le renvoie en
 * modération, pour qu'on ne puisse pas faire approuver un quizz puis le changer.
 */

async function getQuizz(quizzId: number): Promise<any> {
    const quizz = await QuizzModel.findOne({ quizz_id: quizzId }).lean();
    if (!quizz) throw new HttpError(404, "Ce quizz n'existe pas.");
    return quizz;
}

export async function proposeChallenge(quizzId: number, _userId: number): Promise<void> {
    const quizz = await getQuizz(quizzId);
    if (quizz.mode !== "LIST") throw new HttpError(400, "Seul un quizz Liste peut devenir un défi.");
    if ((quizz.questions ?? []).length < CHALLENGE_MIN_QUESTIONS) {
        throw new HttpError(400, `Un défi doit compter au moins ${CHALLENGE_MIN_QUESTIONS} questions.`);
    }
    const blocking = await getQuizzBlockingCount(quizz);
    if (blocking > 0) throw new HttpError(400, `${blocking} question(s) ne sont pas encore publiques.`);
    // Un défi est public par nature : le proposer publie le quizz.
    await ListQuizzModel.updateOne(
        { quizz_id: quizzId },
        { $set: { challenge: "pending", private: false }, $unset: { challengeRejectReason: "" } },
    );
}

export async function markChallengeEdited(quizzId: number): Promise<void> {
    const quizz: any = await QuizzModel.findOne({ quizz_id: quizzId }).lean();
    if (!quizz || !quizz.challenge || quizz.challenge === "none") return;
    await ListQuizzModel.updateOne({ quizz_id: quizzId }, { $set: { challenge: "pending" } });
}

/** Une question qui cesse d'être publique (modifiée, supprimée) renvoie ses défis en modération. */
export async function requeueChallengesWithQuestions(questionIds: number[]): Promise<void> {
    if (questionIds.length === 0) return;
    await ListQuizzModel.updateMany(
        { challenge: "approved", questions: { $in: questionIds } },
        { $set: { challenge: "pending" } },
    );
}

export async function approveChallenge(quizzId: number): Promise<void> {
    const quizz = await getQuizz(quizzId);
    // Le défi a pu changer depuis sa proposition (question privée ajoutée) : on revérifie au moment d'approuver.
    const blocking = await getQuizzBlockingCount(quizz);
    if (blocking > 0) throw new HttpError(400, `${blocking} question(s) ne sont pas encore publiques.`);
    await ListQuizzModel.updateOne(
        { quizz_id: quizzId },
        { $set: { challenge: "approved", challengeApprovedAt: new Date() }, $unset: { challengeRejectReason: "" } },
    );
    await notificationManager.create(Number(quizz.creator), "challenge_approved", `Ton défi "${quizz.title}" est en ligne !`, { payload: { quizz_id: quizzId } });
}

export async function rejectChallenge(quizzId: number, reason?: string): Promise<void> {
    const quizz = await getQuizz(quizzId);
    await ListQuizzModel.updateOne(
        { quizz_id: quizzId },
        reason ? { $set: { challenge: "rejected", challengeRejectReason: reason } } : { $set: { challenge: "rejected" }, $unset: { challengeRejectReason: "" } },
    );
    const why = reason ? ` Motif : ${reason}` : "";
    await notificationManager.create(Number(quizz.creator), "challenge_rejected", `Ton défi "${quizz.title}" a été refusé.${why}`, { payload: { quizz_id: quizzId } });
}

/** Défis en attente, avec leurs questions complètes (réponses comprises) : réservé à la modération. */
export async function pendingChallenges(): Promise<any[]> {
    const quizzes: any[] = await ListQuizzModel.find({ challenge: "pending" }).lean();
    const questionIds = [...new Set(quizzes.flatMap((q) => q.questions ?? []))];
    const creatorIds = [...new Set(quizzes.map((q) => q.creator))];
    const [questions, users]: any[][] = await Promise.all([
        questionIds.length ? QuestionModel.find({ question_id: { $in: questionIds } }).lean() : [],
        creatorIds.length ? User.find({ user_id: { $in: creatorIds } }, { user_id: 1, username: 1 }).lean() : [],
    ]);
    const byQuestion = new Map(questions.map((q) => [q.question_id, q]));
    const byUser = new Map(users.map((u) => [u.user_id, u.username]));
    return quizzes.map((q) => ({
        quizzId: q.quizz_id,
        title: q.title,
        creator: byUser.get(q.creator) ?? "Joueur supprimé",
        answerDurationMs: q.answerDurationMs,
        questions: (q.questions ?? []).map((id: number) => byQuestion.get(id)).filter(Boolean),
    }));
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Défis approuvés, plus récents d'abord, avec le nombre de joueurs et les points du compte connecté. */
export async function listApprovedChallenges(userId: number | undefined, opts: { search?: string; notPlayed?: boolean }): Promise<ChallengeCard[]> {
    const search = opts.search?.trim();
    const filter: Record<string, unknown> = { challenge: "approved" };
    if (search) filter.title = { $regex: new RegExp(escapeRegex(search.slice(0, 100)), "i") };
    const quizzes: any[] = await ListQuizzModel.find(filter).sort({ challengeApprovedAt: -1 }).lean();
    const ids = quizzes.map((q) => q.quizz_id);
    const attempts: any[] = ids.length ? await ChallengeAttempt.find({ quizz_id: { $in: ids }, finishedAt: { $ne: null } }).lean() : [];
    const creatorIds = [...new Set(quizzes.map((q) => q.creator))];
    const users: any[] = creatorIds.length ? await User.find({ user_id: { $in: creatorIds } }, { user_id: 1, username: 1, avatar: 1 }).lean() : [];
    const byUser = new Map((await userManager.restrictAvatars(users.map((u) => ({ ...u, avatar: sanitizeAvatar(u.avatar) })))).map((u) => [u.user_id, u]));
    const cards = quizzes.map((q): ChallengeCard => {
        const played = attempts.filter((a) => a.quizz_id === q.quizz_id);
        const mine = userId === undefined ? undefined : played.find((a) => a.user_id === userId);
        return {
            quizzId: q.quizz_id,
            title: q.title,
            creator: { username: byUser.get(q.creator)?.username ?? "Joueur supprimé", avatar: byUser.get(q.creator)?.avatar ?? null },
            questionCount: (q.questions ?? []).length,
            players: played.length,
            myPoints: mine ? mine.points ?? 0 : null,
            approvedAt: q.challengeApprovedAt ? new Date(q.challengeApprovedAt).toISOString() : null,
        };
    });
    return opts.notPlayed ? cards.filter((c) => c.myPoints === null) : cards;
}

export default { listApprovedChallenges,  proposeChallenge, markChallengeEdited, requeueChallengesWithQuestions, approveChallenge, rejectChallenge, pendingChallenges };
