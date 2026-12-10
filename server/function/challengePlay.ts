import { randomUUID } from "node:crypto";
import achievementManager from "./achievementManager";
import { QuizzModel } from "../Collection/quizz";
import { QuestionModel } from "../Collection/questions";
import ChallengeAttempt from "../Collection/challengeAttempt";
import { HttpError } from "../utils/errorHandler";
import { verify } from "../GameFunction/threadHelper";
import { enforceDccMode, sanitizeQuestionForBroadcast, stripAnswerFields, type QuestionSanitizerContext } from "../GameFunction/questionSanitizer";
import { SoloSessions, type SoloSession } from "./soloSessions";
import { SCORING_VERSION, attemptPoints, questionPoints } from "./challengeScoring";
import type { ChallengeStart, ChallengeUnrankedReason, SoloAnswerResult, SoloQuestion } from "../../shared-types/solo";

/** Sessions solo (défis et entraînement) : une seule instance pour tout le serveur. */
export const soloSessions = new SoloSessions();

const ctxOf = (session: SoloSession): QuestionSanitizerContext => ({ roomId: session.id, forcedType: session.data.forcedType ?? "ALL" });

export async function loadQuestion(questionId: number): Promise<any> {
    const question = await QuestionModel.findOne({ question_id: questionId }).lean();
    if (!question) throw new HttpError(404, "Question introuvable.");
    return question;
}

/** La question complète, réponses comprises, une fois que le joueur a répondu. */
export function revealQuestion(question: any): unknown {
    const { safe } = stripAnswerFields(question);
    const { answer, answers, truth, intrusIndex, cash, duo } = question;
    return { ...safe, answer, answers, truth, intrusIndex, cash, duo };
}

export function toSoloQuestion(session: SoloSession, served: { index: number; servedAt: number }, question: any): SoloQuestion {
    const timed = session.durationMs !== null;
    return {
        index: served.index,
        total: session.data.total ?? null,
        question: sanitizeQuestionForBroadcast(question, ctxOf(session)),
        durationMs: session.durationMs,
        endsAt: timed ? served.servedAt + session.durationMs! : null,
        remainingMs: timed ? Math.max(0, served.servedAt + session.durationMs! - Date.now()) : null,
    };
}

/** Vérifie une réponse à la question en cours ; synchrone après le chargement, pour ne jamais compter deux réponses. */
export async function checkAnswer(session: SoloSession, given: unknown) {
    const questionId = soloSessions.currentQuestionId(session);
    const question = await loadQuestion(questionId);
    // Pendant le chargement, la question a pu expirer et une autre être servie.
    if (soloSessions.currentQuestionId(session) !== questionId) throw new HttpError(409, "Trop tard : le temps est écoulé.");
    let correct = false;
    try {
        correct = Boolean(verify(session.owner, question, enforceDccMode(question, given, ctxOf(session))));
    } catch {
        correct = false;
    }
    const { remainingMs } = soloSessions.recordAnswer(session, given, correct);
    return { question, correct, remainingMs };
}

const scoreOf = (session: SoloSession) =>
    attemptPoints(session.questionIds.length, session.answers.map((a) => ({ correct: a.correct, remainingMs: a.remainingMs, durationMs: session.durationMs ?? 0 })));

async function persist(session: SoloSession): Promise<void> {
    if (!session.data.ranked) return;
    const finished = soloSessions.isFinished(session);
    const res = await ChallengeAttempt.updateOne({ attempt_id: session.id, ...(finished ? { finishedAt: { $exists: false } } : {}) }, {
        $set: {
            answers: session.answers,
            servedIndex: session.index,
            servedAt: session.servedAt,
            ...(finished ? { finishedAt: new Date(), points: scoreOf(session), scoringVersion: SCORING_VERSION } : {}),
        },
    });
    // persist est rappelé à chaque requête une fois la série finie : seule la transition (finishedAt absent) compte.
    const userId = session.owner.startsWith("user:") ? Number(session.owner.slice(5)) : NaN;
    if (finished && res.modifiedCount && Number.isFinite(userId)) void achievementManager.increment(userId, "challenges");
}

