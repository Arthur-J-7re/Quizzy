import { z } from "zod";

// Bornes reprises de client/src/component/CreateQuestion/questionDraft.ts.
// La route /question/create ne valide pas la forme du corps : c'est ici qu'on refuse une question incomplète.
const INTRUS_COUNT = 7;
const CLUE_COUNT = 4;
const MAX_TAGS = 5;

const text = (label: string) => z.string().trim().min(1, `${label} ne peut pas être vide.`);
const choice = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)], {
    error: "Une proposition se désigne par un numéro de 1 à 4.",
});
const carre = z.object({
    ans1: text("La proposition 1"),
    ans2: text("La proposition 2"),
    ans3: text("La proposition 3"),
    ans4: text("La proposition 4"),
});
const answers = (label: string) => z.array(text(label)).min(1, `Il faut au moins une réponse (${label.toLowerCase()}).`);

const base = {
    title: text("L'intitulé"),
    level: z.number().int().min(1, "La difficulté va de 1 à 10.").max(10, "La difficulté va de 1 à 10."),
    tags: z.array(text("Un tag")).min(1, "Il faut au moins un tag.").max(MAX_TAGS, `${MAX_TAGS} tags au plus.`),
};

export const questionSchema = z
    .discriminatedUnion("mode", [
        z.object({ ...base, mode: z.literal("QCM"), choices: carre, answer: choice }),
        z.object({ ...base, mode: z.literal("DCC"), carre, answer: choice, duo: choice, cash: answers("Réponse Cash") }),
        z.object({ ...base, mode: z.literal("FREE"), answers: answers("Réponse acceptée") }),
        z.object({ ...base, mode: z.literal("VF"), truth: z.boolean() }),
        z.object({
            ...base,
            mode: z.literal("INTRUS"),
            entries: z.array(text("Une entrée")).length(INTRUS_COUNT, `Il faut exactement ${INTRUS_COUNT} entrées.`),
            intrusIndex: z.number().int().min(0).max(INTRUS_COUNT - 1, `L'intrus est un index de 0 à ${INTRUS_COUNT - 1}.`),
            qcmTitle: text("L'intitulé en QCM"),
        }),
        z.object({
            ...base,
            mode: z.literal("FACE_A_FACE"),
            clues: z.array(text("Un indice")).length(CLUE_COUNT, `Il faut exactement ${CLUE_COUNT} indices.`),
            answers: answers("Réponse acceptée"),
        }),
    ])
    .superRefine((q, ctx) => {
        if (q.mode === "DCC" && q.duo === q.answer) {
            ctx.addIssue({ code: "custom", path: ["duo"], message: "Le leurre du Duo doit être une mauvaise proposition." });
        }
    });

export type QuestionInput = z.infer<typeof questionSchema>;

/** Un problème par ligne, préfixé du chemin du champ (ex. « choices.ans3 : … »). */
export function formatIssues(error: z.ZodError): string {
    return error.issues.map((i) => (i.path.length ? `${i.path.join(".")} : ${i.message}` : i.message)).join("\n");
}
