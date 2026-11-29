/** Champs propres à l'objet d'origine, jamais repris par une copie. */
const ORIGIN_FIELDS = ["_id", "__v", "__t", "creator", "createdAt", "updatedAt", "played", "best_players", "status", "rejectionReason", "reviewedBy", "publicationRequested"];

/**
 * Copie d'une question / d'un quizz / d'un thème / d'une émission, à ouvrir
 * dans la page de création : même contenu, sans identifiant ni créateur, et
 * privée — la copie ne reprend pas la publication de l'objet d'origine.
 */
export function duplicateForCreation<T extends Record<string, any>>(obj: T, idKey: string): Record<string, any> {
  const copy: Record<string, any> = { ...obj };
  for (const key of [idKey, ...ORIGIN_FIELDS]) delete copy[key];
  copy.private = true;
  if (typeof obj.title === "string") copy.title = `${obj.title} (copie)`;
  return copy;
}

/** Clé de `location.state` qui porte la copie vers la page de création. */
export const DUPLICATE_STATE_KEY = "duplicate";
