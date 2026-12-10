import { describe, it, expect } from "vitest";
import { addPlayer, joinTeam, removePlayer, setTeamCount, shuffleTeams, teamsFromLobby } from "./lobbyTeams";
import { sanitizeTeamDraft, teamStepError, type LobbyTeams } from "../../shared-types/teams";

const NONE: LobbyTeams = { count: 0, assignments: {} };
const sizes = (l: LobbyTeams) => {
    const out = Array(l.count).fill(0);
    for (const i of Object.values(l.assignments)) out[i]++;
    return out;
};

describe("répartition des équipes du lobby", () => {
    it("passer de 0 à 2 équipes place tout le monde, équilibré", () => {
        const l = setTeamCount(NONE, 2, ["a", "b", "c"]);
        expect(l.count).toBe(2);
        expect(Object.keys(l.assignments).sort()).toEqual(["a", "b", "c"]);
        expect(sizes(l).sort()).toEqual([1, 2]);
    });

    it("passer de 4 à 2 équipes replace les membres des équipes supprimées sans perte", () => {
        const four: LobbyTeams = { count: 4, assignments: { a: 0, b: 1, c: 2, d: 3 } };
        const l = setTeamCount(four, 2, ["a", "b", "c", "d"]);
        expect(Object.keys(l.assignments).sort()).toEqual(["a", "b", "c", "d"]);
        expect(sizes(l)).toEqual([2, 2]);
        expect(l.assignments.a).toBe(0);
        expect(l.assignments.b).toBe(1);
    });

    it("borne le nombre d'équipes entre 2 et 4, 0 désactive", () => {
        expect(setTeamCount(NONE, 7, ["a"]).count).toBe(4);
        expect(setTeamCount(NONE, 1, ["a"]).count).toBe(2);
        const off = setTeamCount({ count: 2, assignments: { a: 0 } }, 0, ["a"]);
        expect(off).toEqual(NONE);
    });

    it("un nouveau venu va dans l'équipe la moins nombreuse, un partant est retiré", () => {
        const l = addPlayer({ count: 3, assignments: { a: 0, b: 0, c: 2 } }, "d");
        expect(l.assignments.d).toBe(1);
        expect(addPlayer(NONE, "d")).toEqual(NONE);
        expect(removePlayer(l, "a").assignments.a).toBeUndefined();
    });

    it("rejoindre une équipe hors plateau est ignoré", () => {
        const l: LobbyTeams = { count: 2, assignments: { a: 0 } };
        expect(joinTeam(l, "a", 9)).toEqual(l);
        expect(joinTeam(l, "a", 1).assignments.a).toBe(1);
    });

    it("répartir au hasard équilibre à un près", () => {
        const l = shuffleTeams({ count: 2, assignments: {} }, ["a", "b", "c", "d", "e"]);
        expect(Object.keys(l.assignments)).toHaveLength(5);
        expect(sizes(l).sort()).toEqual([2, 3]);
    });

    it("les équipes formées omettent les équipes vides et gardent leur couleur", () => {
        const teams = teamsFromLobby({ count: 3, assignments: { a: 0, c: 2 } }, ["a", "c"]);
        expect(teams.map((t) => t.id)).toEqual(["team-rouge", "team-vert"]);
        expect(teams[1]).toMatchObject({ name: "Équipe verte", members: ["c"] });
    });

    it("refuse les étapes qui ne se jouent pas en équipes", () => {
        expect(teamStepError({ mode: "BR" })).not.toBeNull();
        // Timer à thème par joueur : chaque membre joue sa manche sur son thème (décision du chef de projet).
        expect(teamStepError({ mode: "TIMER", dynamicThemeStep: true })).toBeNull();
        expect(teamStepError({ mode: "GRID", dynamicThemeStep: true })).not.toBeNull();
        expect(teamStepError({ mode: "LIST", ninePointsStep: true })).not.toBeNull();
        expect(teamStepError({ mode: "POINTS" })).toBeNull();
    });

    it("ne relaie qu'une sélection bornée : texte court ou index entier", () => {
        expect(sanitizeTeamDraft({ title: "Q1", value: 2 })).toEqual({ title: "Q1", value: 2 });
        expect(sanitizeTeamDraft({ title: "Q1", value: "paris" })).toEqual({ title: "Q1", value: "paris" });
        expect(sanitizeTeamDraft({ title: "Q1", value: { x: 1 } })).toBeNull();
        expect(sanitizeTeamDraft({ title: "Q1", value: 1.5 })).toBeNull();
        expect(sanitizeTeamDraft({ title: 3, value: 1 })).toBeNull();
        expect(sanitizeTeamDraft({ title: "Q1", value: "x".repeat(201) })).toBeNull();
        expect(sanitizeTeamDraft({ title: "x".repeat(301), value: 1 })).toBeNull();
    });
});
