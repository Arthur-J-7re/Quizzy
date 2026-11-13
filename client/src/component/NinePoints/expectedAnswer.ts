import type { Question } from "shared-types";

/** Réponse attendue lisible : FREE (`answers`) ou DCC jouée en Cash (`cash`). */
export function expectedAnswer(question: Question | undefined): string {
    if (!question) return "";
    if ("answers" in question && Array.isArray(question.answers)) return question.answers.join(" / ");
    if ("cash" in question && Array.isArray(question.cash)) return question.cash.join(" / ");
    return "";
}
