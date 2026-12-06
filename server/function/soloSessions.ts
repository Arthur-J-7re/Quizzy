import { randomUUID } from "node:crypto";
import { HttpError } from "../utils/errorHandler";
import { ANSWER_GRACE_MS } from "../Class/PhaseTimerEngine";

export interface SoloAnswer {
    question_id: number;
    servedAt: number;
    answeredAt: number | null; // null = pas de réponse (temps écoulé ou question passée)
    given: unknown;
    correct: boolean;
    remainingMs: number;
}

export interface SoloSession {
    id: string;
    owner: string; // « user:<id> » ou « guest:<uuid> »
    questionIds: number[];
    durationMs: number | null; // null = sans chrono (entraînement)
    index: number; // question servie, -1 avant la première
    servedAt: number;
    currentDone: boolean;
    answers: SoloAnswer[];
    lastActive: number;
    data: Record<string, any>;
}

/**
 * Parties solo en mémoire : le serveur seul sait quelle question est en
 * cours, depuis quand, et si elle a déjà reçu une réponse. Toutes les
 * vérifications sont synchrones : deux requêtes simultanées ne peuvent pas
 * répondre deux fois à la même question.
 */
export class SoloSessions {
    private readonly sessions = new Map<string, SoloSession>();

    constructor(private readonly now: () => number = Date.now) {}

    public create(owner: string, questionIds: number[], durationMs: number | null, id: string = randomUUID()): SoloSession {
        const session: SoloSession = { id, owner, questionIds, durationMs, index: -1, servedAt: 0, currentDone: true, answers: [], lastActive: this.now(), data: {} };
        this.sessions.set(id, session);
        return session;
    }

    public get(id: string, owner: string): SoloSession {
        const session = this.sessions.get(id);
        if (!session) throw new HttpError(404, "Partie introuvable ou expirée.");
        if (session.owner !== owner) throw new HttpError(403, "Cette partie n'est pas la tienne.");
        session.lastActive = this.now();
        return session;
    }

    public peek(id: string): SoloSession | undefined {
        return this.sessions.get(id);
    }

    public remove(id: string): void {
        this.sessions.delete(id);
    }

    private expired(session: SoloSession): boolean {
        return session.durationMs !== null && this.now() > session.servedAt + session.durationMs + ANSWER_GRACE_MS;
    }

    /** Question à afficher : la même tant qu'elle court, sinon la suivante (l'ancienne compte sans réponse). `null` = plus de question. */
    public serve(session: SoloSession): { index: number; questionId: number; servedAt: number } | null {
        if (session.index >= 0 && !session.currentDone) {
            if (session.durationMs !== null && !this.expired(session)) {
                return { index: session.index, questionId: session.questionIds[session.index], servedAt: session.servedAt };
            }
            session.answers.push({ question_id: session.questionIds[session.index], servedAt: session.servedAt, answeredAt: null, given: null, correct: false, remainingMs: 0 });
            session.currentDone = true;
        }
        const next = session.index + 1;
        if (next >= session.questionIds.length) return null;
        session.index = next;
        session.servedAt = this.now();
        session.currentDone = false;
        return { index: next, questionId: session.questionIds[next], servedAt: session.servedAt };
    }

    public currentQuestionId(session: SoloSession): number {
        if (session.index < 0 || session.currentDone) throw new HttpError(409, "Aucune question en attente de réponse.");
        return session.questionIds[session.index];
    }

    public recordAnswer(session: SoloSession, given: unknown, correct: boolean): { remainingMs: number } {
        const questionId = this.currentQuestionId(session);
        if (this.expired(session)) throw new HttpError(409, "Trop tard : le temps est écoulé.");
        const now = this.now();
        const remainingMs = session.durationMs === null ? 0 : session.servedAt + session.durationMs - now;
        session.answers.push({ question_id: questionId, servedAt: session.servedAt, answeredAt: now, given, correct, remainingMs });
        session.currentDone = true;
        return { remainingMs };
    }

    public isFinished(session: SoloSession): boolean {
        return session.currentDone && session.index >= session.questionIds.length - 1;
    }

    public sweep(idleMs: number): void {
        const limit = this.now() - idleMs;
        for (const [id, session] of this.sessions) if (session.lastActive < limit) this.sessions.delete(id);
    }
}
