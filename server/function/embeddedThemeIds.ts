interface ThemeRef {
    theme_id: number;
    title: string;
    questions: number[];
}

interface QuizzThemes<T extends ThemeRef> {
    themes: T[];
    mysteryThemeId?: number;
}

const sameQuestions = (a: number[], b: number[]) =>
    a.length === b.length && [...a].sort((x, y) => x - y).every((id, i) => id === [...b].sort((x, y) => x - y)[i]);

/**
 * Ancien bug : le plugin d'auto-incrément de ThemeSchema renumérotait chaque
 * copie de thème embarquée dans un quizz. Retrouve, pour chaque copie, son
 * thème de bibliothèque (même titre ; à titres égaux, mêmes questions) et lui
 * rend son id ; le thème mystère suit. Une copie sans correspondance sûre
 * garde son id. Renvoie null s'il n'y a rien à changer, ou si le résultat
 * mettrait deux fois le même id dans le quizz.
 */
export function remapEmbeddedThemes<T extends ThemeRef>(
    quizz: QuizzThemes<T>,
    library: ThemeRef[]
): { themes: T[]; mysteryThemeId?: number } | null {
    const oldToNew = new Map<number, number>();
    const themes = quizz.themes.map((t) => {
        if (library.some((l) => l.theme_id === t.theme_id && l.title === t.title)) return t;
        const byTitle = library.filter((l) => l.title === t.title);
        const match = byTitle.length === 1 ? byTitle[0] : byTitle.find((l) => sameQuestions(l.questions, t.questions ?? []));
        if (!match) return t;
        oldToNew.set(t.theme_id, match.theme_id);
        return { ...t, theme_id: match.theme_id };
    });
    if (oldToNew.size === 0) return null;
    if (new Set(themes.map((t) => t.theme_id)).size !== themes.length) return null;
    const mysteryThemeId = quizz.mysteryThemeId === undefined ? undefined : oldToNew.get(quizz.mysteryThemeId) ?? quizz.mysteryThemeId;
    return { themes, mysteryThemeId };
}
