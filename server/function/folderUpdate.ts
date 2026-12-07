/**
 * Mise à jour d'un document rangé dans un dossier (question, thème).
 * Clé absente (undefined) : le dossier ne change pas — le formulaire de
 * modification ne l'envoie pas, et la question sortait de son dossier.
 * null ou "" : retiré du dossier, par un `$unset` explicite (Mongoose ignore
 * un `$set` à undefined). Sinon : rangé dans ce dossier.
 */
export function folderUpdate(key: string, value: unknown, fields: Record<string, unknown>) {
    if (value === undefined) return { $set: fields };
    if (value === null || value === "") return { $set: fields, $unset: { [key]: "" } };
    return { $set: { ...fields, [key]: value } };
}

/** Corps de `PUT /question/folder` : ids de questions (200 au plus) et dossier cible, ou null pour « sans dossier ». */
export function parseFolderMove(body: unknown): { ids: number[]; folder_id: number | null } | null {
    const { question_ids, folder_id } = (body ?? {}) as { question_ids?: unknown; folder_id?: unknown };
    if (!Array.isArray(question_ids) || question_ids.length === 0 || question_ids.length > 200) return null;
    if (!question_ids.every((id) => Number.isInteger(id))) return null;
    if (folder_id !== null && !Number.isInteger(folder_id)) return null;
    return { ids: question_ids as number[], folder_id: folder_id as number | null };
}
