import {
    TEAM_COUNT_BOUNDS,
    teamColorOf,
    teamIdOf,
    teamNameOf,
    type LobbyTeams,
} from "../../shared-types/teams";

// Répartition des équipes dans le lobby d'un salon. Fonctions pures : elles
// renvoient une nouvelle répartition, la Room la garde et la diffuse.

const sizesOf = (lobby: LobbyTeams): number[] => {
    const sizes = Array(lobby.count).fill(0);
    for (const index of Object.values(lobby.assignments)) if (index < lobby.count) sizes[index]++;
    return sizes;
};

/** Équipe la moins nombreuse (plus petit index à égalité). */
const smallest = (lobby: LobbyTeams): number => {
    const sizes = sizesOf(lobby);
    return sizes.indexOf(Math.min(...sizes));
};

export function addPlayer(lobby: LobbyTeams, player: string): LobbyTeams {
    if (lobby.count === 0 || player in lobby.assignments) return lobby;
    return { ...lobby, assignments: { ...lobby.assignments, [player]: smallest(lobby) } };
}

export function removePlayer(lobby: LobbyTeams, player: string): LobbyTeams {
    if (!(player in lobby.assignments)) return lobby;
    const { [player]: _gone, ...rest } = lobby.assignments;
    return { ...lobby, assignments: rest };
}

export function joinTeam(lobby: LobbyTeams, player: string, index: number): LobbyTeams {
    if (!Number.isInteger(index) || index < 0 || index >= lobby.count) return lobby;
    return { ...lobby, assignments: { ...lobby.assignments, [player]: index } };
}

/**
 * 0 désactive les équipes ; sinon borné à [2, 4]. Les joueurs d'équipes
 * supprimées (ou pas encore placés) vont un par un dans la moins nombreuse.
 */
export function setTeamCount(lobby: LobbyTeams, count: number, players: string[]): LobbyTeams {
    if (!Number.isFinite(count) || count <= 0) return { count: 0, assignments: {} };
    const bounded = Math.min(TEAM_COUNT_BOUNDS.max, Math.max(TEAM_COUNT_BOUNDS.min, Math.round(count)));
    let next: LobbyTeams = { count: bounded, assignments: {} };
    for (const p of players) {
        const kept = lobby.assignments[p];
        if (kept !== undefined && kept < bounded) next.assignments[p] = kept;
    }
    for (const p of players) next = addPlayer(next, p);
    return next;
}

export function shuffleTeams(lobby: LobbyTeams, players: string[], random: () => number = Math.random): LobbyTeams {
    if (lobby.count === 0) return lobby;
    const order = [...players];
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    // Tirage d'une équipe de départ : sinon la première aurait toujours le joueur de plus.
    const offset = Math.floor(random() * lobby.count);
    return { count: lobby.count, assignments: Object.fromEntries(order.map((p, i) => [p, (i + offset) % lobby.count])) };
}

/** Équipes à former au lancement : non vides, dans l'ordre des index. */
export function teamsFromLobby(lobby: LobbyTeams, players: string[]) {
    return Array.from({ length: lobby.count }, (_, index) => ({
        id: teamIdOf(index),
        name: teamNameOf(index),
        color: teamColorOf(index),
        members: players.filter((p) => lobby.assignments[p] === index),
    })).filter((t) => t.members.length > 0);
}
