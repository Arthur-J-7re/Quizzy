import { describe, expect, it } from "vitest";
import { createQuizzyApi } from "./quizzyApi.ts";
import type { QuestionInput } from "./questionSchema.ts";

type Reply = { status: number; body: unknown };
interface Call { url: string; method: string; auth: string | null; body: unknown }

/** Faux fetch : rejoue les réponses dans l'ordre et note chaque appel. */
function fakeFetch(replies: Reply[]) {
    const calls: Call[] = [];
    const fetch = (async (url: string, init: RequestInit = {}) => {
        const headers = new Headers(init.headers);
        calls.push({
            url,
            method: init.method ?? "GET",
            auth: headers.get("authorization"),
            body: init.body ? JSON.parse(String(init.body)) : undefined,
        });
        const r = replies.shift();
        if (!r) throw new Error(`appel inattendu : ${url}`);
        return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
    }) as typeof globalThis.fetch;
    return { fetch, calls };
}

const login = (token: string): Reply => ({ status: 200, body: { success: true, data: { token } } });
const api = (replies: Reply[], baseUrl = "http://x/api") => {
    const f = fakeFetch(replies);
    return { ...f, api: createQuizzyApi({ baseUrl, username: "arthur", password: "secret", fetch: f.fetch }) };
};
const tags = { status: 200, body: [{ tag_id: 1, name: "géographie", questionCount: 3 }] };

describe("createQuizzyApi", () => {
    it("se connecte au premier appel seulement", async () => {
        const { api: a, calls } = api([login("T1"), tags, tags]);
        expect(await a.listTags()).toEqual(["géographie"]);
        await a.listTags();
        expect(calls.map((c) => c.url)).toEqual(["http://x/api/login", "http://x/api/tag", "http://x/api/tag"]);
        expect(calls[0].body).toEqual({ loginData: { username: "arthur", password: "secret" } });
        expect(calls[1].auth).toBe("Bearer T1");
    });

    it("se reconnecte une fois sur 401 et rejoue l'appel", async () => {
        const { api: a, calls } = api([login("T1"), { status: 401, body: {} }, login("T2"), tags]);
        expect(await a.listTags()).toEqual(["géographie"]);
        expect(calls[3].auth).toBe("Bearer T2");
    });

    it("abandonne sur un second 401, sans 3e connexion", async () => {
        const { api: a, calls } = api([login("T1"), { status: 401, body: {} }, login("T2"), { status: 401, body: {} }]);
        await expect(a.listTags()).rejects.toThrow();
        expect(calls.filter((c) => c.url.endsWith("/login"))).toHaveLength(2);
    });

    it("signale des identifiants refusés sans réessayer", async () => {
        const { api: a, calls } = api([{ status: 401, body: { success: false } }]);
        await expect(a.listTags()).rejects.toThrow("Connexion à Quizzy refusée");
        expect(calls).toHaveLength(1);
    });

    it("remonte le message du serveur quand la création échoue", async () => {
        const { api: a } = api([login("T1"), { status: 400, body: { message: "Mode de question inconnu." } }]);
        await expect(a.createQuestion({ mode: "VF", title: "Q", level: 1, tags: ["t"], truth: true })).rejects.toThrow(
            "Mode de question inconnu.",
        );
    });

    it("ignore le / final de l'adresse de l'API", async () => {
        const { api: a, calls } = api([login("T1"), tags], "http://x/api/");
        await a.listTags();
        expect(calls[0].url).toBe("http://x/api/login");
    });

    it("envoie la question telle quelle, sans publication, et renvoie son id", async () => {
        const q: QuestionInput = { mode: "FREE", title: "Q ?", level: 2, tags: ["géo"], answers: ["Paris"] };
        const { api: a, calls } = api([login("T1"), { status: 201, body: { success: true, question_id: 42 } }]);
        expect(await a.createQuestion(q)).toBe(42);
        expect(calls[1]).toMatchObject({ url: "http://x/api/question/create", method: "POST", body: q });
    });

    it("cherche en encodant le texte et ne garde que l'essentiel", async () => {
        const item = { question_id: 7, title: "Paris ?", mode: "QCM", status: "approved", creator: 1, choices: {} };
        const { api: a, calls } = api([login("T1"), { status: 200, body: { items: [item], total: 1 } }]);
        expect(await a.searchQuestions("Paris & co")).toEqual([
            { question_id: 7, title: "Paris ?", mode: "QCM", status: "approved" },
        ]);
        expect(calls[1].url).toBe("http://x/api/question/search?search=Paris+%26+co&scope=all&limit=10");
    });
});
