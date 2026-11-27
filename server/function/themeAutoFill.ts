import themeManager from "./themeManager";
import { normalizeThemeTags, type ThemeAutoFillRequest, type ThemeAutoFillResponse } from "../../shared-types/autoFill";

interface ThemeCandidate {
    theme_id: number;
    title: string;
    questions: number[];
    tags?: string[];
}

/** Filtre (sélection, minimum de questions, tags) puis tire `count` thèmes au hasard. */
export function pickThemes(available: ThemeCandidate[], req: ThemeAutoFillRequest, random: () => number): ThemeAutoFillResponse {
    const wanted = normalizeThemeTags(req.wantedTags);
    const excluded = normalizeThemeTags(req.excludedTags);
    const candidates = available.filter((t) => {
        const tags = normalizeThemeTags(t.tags ?? []);
        return (
            !req.excludedIds.includes(t.theme_id) &&
            (t.questions?.length ?? 0) >= req.minQuestions &&
            (wanted.length === 0 || tags.some((tag) => wanted.includes(tag))) &&
            !tags.some((tag) => excluded.includes(tag))
        );
    });
    // Fisher-Yates
    for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const themes = candidates.slice(0, req.count).map((t) => ({
        theme_id: t.theme_id,
        title: t.title,
        questions: t.questions,
        tags: t.tags ?? [],
    }));
    return { themes, missing: Math.max(0, req.count - themes.length) };
}

/** Thèmes visibles par le créateur (les siens + publics), cf. themeManager.getAvailableThemes. */
export async function autoFillThemes(req: ThemeAutoFillRequest, userId: number): Promise<ThemeAutoFillResponse> {
    const available = ((await themeManager.getAvailableThemes(userId, req.minQuestions)) ?? []) as ThemeCandidate[];
    return pickThemes(available.map((t: any) => t.toObject?.() ?? t), req, Math.random);
}
