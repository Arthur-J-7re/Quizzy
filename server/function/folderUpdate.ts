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

/** Corps de `PUT /question/folder` ou `/theme/folder` : ids (200 au plus) et dossier cible, ou null pour « sans dossier ». */
export function parseFolderMove(body: unknown, idsKey: "question_ids" | "theme_ids" = "question_ids"): { ids: number[]; folder_id: number | null } | null {
    const raw = (body ?? {}) as Record<string, unknown>;
    const question_ids = raw[idsKey];
    const folder_id = raw.folder_id;
    if (!Array.isArray(question_ids) || question_ids.length === 0 || question_ids.length > 200) return null;
    if (!question_ids.every((id) => Number.isInteger(id))) return null;
    if (folder_id !== null && !Number.isInteger(folder_id)) return null;
    return { ids: question_ids as number[], folder_id: folder_id as number | null };
}

export type FolderKind = "question" | "theme";

/** Les dossiers créés avant les thèmes n'ont pas de type : ce sont des dossiers de questions. */
export function parseFolderKind(raw: unknown): FolderKind {
    return raw === "theme" ? "theme" : "question";
}

export function folderKindFilter(kind: FolderKind) {
    return kind === "theme" ? { kind: "theme" } : { kind: { $ne: "theme" } };
}
