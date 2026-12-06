import { resolveDccMode, shuffledChoiceOrder, shuffledEntryOrder, shuffledPairOrder } from "./threadHelper";
import { ForcedQuestionType } from "../../shared-types/scoring";

export interface QuestionSanitizerContext {
    roomId: string;
    forcedType?: ForcedQuestionType;
}

/**
 * Retire la bonne réponse avant de diffuser la question aux joueurs.
 *
 * Extrait à l'identique de List/Points/BR/Grid/PickBan/TimerGame (les 6
 * moteurs qui la réimplémentaient mot pour mot) — cf. CODE_QUALITY.md, point
 * 1. Duel n'utilise pas cette fonction : sa version est un sous-ensemble
 * volontairement plus simple (pas de forcedType), ce n'est pas un oubli.
 */
/**
 * Champs qui donnent la réponse, retirés avant toute diffusion aux joueurs.
 * DCC : `cash` = réponses acceptées en Cash, `duo` = le leurre du Duo (la
 * réponse est donc l'autre choix) — tous deux partaient en clair.
 * Le reste (créateur, statut, stats) n'a rien à faire chez les joueurs non plus.
 */
export function stripAnswerFields(question: any): { safe: any; answer: any; duo: any } {
    const {
        answer, answers, truth, intrusIndex, cash, duo,
        creator, status, rejectionReason, reviewingBy, reviewingAt, quizz, playlist, played, succeed, report, folder_id,
        ...safe
    } = question?.toObject?.() ?? question ?? {};
    return { safe, answer, duo };
}

/**
 * Question révélée (résultat d'une manche) : la réponse complète, plus les
 * champs d'affichage que les joueurs ont vus pendant la question (ordre des
 * propositions, choix du Duo, sous-mode DCC imposé). Sans eux, l'écran de
 * révélation ne pouvait pas remontrer les cases à la même place.
 */
export function revealQuestionForBroadcast(question: any, ctx: QuestionSanitizerContext): any {
    if (!question) return question;
    const shown = sanitizeQuestionForBroadcast(question, ctx);
    return {
        ...(question.toObject?.() ?? question),
        choiceOrder: shown.choiceOrder,
        entryOrder: shown.entryOrder,
        duoChoices: shown.duoChoices,
        forcedDccMode: shown.forcedDccMode,
    };
}

export function sanitizeQuestionForBroadcast(question: any, ctx: QuestionSanitizerContext): any {
    const { safe, answer, duo } = stripAnswerFields(question);
    if (safe.mode === "DCC") {
        safe.forcedDccMode = resolveDccMode(`${ctx.roomId}:${safe.question_id}:dccmode`, ctx.forcedType);
    }
    if (safe.mode === "QCM" || safe.mode === "DCC") {
        safe.choiceOrder = shuffledChoiceOrder(`${ctx.roomId}:${safe.question_id}`);
    }
    if (safe.mode === "DCC") {
        const duoPair = shuffledPairOrder(`${ctx.roomId}:${safe.question_id}:duo`, answer, duo);
        safe.duoChoices = duoPair.map((id: number) => ({ id, value: safe.carre?.[`ans${id}`] }));
    }
    // Mode natif (quizz Coup par Coup) uniquement : hors de là, une question
    // INTRUS n'est jamais broadcast sous cette forme (cf. resolveIntrusAsQcm,
    // déjà appliqué en amont — la question arrive ici avec mode "QCM").
    if (safe.mode === "INTRUS") {
        safe.entryOrder = shuffledEntryOrder(`${ctx.roomId}:${safe.question_id}`, (safe.entries ?? []).length);
    }
    return safe;
}

/** Le serveur impose le sous-mode DCC (Carré/Cash, jamais laissé au choix du joueur). */
export function enforceDccMode(question: any, given: unknown, ctx: QuestionSanitizerContext): unknown {
    if (question?.mode !== "DCC" || !given || typeof given !== "object") return given;
    const forcedDccMode = resolveDccMode(`${ctx.roomId}:${question.question_id}:dccmode`, ctx.forcedType);
    return forcedDccMode ? { ...given, mode: forcedDccMode } : given;
}
