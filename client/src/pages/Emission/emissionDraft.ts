import type { Step } from "../../tools/type/Step";

/**
 * Brouillon de l'éditeur d'émission, gardé le temps d'aller créer ou modifier un quizz.
 * L'éditeur ne peut pas toujours enregistrer avant de partir (une étape sans quizz est refusée) :
 * sans ça, la redirection perdait toute l'émission en cours.
 */
export interface EmissionDraftState {
    title: string;
    isPrivate: boolean;
    numberOfPlayers: number;
    teams: boolean;
    playerThemeEnabled: boolean;
    hostModeEnabled: boolean;
    steps: Step[];
    blueprintId: string;
    blueprintLockedCount: number;
}

export interface EmissionDraft {
    /** Adresse de l'éditeur : le brouillon d'une autre émission ne s'applique pas. */
    path: string;
    savedAt: number;
    state: EmissionDraftState;
    stepIndex: number;
    /** Mode du quizz à créer, ou `null` pour une modification (le quizz est déjà choisi). */
    quizzMode: string | null;
    /** Position dans l'historique au départ : seul le retour arrière vers cette entrée restaure le brouillon
     *  (pas une nouvelle visite de la même adresse, ex. « Dupliquer » ou le menu Créer). */
    historyIdx: number | null;
    /** Plus grand id connu au départ : le quizz créé entre-temps a un id plus grand (séquence globale). */
    maxQuizzIdBefore: number;
}

const KEY = "quizzy:emissionDraft";
const MAX_AGE_MS = 60 * 60 * 1000;

export function saveEmissionDraft(draft: EmissionDraft): void {
    try { sessionStorage.setItem(KEY, JSON.stringify(draft)); } catch { /* stockage plein ou interdit : on part sans brouillon */ }
}

/** Brouillon de cet éditeur s'il existe et date de moins d'une heure (un brouillon périmé est effacé). */
/** Index de l'entrée courante, posé par react-router dans `history.state`. */
export function currentHistoryIdx(): number | null {
    const idx = (window.history.state as { idx?: unknown } | null)?.idx;
    return typeof idx === "number" ? idx : null;
}

export function readEmissionDraft(path: string): EmissionDraft | null {
    try {
        const raw = sessionStorage.getItem(KEY);
        if (!raw) return null;
        const draft = JSON.parse(raw) as EmissionDraft;
        if (Date.now() - draft.savedAt > MAX_AGE_MS) { sessionStorage.removeItem(KEY); return null; }
        return draft.path === path && draft.historyIdx === currentHistoryIdx() ? draft : null;
    } catch {
        return null;
    }
}

export function clearEmissionDraft(): void {
    try { sessionStorage.removeItem(KEY); } catch { /* rien à effacer */ }
}

/** Quizz créé pendant l'absence : le plus récent du bon mode, à moi, plus récent que le départ. */
export function pickCreatedQuizz<Q extends { quizz_id: number; mode: string; creator?: unknown }>(
    quizzList: Q[], draft: EmissionDraft, userId: number,
): Q | null {
    // Liste pas encore chargée au départ : impossible de distinguer un quizz neuf d'un ancien.
    if (!draft.quizzMode || draft.maxQuizzIdBefore <= 0) return null;
    const created = quizzList.filter((q) => q.mode === draft.quizzMode && Number(q.creator) === userId && q.quizz_id > draft.maxQuizzIdBefore);
    return created.reduce<Q | null>((best, q) => (!best || q.quizz_id > best.quizz_id ? q : best), null);
}
