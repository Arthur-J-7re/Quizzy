/** Quizz « 4 à la suite » (modèle Questions pour un Champion). */
export const FOUR_IN_A_ROW_THEMES = 4;
/** Règle du chef de projet : un tour vise 4 bonnes réponses d'affilée, il faut de quoi enchaîner. */
export const FOUR_IN_A_ROW_MIN_QUESTIONS = 12;

/** Problème qui rend le quizz injouable, ou `null`. Partagé par la page, la sauvegarde et le lobby. */
export function fourInARowQuizzError(
  themes: { theme_id: number; title?: string; questions: unknown[] }[],
  mysteryThemeId: number | null | undefined,
): string | null {
  if (themes.length !== FOUR_IN_A_ROW_THEMES) return `Un quizz 4 à la suite doit avoir exactement ${FOUR_IN_A_ROW_THEMES} thèmes.`;
  const short = themes.find((t) => (t.questions?.length ?? 0) < FOUR_IN_A_ROW_MIN_QUESTIONS);
  if (short) return `Le thème « ${short.title ?? short.theme_id} » a ${short.questions?.length ?? 0} questions : il en faut au moins ${FOUR_IN_A_ROW_MIN_QUESTIONS}.`;
  if (mysteryThemeId == null || !themes.some((t) => Number(t.theme_id) === Number(mysteryThemeId))) return "Choisissez le thème mystère parmi les 4 thèmes.";
  return null;
}