/** Tentative classée reprise après un redémarrage du serveur : la question servie compte comme expirée. */
function restore(attempt: any, owner: string): SoloSession {
    const session = soloSessions.create(owner, attempt.questionIds, attempt.durationMs, attempt.attempt_id);
    session.answers = [...(attempt.answers ?? [])];
    const served = attempt.servedIndex ?? -1;
    if (served > session.answers.length - 1) {
        session.index = served;
        session.servedAt = attempt.servedAt ?? 0;
        session.currentDone = false;
    } else {
        session.index = session.answers.length - 1;
        session.currentDone = true;
    }
    return session;
}

export async function startChallenge(quizzId: number, owner: string, userId?: number): Promise<ChallengeStart> {
    const quizz: any = await QuizzModel.findOne({ quizz_id: quizzId }).lean();
    const isCreator = userId !== undefined && Number(quizz?.creator) === userId;
    if (!quizz || quizz.mode !== "LIST" || (quizz.challenge !== "approved" && !isCreator)) {
        throw new HttpError(404, "Ce défi n'est pas disponible.");
    }
    const questionIds: number[] = [...(quizz.questions ?? [])];
    const durationMs = Number(quizz.answerDurationMs) || 20000;
    const data = { quizzId, title: quizz.title, total: questionIds.length, forcedType: quizz.forcedType ?? "ALL", ranked: false };

    let reason: ChallengeUnrankedReason | null = userId === undefined ? "guest" : isCreator ? "creator" : quizz.challenge !== "approved" ? "notApproved" : null;
    let myPoints: number | null = null;

    if (reason === null) {
        let attempt: any = await ChallengeAttempt.findOne({ user_id: userId, quizz_id: quizzId }).lean();
        if (attempt?.finishedAt) {
            reason = "alreadyPlayed";
            myPoints = attempt.points ?? 0;
        } else {
            if (!attempt) {
                const fresh = { attempt_id: randomUUID(), user_id: userId, quizz_id: quizzId, questionIds, durationMs, answers: [] };
                try {
                    await ChallengeAttempt.create(fresh);
                    attempt = fresh;
                } catch {
                    // Deux onglets démarrent en même temps : l'index unique garde la première tentative.
                    attempt = await ChallengeAttempt.findOne({ user_id: userId, quizz_id: quizzId }).lean();
                    if (!attempt) throw new HttpError(500, "Impossible de démarrer le défi.");
                }
            }
            const session = soloSessions.peek(attempt.attempt_id) ?? restore(attempt, owner);
            session.owner = owner;
            Object.assign(session.data, data, { ranked: true });
            return { attemptId: session.id, title: quizz.title, total: session.questionIds.length, durationMs: session.durationMs ?? durationMs, ranked: true, unrankedReason: null, myPoints: null };
        }
    }

    const session = soloSessions.create(owner, questionIds, durationMs);
    Object.assign(session.data, data);
    return { attemptId: session.id, title: quizz.title, total: questionIds.length, durationMs, ranked: false, unrankedReason: reason, myPoints };
}

export async function nextQuestion(attemptId: string, owner: string): Promise<SoloQuestion | { finished: true; points: number; correct: number }> {
    const session = soloSessions.get(attemptId, owner);
    const served = soloSessions.serve(session);
    await persist(session);
    // Le nombre de bonnes réponses vient du serveur : après un rechargement, le client l'a perdu.
    if (!served) return { finished: true, points: scoreOf(session), correct: session.answers.filter((a) => a.correct).length };
    return toSoloQuestion(session, served, await loadQuestion(served.questionId));
}

export async function answerQuestion(attemptId: string, owner: string, given: unknown): Promise<SoloAnswerResult> {
    const session = soloSessions.get(attemptId, owner);
    const { question, correct, remainingMs } = await checkAnswer(session, given);
    await persist(session);
    return {
        correct,
        correctAnswer: revealQuestion(question),
        given,
        points: Math.round(questionPoints(session.questionIds.length, correct, remainingMs, session.durationMs ?? 0)),
        total: scoreOf(session),
        finished: soloSessions.isFinished(session),
    };
}
