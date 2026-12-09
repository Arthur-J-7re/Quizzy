import makeRequest from "../../tools/requestScheme";
import { toast } from "../../fx/toast";

export interface QuestionAttachOptions {
    /** Thèmes existants (du créateur) auxquels rattacher la question créée. */
    themeIds?: number[];
    /** Quizz lists existantes (du créateur) auxquelles rattacher la question créée. */
    quizzListIds?: number[];
    /** Dossier (du créateur) où ranger la question créée. */
    folder_id?: number;
    /** "Créer et publier" : demande de publication enchaînée à la création. */
    publish?: boolean;
}

/**
 * Enregistrement d'une question (QuestionCreationForm) : `question_id === 0` => création, sinon mise à jour.
 * `attach` n'a de sens qu'à la création (la question doit exister avant d'être rattachée ou publiée) :
 * ignoré côté serveur sur la branche update, jamais transmis dans son payload ici non plus.
 */
export default async function submitQuestion(
    question_id: number,
    data: object,
    endTask: () => void,
    attach?: QuestionAttachOptions
): Promise<void> {
    const response = question_id === 0
        ? await makeRequest("/question/create", "POST", { ...data, ...attach })
        : await makeRequest("/question/update", "PUT", { data, question_id });
    if (response.success) {
        if (question_id !== 0) toast.success("Question mise à jour");
        else if (attach?.publish) toast.success("Question créée et envoyée en validation !", { celebrate: true });
        else toast.success("Question créée !", { celebrate: true });
        endTask();
    } else {
        toast.error(response.message ?? "La sauvegarde de la question a échoué.");
    }
}
