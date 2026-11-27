import { JOKER_KINDS, type JokerKind, type JokerPlayerResult } from "../../../shared-types/joker";

/** Joker choisi pendant la phase joker ; `at` = ordre de réception par le serveur. */
export interface JokerChoice {
    player: string;
    joker: JokerKind;
    target?: string;
    at: number;
}

/**
 * Résout les jokers d'une question. Les blocks s'appliquent dans l'ordre
 * chronologique : un joueur déjà bloqué ne bloque plus personne, et bloquer
 * un joueur annule (et lui rend) le block qu'il avait posé — sa cible est
 * libérée si personne d'autre ne la bloque. Ensuite, tout x2/steal d'un
 * joueur bloqué est annulé.
 */
export function resolveJokers(choices: JokerChoice[]): { active: JokerChoice[]; cancelled: JokerChoice[]; blocked: Set<string> } {
    const sorted = [...choices].sort((a, b) => a.at - b.at);
    const cancelled: JokerChoice[] = [];
    const activeBlocks = new Map<string, JokerChoice>(); // auteur → block actif
    const blockers = new Map<string, JokerChoice[]>(); // cible → blocks actifs

    for (const block of sorted.filter((ch) => ch.joker === "block")) {
        if ((blockers.get(block.player)?.length ?? 0) > 0) {
            cancelled.push(block);
            continue;
        }
        const target = block.target!;
        blockers.set(target, [...(blockers.get(target) ?? []), block]);
        activeBlocks.set(block.player, block);

        const targetBlock = activeBlocks.get(target);
        if (targetBlock) {
            activeBlocks.delete(target);
            cancelled.push(targetBlock);
            blockers.set(targetBlock.target!, (blockers.get(targetBlock.target!) ?? []).filter((b) => b !== targetBlock));
        }
    }

    const blocked = new Set([...blockers].filter(([, list]) => list.length > 0).map(([name]) => name));
    const active: JokerChoice[] = [];
    for (const ch of sorted) {
        if (ch.joker === "block") {
            if (activeBlocks.get(ch.player) === ch) active.push(ch);
        } else if (blocked.has(ch.player)) {
            cancelled.push(ch);
        } else {
            active.push(ch);
        }
    }
    return { active, cancelled, blocked };
}

/** Points d'une question après jokers : x2 d'abord, puis le steal (le voleur garde son propre résultat). */
export function questionResults(raw: Record<string, number>, active: JokerChoice[], cancelled: JokerChoice[]): JokerPlayerResult[] {
    const results = new Map<string, JokerPlayerResult>(
        Object.entries(raw).map(([name, value]) => [name, { name, raw: value, afterX2: value, stolen: 0, total: value }])
    );
    for (const ch of active) {
        const r = results.get(ch.player);
        if (ch.joker === "x2" && r) {
            r.afterX2 = r.raw * 2;
            r.total = r.afterX2;
        }
    }
    const steal = active.find((ch) => ch.joker === "steal");
    const thief = steal && results.get(steal.player);
    const victim = steal && results.get(steal.target!);
    if (steal && thief && victim) {
        thief.stolen = victim.afterX2;
        thief.stoleFrom = victim.name;
        thief.total = thief.afterX2 + victim.afterX2;
        victim.stolenBy = thief.name;
        victim.total = 0;
    }
    for (const ch of cancelled) {
        const r = results.get(ch.player);
        if (r) r.cancelled = ch.joker;
    }
    return [...results.values()];
}

const ROUND2_POINTS = [3, 2, 1];

/** Manche 2 : 3, 2 puis 1 point pour les premières bonnes réponses, 0 ensuite ; −1 par mauvaise réponse. */
export function round2Raw(correctInArrivalOrder: string[], wrong: string[]): Record<string, number> {
    const raw: Record<string, number> = {};
    correctInArrivalOrder.forEach((name, i) => (raw[name] = ROUND2_POINTS[i] ?? 0));
    for (const name of wrong) raw[name] = -1;
    return raw;
}

/** Recharge : tous les joueurs au score le plus bas (ex æquo compris). */
export function refillTargets(scores: Record<string, number>): string[] {
    const min = Math.min(...Object.values(scores));
    return Object.keys(scores).filter((name) => scores[name] === min);
}

export function drawJoker(random: () => number): JokerKind {
    return JOKER_KINDS[Math.floor(random() * JOKER_KINDS.length)];
}
