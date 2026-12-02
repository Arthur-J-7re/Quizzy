import { toast } from "../../fx/toast";

/** Vérifications communes aux formulaires de question : chaque validateXxx l'appelle en premier puis enchaîne ses propres règles. */
export default function validateBase(title: string, tags: string[]): boolean {
    if (!title.trim()) {
        toast.warning("Il faut un intitulé à la question !");
        return false;
    }

    if (tags.length === 0) {
        toast.warning("Renseignez au moins une catégorie pour la question.");
        return false;
    }

    return true;
}
