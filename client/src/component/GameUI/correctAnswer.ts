import type { Question } from "shared-types";

/**
 * Bonne réponse d'une question révélée, en texte lisible (montrée à tous
 * après résolution). Chaîne vide si la question n'en porte pas (payload
 * encore masqué, mode inconnu).
 */
export function correctAnswerText(question: Question | null | undefined): string {
    if (!question) return "";
    const q = question as Question & Record<string, unknown>;
    switch (question.mode) {
        case "QCM": {
            const idx = Number(q.answer);
            return (q.choices as Record<string, string> | undefined)?.[`ans${idx}`] ?? "";
        }
        case "VF":
            return typeof q.truth === "boolean" ? (q.truth ? "Vrai" : "Faux") : "";
        case "FREE":
        case "FACE_A_FACE":
            return Array.isArray(q.answers) ? String(q.answers[0] ?? "") : "";
        case "DCC": {
            const idx = Number(q.answer);
            const carre = (q.carre as Record<string, string> | undefined)?.[`ans${idx}`];
            return carre ?? (Array.isArray(q.cash) ? String(q.cash[0] ?? "") : "");
        }
        case "INTRUS":
            return Array.isArray(q.entries) && typeof q.intrusIndex === "number" ? String(q.entries[q.intrusIndex] ?? "") : "";
        default:
            return "";
    }
}
