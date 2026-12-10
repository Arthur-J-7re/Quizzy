import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { formatIssues, questionSchema } from "./questionSchema.ts";
import { createQuizzyApi } from "./quizzyApi.ts";

const env = (name: string): string => {
    const value = process.env[name];
    if (!value) {
        // stderr : stdout est réservé au protocole MCP.
        console.error(`Variable ${name} manquante (copier mcp/.env.example en mcp/.env).`);
        process.exit(1);
    }
    return value;
};

const api = createQuizzyApi({
    baseUrl: env("QUIZZY_API_URL"),
    username: env("QUIZZY_USERNAME"),
    password: env("QUIZZY_PASSWORD"),
});

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });
const guard = async (run: () => Promise<ReturnType<typeof ok>>) => {
    try {
        return await run();
    } catch (err) {
        return fail(err instanceof Error ? err.message : String(err));
    }
};

const server = new McpServer({ name: "quizzy", version: "1.0.0" });

server.registerTool(
    "lister_tags",
    {
        description: "Liste les noms des tags existants sur Quizzy (les plus utilisés d'abord). À appeler avant d'extraire des questions, pour réutiliser ces tags plutôt qu'en inventer.",
    },
    () => guard(async () => ok(await api.listTags())),
);

server.registerTool(
    "chercher_questions",
    {
        description: "Cherche jusqu'à 10 questions existantes (les siennes et les publiques) dont l'intitulé contient le texte : sert à signaler les doublons probables avant de créer.",
        inputSchema: { texte: z.string().min(1).describe("Mot ou morceau d'intitulé à chercher.") },
    },
    ({ texte }) => guard(async () => ok(await api.searchQuestions(texte))),
);

server.registerTool(
    "creer_question",
    {
        description: [
            "Crée une question sur Quizzy, en statut privé (l'utilisateur la relit dans « Mes créations »).",
            "Avant de créer, montre à l'utilisateur la liste des questions extraites et attends sa validation. Appelle chercher_questions pour signaler les doublons probables.",
            "Champs communs : mode, title (intitulé), level (difficulté 1 à 10), tags (1 à 5 noms, réutiliser ceux de lister_tags).",
            "Selon mode :",
            "- QCM : choices { ans1, ans2, ans3, ans4 } (4 propositions), answer (numéro 1-4 de la bonne).",
            "- DCC (Duo/Carré/Cash) : carre { ans1..ans4 }, answer (1-4, la bonne), duo (1-4, le leurre montré avec la bonne en Duo, différent de answer), cash (réponses acceptées en saisie libre, au moins une).",
            "- FREE (réponse libre) : answers (réponses acceptées, au moins une ; variantes d'orthographe bienvenues).",
            "- VF (vrai/faux) : truth (true si l'affirmation de title est vraie).",
            "- INTRUS : entries (exactement 7 éléments), intrusIndex (0-6, l'intrus), qcmTitle (intitulé quand la question est tirée comme un QCM, ex. « Lequel n'est pas … ? »).",
            "- FACE_A_FACE : title (nom interne), clues (exactement 4 indices, du plus dur au plus facile), answers (au moins une).",
        ].join("\n"),
        inputSchema: { question: z.record(z.string(), z.unknown()).describe("La question, au format décrit ci-dessus.") },
    },
    // Validé ici plutôt que par le SDK : Claude reçoit la liste exacte des champs à corriger.
    ({ question }) =>
        guard(async () => {
            const parsed = questionSchema.safeParse(question);
            if (!parsed.success) return fail(`Question refusée avant envoi :\n${formatIssues(parsed.error)}`);
            return ok({ question_id: await api.createQuestion(parsed.data) });
        }),
);

await server.connect(new StdioServerTransport());
