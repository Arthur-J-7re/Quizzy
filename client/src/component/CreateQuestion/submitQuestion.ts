import makeRequest from "../../tools/requestScheme";

export interface QuestionAttachOptions {
    /** Thèmes existants (du créateur) auxquels rattacher la question créée. */
    themeIds?: number[];
    /** Quizz lists existantes (du créateur) auxquelles rattacher la question créée. */
    quizzListIds?: number[];
    /** "Créer et publier" : demande de publication enchaînée à la création. */
    publish?: boolean;
}

/**
 * Create/update dispatch partagé par les 4 formulaires : `question_id === 0` => création, sinon mise à jour.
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
        endTask();
    }
}
