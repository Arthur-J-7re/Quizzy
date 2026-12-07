/**
 * Le quizz « Big Bucket » (nom sans droits) devient « Cinq Étages » : même
 * liste de thèmes, plus de largeur/hauteur (5 barreaux fixes). Renvoie la
 * mise à jour Mongo d'un document, ou null s'il est déjà converti.
 */
export function convertBigBucket(doc: Record<string, unknown>): { set: { mode: "CINQETAGES"; __t: "CINQETAGES" }; unset: { width: ""; height: "" } } | null {
    if (doc.mode !== "BIGBUCKET") return null;
    return { set: { mode: "CINQETAGES", __t: "CINQETAGES" }, unset: { width: "", height: "" } };
}
