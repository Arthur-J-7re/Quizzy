import type {
    PhareOuestAction,
    PhareOuestEnd,
    PhareOuestPlayer,
    PhareOuestRoundEvent,
    PhareOuestSettings,
} from "../../shared-types/phareOuest";

export interface PhareOuestSubmission {
    correct: boolean;
    action: PhareOuestAction;
}

/**
 * Résout une question de Phare Ouest, toutes actions simultanées : un tireur
 * touché tire quand même, plusieurs tirs sur la même cible ne coûtent qu'une
 * vie. Une mauvaise réponse (ou l'absence de réponse) n'agit pas mais reste
 * visable ; une cible invalide (soi, éliminé, inconnu) vaut « prendre le point ».
 */
export function resolvePhareOuestRound(
    input: PhareOuestPlayer[],
    submissions: Record<string, PhareOuestSubmission>,
    settings: PhareOuestSettings,
): { players: PhareOuestPlayer[]; events: PhareOuestRoundEvent[]; end: PhareOuestEnd | null } {
    const players = input.map((pl) => ({ ...pl }));
    const alive = new Set(players.filter((pl) => pl.alive).map((pl) => pl.name));

    // Action effective de chaque vivant qui a bien répondu.
    const actions = new Map<string, PhareOuestAction>();
    for (const pl of players) {
        const sub = submissions[pl.name];
        if (!pl.alive || !sub?.correct) continue;
        const a = sub.action;
        const validShot = a.kind === "shoot" && a.target !== pl.name && alive.has(a.target);
        actions.set(pl.name, a.kind === "shoot" && !validShot ? { kind: "point" } : a);
    }

    const shots: PhareOuestRoundEvent[] = [];
    const hit = new Set<string>();
    for (const [shooter, a] of actions) {
        if (a.kind !== "shoot") continue;
        const blocked = actions.get(a.target)?.kind === "protect";
        shots.push({ type: "shot", shooter, target: a.target, blocked });
        if (!blocked) hit.add(a.target);
    }

    const firstEvents: PhareOuestRoundEvent[] = [];
    for (const [name, a] of actions) {
        if (a.kind === "point") firstEvents.push({ type: "point", player: name, kept: !hit.has(name) });
        if (a.kind === "protect") firstEvents.push({ type: "protect", player: name });
    }

    const losses: PhareOuestRoundEvent[] = [];
    for (const pl of players) {
        if (hit.has(pl.name)) {
            pl.lives = Math.max(0, pl.lives - 1);
            pl.alive = pl.lives > 0;
            losses.push({ type: "lifeLost", player: pl.name, eliminated: !pl.alive });
        } else if (actions.get(pl.name)?.kind === "point") {
            pl.points += 1;
        }
    }

    return { players, events: [...firstEvents, ...shots, ...losses], end: endOf(players, settings) };
}

function endOf(players: PhareOuestPlayer[], settings: PhareOuestSettings): PhareOuestEnd | null {
    const winners = players.filter((pl) => pl.alive && pl.points >= settings.target).map((pl) => pl.name);
    if (winners.length > 0) return { kind: "winners", winners };
    const survivors = players.filter((pl) => pl.alive);
    if (survivors.length === 0) return { kind: "nobody", reason: "allDead" };
    if (survivors.length === 1) {
        const [last] = survivors;
        return last.points >= settings.lastStandMin
            ? { kind: "winners", winners: [last.name] }
            : { kind: "nobody", reason: "lastStandTooLow", survivor: last.name, points: last.points };
    }
    return null;
}
