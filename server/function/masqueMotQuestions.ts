import { QuestionModel } from "../Collection/questions";
import { MASQUE_MOT_SLOTS, splitQuestionWords } from "../../shared-types/masqueMot";
import tagManager from "./tagManager";

export interface MasqueMotRound {
    question: any;
    words: string[];
    theme: string | null;
}

/** Questions courtes (≤ 10 mots), sans Vrai/Faux : `null` s'il n'y en a pas `count`. */
export async function drawMasqueMotRounds(count: number): Promise<MasqueMotRound[] | null> {
    // shortcut: charge toutes les questions éligibles en mémoire, à passer en $sample + filtre Mongo au-delà de quelques milliers de questions
    const all: any[] = await QuestionModel.find({ status: "approved", mode: { $in: ["QCM", "FREE", "DCC"] } }).lean();
    const eligible = all
        .map((question) => ({ question, words: splitQuestionWords(question.title) }))
        .filter(({ words }) => words.length > 0 && words.length <= MASQUE_MOT_SLOTS);
    if (eligible.length < count) return null;
    for (let i = eligible.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
    }
    const chosen = eligible.slice(0, count);
    const firstTags = chosen.map(({ question }) => Number(question.tags?.[0])).filter(Number.isFinite);
    const names = await tagManager.getNameMapForIds(firstTags);
    return chosen.map(({ question, words }) => ({ question, words, theme: names.get(Number(question.tags?.[0])) ?? null }));
}
