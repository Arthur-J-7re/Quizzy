/**
 * Brouillon d'une question en cours de création ou de modification : un seul
 * état pour les 6 formats. Les champs communs à plusieurs formats sont
 * partagés : changer de format en cours de route garde ce qui a été saisi
 * (propositions QCM ↔ DCC, réponses acceptées Libre ↔ Cash ↔ Face à face).
 */
import { FORCED_TYPE_ALLOWED_MODES, type ForcedQuestionType } from "shared-types";

export type QuestionMode = "QCM" | "FREE" | "DCC" | "VF" | "INTRUS" | "FACE_A_FACE";

export type Carre = { ans1: string; ans2: string; ans3: string; ans4: string };
export type ChoiceIndex = 1 | 2 | 3 | 4;

export const CHOICES: ChoiceIndex[] = [1, 2, 3, 4];
export const CHOICE_LETTERS = ["A", "B", "C", "D"] as const;
export const INTRUS_COUNT = 7;
export const CLUE_COUNT = 4;
export const MAX_TAGS = 5;

export interface QuestionDraft {
    mode: QuestionMode;
    title: string;
    level: number;
    tags: string[];
    /** QCM et Carré du DCC. */
    carre: Carre;
    /** Bonne proposition (QCM, DCC). */
    answer: ChoiceIndex;
    /** DCC : la fausse proposition montrée avec la bonne en Duo. */
    duo: ChoiceIndex;
    /** Réponses acceptées : Libre, Cash du DCC, Face à face. */
    answers: string[];
    truth: boolean;
    entries: string[];
    intrusIndex: number;
    /** Intrus : intitulé inversé quand la question est tirée comme un QCM. */
    qcmTitle: string;
    clues: string[];
}

const EMPTY_CARRE: Carre = { ans1: "", ans2: "", ans3: "", ans4: "" };

const asChoice = (n: unknown, fallback: ChoiceIndex): ChoiceIndex =>
    n === 1 || n === 2 || n === 3 || n === 4 ? n : fallback;

const padded = (list: unknown, size: number): string[] => {
    const src = Array.isArray(list) ? list.map((v) => String(v ?? "")) : [];
    return Array.from({ length: size }, (_, i) => src[i] ?? "");
};

/** Question telle que renvoyée par le serveur (ou copiée par « Dupliquer »). */
export interface QuestionSeed {
    question_id?: number;
    status?: string;
    rejectionReason?: string;
    mode?: string;
    title?: string;
    level?: number;
    tags?: string[];
    carre?: Partial<Carre>;
    choices?: Partial<Carre>;
    answer?: number;
    duo?: number;
    cash?: string[];
    answers?: string[];
    truth?: boolean;
    entries?: string[];
    intrusIndex?: number;
    qcmTitle?: string;
    clues?: string[];
}

/** Brouillon de départ : question modifiée, copie de « Dupliquer », ou vide. */
export function draftFromSeed(seed: QuestionSeed | null | undefined): QuestionDraft {
    const answer = asChoice(Number(seed?.answer), 1);
    let duo = asChoice(Number(seed?.duo), 2);
    if (duo === answer) duo = answer === 1 ? 2 : 1;
    return {
        mode: (seed?.mode as QuestionMode) || "QCM",
        title: seed?.title || "",
        level: Number(seed?.level) || 1,
        tags: Array.isArray(seed?.tags) ? seed.tags : [],
        carre: { ...EMPTY_CARRE, ...(seed?.carre || seed?.choices || {}) },
        answer,
        duo,
        answers: seed?.cash || seed?.answers || [],
        // Jamais `undefined` : le serveur attend un booléen.
        truth: Boolean(seed?.truth),
        entries: padded(seed?.entries, INTRUS_COUNT),
        intrusIndex: Number.isInteger(seed?.intrusIndex) ? Number(seed?.intrusIndex) : 0,
        qcmTitle: seed?.qcmTitle || "",
        clues: padded(seed?.clues, CLUE_COUNT),
    };
}

/** Corps envoyé au serveur, avec les mêmes clés qu'avant la refonte du formulaire. */
export function buildPayload(d: QuestionDraft, creator: number): Record<string, unknown> {
    const base = { creator, mode: d.mode, title: d.title.trim(), level: d.level, tags: d.tags };
    switch (d.mode) {
        case "QCM":
            return { ...base, choices: d.carre, answer: d.answer };
        case "DCC":
            return { ...base, carre: d.carre, duo: d.duo, answer: d.answer, cash: d.answers };
        case "FREE":
            return { ...base, answers: d.answers };
        case "VF":
            return { ...base, truth: d.truth };
        case "INTRUS":
            return { ...base, entries: d.entries, intrusIndex: d.intrusIndex, qcmTitle: d.qcmTitle };
        case "FACE_A_FACE":
            return { ...base, clues: d.clues, answers: d.answers };
    }
}

export interface CheckItem {
    label: string;
    ok: boolean;
}

const filled = (s: string) => s.trim() !== "";

/** Ce qu'il faut pour enregistrer, dans l'ordre du formulaire (même règles qu'avant). */
export function draftChecklist(d: QuestionDraft): CheckItem[] {
    const items: CheckItem[] = [
        { label: d.mode === "FACE_A_FACE" ? "Un nom interne" : "Un intitulé", ok: filled(d.title) },
    ];
    const carreOk = CHOICES.every((n) => filled(d.carre[`ans${n}` as keyof Carre]));
    const answersOk = d.answers.length > 0 && d.answers.every(filled);
    switch (d.mode) {
        case "QCM":
            items.push({ label: "Les 4 propositions", ok: carreOk });
            break;
        case "DCC":
            items.push({ label: "Les 4 propositions du Carré", ok: carreOk });
            items.push({ label: "Au moins une réponse Cash", ok: answersOk });
            break;
        case "FREE":
            items.push({ label: "Au moins une réponse acceptée", ok: answersOk });
            break;
        case "VF":
            break;
        case "INTRUS":
            items.push({ label: "L'intitulé en QCM", ok: filled(d.qcmTitle) });
            items.push({ label: `Les ${INTRUS_COUNT} entrées`, ok: d.entries.every(filled) });
            break;
        case "FACE_A_FACE":
            items.push({ label: `Les ${CLUE_COUNT} indices`, ok: d.clues.every(filled) });
            items.push({ label: "Au moins une réponse acceptée", ok: answersOk });
            break;
    }
    items.push({ label: "Au moins un tag", ok: d.tags.length > 0 });
    return items;
}

/**
 * Formats proposés à la création d'une question pour un quizz au type imposé (`forcedType`) :
 * « ALL » ⇒ QCM, libre, DCC et Vrai/Faux.
 */
export function modesForForcedType(forcedType?: string): QuestionMode[] {
    // Mêmes listes que filterQuestionsByForcedType côté serveur : un autre format serait écarté en partie.
    return (FORCED_TYPE_ALLOWED_MODES[(forcedType ?? "ALL") as ForcedQuestionType] ?? FORCED_TYPE_ALLOWED_MODES.ALL) as QuestionMode[];
}

/** Formats jouables en Conquête (l'intrus y est servi en QCM). */
export const CONQUETE_MODES: QuestionMode[] = ["QCM", "FREE", "DCC", "VF", "INTRUS"];
