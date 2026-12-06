import type { QuestionInput } from "./questionSchema.ts";

export interface QuizzyApiConfig {
    baseUrl: string;
    username: string;
    password: string;
    fetch?: typeof fetch;
}

export interface FoundQuestion {
    question_id: number;
    title: string;
    mode: string;
    status: string;
}

async function readJson(res: Response): Promise<any> {
    try {
        return await res.json();
    } catch {
        return undefined;
    }
}

export function createQuizzyApi(cfg: QuizzyApiConfig) {
    const doFetch = cfg.fetch ?? fetch;
    const base = cfg.baseUrl.replace(/\/+$/, "");
    let token: string | undefined;

    // Une seule tentative : le serveur bloque après 10 échecs de connexion en 15 min.
    async function login(): Promise<string> {
        const res = await doFetch(`${base}/login`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ loginData: { username: cfg.username, password: cfg.password } }),
        });
        const body = await readJson(res);
        if (!res.ok || !body?.success || !body?.data?.token) {
            throw new Error(`Connexion à Quizzy refusée (HTTP ${res.status}) : vérifie QUIZZY_USERNAME et QUIZZY_PASSWORD.`);
        }
        return body.data.token;
    }

    async function request(path: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
        const send = async () => {
            token ??= await login();
            return doFetch(`${base}${path}`, {
                method: init.method ?? "GET",
                headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
                body: init.body === undefined ? undefined : JSON.stringify(init.body),
            });
        };
        let res = await send();
        if (res.status === 401) {
            // Jeton expiré (7 jours) : une reconnexion, puis l'appel est rejoué une seule fois.
            token = undefined;
            res = await send();
        }
        const body = await readJson(res);
        if (!res.ok) throw new Error(body?.message ?? `Erreur HTTP ${res.status}`);
        return body;
    }

    return {
        async listTags(): Promise<string[]> {
            const tags: { name: string }[] = await request("/tag");
            return tags.map((t) => t.name);
        },

        async searchQuestions(texte: string): Promise<FoundQuestion[]> {
            const qs = new URLSearchParams({ search: texte, scope: "all", limit: "10" });
            const { items }: { items: FoundQuestion[] } = await request(`/question/search?${qs}`);
            return items.map(({ question_id, title, mode, status }) => ({ question_id, title, mode, status }));
        },

        async createQuestion(q: QuestionInput): Promise<number> {
            const body = await request("/question/create", { method: "POST", body: q });
            if (!body?.success) throw new Error(body?.message ?? "La création de la question a échoué.");
            return Number(body.question_id);
        },
    };
}

export type QuizzyApi = ReturnType<typeof createQuizzyApi>;
