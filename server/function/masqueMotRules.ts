import { normalizeText } from "../GameFunction/threadHelper";

export function masqueMotPoints(shown: number, correct: boolean): number {
    return correct ? 100 - 10 * shown : 0;
}

/** Réponses acceptées quand on les tape : le texte de la bonne proposition pour un QCM ou un carré de DCC. */
export function acceptedAnswers(question: any): string[] {
    const list: unknown[] =
        question?.mode === "QCM" ? [question.choices?.[`ans${question.answer}`]]
        : question?.mode === "FREE" ? (question.answers ?? [])
        : question?.mode === "DCC" ? [...(question.cash ?? []), question.carre?.[`ans${question.answer}`]]
        : [];
    return list.map((a) => String(a ?? "").trim()).filter(Boolean);
}

export function isMasqueMotCorrect(question: any, typed: unknown): boolean {
    const given = normalizeText(String(typed ?? ""));
    if (!given) return false;
    return acceptedAnswers(question).some((a) => normalizeText(a) === given);
}
