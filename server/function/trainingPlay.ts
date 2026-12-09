import getterPlay from "./getterPlay";
import achievementManager from "./achievementManager";
import { TagModel } from "../Collection/tag";
import { HttpError } from "../utils/errorHandler";
import { checkAnswer, loadQuestion, revealQuestion, soloSessions, toSoloQuestion } from "./challengePlay";
import type { SoloSession } from "./soloSessions";
import type { SoloAnswerResult, SoloQuestion, TrainingRecap, TrainingStart } from "../../shared-types/solo";

/** Entraînement : questions approuvées au hasard, sans chrono, sans fin, sans répétition. Rien en base. */

async function draw(session: SoloSession): Promise<boolean> {
    const doc = await getterPlay.getRandomDocWithTags({
        wantedTags: session.data.tags ?? undefined,
        excludedTags: session.data.excludedTags,
        allowedModes: session.data.formats,
        excludedQuestionIds: session.questionIds,
    });
    if (!doc) return false;
    session.questionIds.push(doc.question_id);
    session.data.tagsOf[doc.question_id] = doc.tags ?? [];
    return true;
}

export async function startTraining(owner: string, opts: { tags: number[] | null; excludedTags?: number[]; formats: string[] }): Promise<TrainingStart> {
    const formats = (opts.formats ?? []).map(String);
    if (formats.length === 0) throw new HttpError(400, "Choisis au moins un format.");
    const tags = opts.tags === null ? null : (opts.tags ?? []).map(Number).filter(Number.isFinite);
    if (tags !== null && tags.length === 0) throw new HttpError(400, "Choisis au moins un thème.");
    const session = soloSessions.create(owner, [], null);
    Object.assign(session.data, { tags, excludedTags: (opts.excludedTags ?? []).map(Number).filter(Number.isFinite), formats, tagsOf: {} as Record<number, number[]>, training: true });
    if (!(await draw(session))) {
        soloSessions.remove(session.id);
        throw new HttpError(400, "Aucune question ne correspond à ces thèmes.");
    }
    return { sessionId: session.id };
}

function trainingSession(sessionId: string, owner: string): SoloSession {
    const session = soloSessions.get(sessionId, owner);
    if (!session.data.training) throw new HttpError(404, "Série d'entraînement introuvable.");
    return session;
}

async function recapOf(session: SoloSession): Promise<TrainingRecap> {
    const answered = session.answers.filter((a) => a.answeredAt !== null);
    const tagIds = [...new Set(answered.flatMap((a) => session.data.tagsOf[a.question_id] ?? []))];
    const tags: any[] = tagIds.length ? await TagModel.find({ tag_id: { $in: tagIds } }).lean() : [];
    const names = new Map(tags.map((t) => [t.tag_id, t.name]));
    const byTag = new Map<string, { tag: string; answered: number; correct: number }>();
    for (const a of answered) {
        for (const id of session.data.tagsOf[a.question_id] ?? []) {
            const tag = names.get(id);
            if (!tag) continue;
            const row = byTag.get(tag) ?? { tag, answered: 0, correct: 0 };
            row.answered++;
            if (a.correct) row.correct++;
            byTag.set(tag, row);
        }
    }
    return { answered: answered.length, correct: answered.filter((a) => a.correct).length, byTag: [...byTag.values()] };
}

export async function nextTraining(sessionId: string, owner: string): Promise<SoloQuestion | { exhausted: true; recap: TrainingRecap }> {
    const session = trainingSession(sessionId, owner);
    if (session.index + 1 >= session.questionIds.length && !(await draw(session))) {
        soloSessions.serve(session); // la question en cours, si elle est passée, compte sans réponse
        return { exhausted: true, recap: await recapOf(session) };
    }
    const served = soloSessions.serve(session)!;
    return toSoloQuestion(session, served, await loadQuestion(served.questionId));
}

export async function answerTraining(sessionId: string, owner: string, given: unknown): Promise<SoloAnswerResult> {
    const session = trainingSession(sessionId, owner);
    const { question, correct } = await checkAnswer(session, given);
    const userId = session.owner.startsWith("user:") ? Number(session.owner.slice(5)) : NaN;
    if (!session.data.trainingCounted && Number.isFinite(userId)) {
        session.data.trainingCounted = true; // après l'await de checkAnswer : pas de double comptage entre deux requêtes
        void achievementManager.increment(userId, "trainings");
    }
    return { correct, correctAnswer: revealQuestion(question), given, points: 0, total: 0, finished: false };
}

export async function stopTraining(sessionId: string, owner: string): Promise<TrainingRecap> {
    const session = trainingSession(sessionId, owner);
    const recap = await recapOf(session);
    soloSessions.remove(session.id);
    return recap;
}
