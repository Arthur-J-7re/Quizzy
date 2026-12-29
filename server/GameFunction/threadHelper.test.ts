import { describe, it, expect } from "vitest";
import { verify, resolveIntrusAsQcm } from "./threadHelper";

describe("verify", () => {
    it("INTRUS : correct quand le joueur pointe l'entrée intruse", () => {
        const question = { mode: "INTRUS", entries: ["a", "b", "c"], intrusIndex: 1 };
        expect(verify("alice", question, 1)).toBe(true);
        expect(verify("alice", question, 0)).toBe(false);
        expect(verify("alice", question, "1")).toBe(true); // donné en string par le client
    });

    it("FACE_A_FACE : réponse libre normalisée comme FREE", () => {
        const question = { mode: "FACE_A_FACE", answers: ["Émile Zola", "Zola"] };
        expect(verify("alice", question, "emile zola")).toBe(true);
        expect(verify("alice", question, "  ZOLA  ")).toBe(true);
        expect(verify("alice", question, "Balzac")).toBe(false);
    });

    it.each([
        ["L'Italie", "italie"], ["Italie", "l’Italie"], ["La Joconde", "joconde"], ["Tour Eiffel", "la tour eiffel"],
        ["Les Misérables", "Misérables"], ["Un chat", "le chat"], ["De l'eau", "eau"], ["The Beatles", "beatles"],
        ["Spider-Man", "spiderman"], ["Aujourd'hui", "aujourd’hui"], ["Cœur", "coeur"], ["Mamma Mia !", "mamma mia"],
    ])("réponse libre : « %s » accepte « %s »", (expected, given) => {
        expect(verify("alice", { mode: "FREE", answers: [expected] }, given)).toBe(true);
        expect(verify("alice", { mode: "DCC", cash: [expected] }, { mode: "CASH", value: given })).toBe(true);
    });

    it.each([
        ["Lens", "ens"], ["Laval", "val"], ["Undertaker", "dertaker"], ["Un", "le"], ["3.14", "314"], ["-5", "5"], ["C#", "C"], ["L'eau", ""], ["?", "!"],
    ])("réponse libre : « %s » refuse « %s »", (expected, given) => {
        expect(verify("alice", { mode: "FREE", answers: [expected] }, given)).toBe(false);
    });
});

describe("resolveIntrusAsQcm", () => {
    const question = {
        question_id: 42,
        mode: "INTRUS",
        title: "Quel réalisateur est bien associé à son film ?",
        qcmTitle: "Quel réalisateur n'est pas bien associé à son film ?",
        entries: [
            "Christopher Nolan – Inception",
            "Quentin Tarantino – Pulp Fiction",
            "Martin Scorsese – Taxi Driver",
            "Steven Spielberg – Jaws",
            "James Cameron – Titanic",
            "Ridley Scott – Alien",
            "Christopher Nolan – Le Parrain", // l'intrus (index 6)
        ],
        intrusIndex: 6,
    };

    it("produit une question QCM à 4 choix incluant l'intrus, avec le bon titre", () => {
        const qcm = resolveIntrusAsQcm(question, "seed-1");

        expect(qcm.mode).toBe("QCM");
        expect(qcm.title).toBe(question.qcmTitle);
        expect(Object.keys(qcm.choices).sort()).toEqual(["ans1", "ans2", "ans3", "ans4"]);

        const values = Object.values(qcm.choices);
        expect(values).toContain(question.entries[question.intrusIndex]);
        expect(new Set(values).size).toBe(4); // 4 entrées distinctes

        const answerKey = `ans${qcm.answer}`;
        expect(qcm.choices[answerKey]).toBe(question.entries[question.intrusIndex]);
    });

    it("est déterministe pour un même seed, et verify() valide la transformation", () => {
        const first = resolveIntrusAsQcm(question, "room1:42");
        const second = resolveIntrusAsQcm(question, "room1:42");
        expect(second).toEqual(first);

        expect(verify("alice", first, first.answer)).toBe(true);
        const wrongChoice = [1, 2, 3, 4].find((n) => n !== first.answer)!;
        expect(verify("alice", first, wrongChoice)).toBe(false);
    });

    it("ne garde aucune trace de la forme Intrus native (entries/intrusIndex/qcmTitle/titre point commun)", () => {
        const qcm = resolveIntrusAsQcm(question, "seed-2");
        expect(qcm).not.toHaveProperty("entries");
        expect(qcm).not.toHaveProperty("intrusIndex");
        expect(qcm).not.toHaveProperty("qcmTitle");
        expect(qcm.title).not.toBe(question.title);
    });
});
