import { LIST_EVENTS } from "../../shared-types/list";
import { POINTS_EVENTS } from "../../shared-types/points";
import { BR_EVENTS } from "../../shared-types/br";
import { PHARE_OUEST_EVENTS } from "../../shared-types/phareOuest";
import { CINQ_ETAGES_EVENTS } from "../../shared-types/cinqEtages";
import { CONQUETE_EVENTS } from "../../shared-types/conquete";
import { GRID_EVENTS } from "../../shared-types/grid";
import { PICKBAN_EVENTS } from "../../shared-types/pickban";
import { TIMER_EVENTS } from "../../shared-types/timer";
import { DUEL_EVENTS } from "../../shared-types/duel";
import { NINE_POINTS_EVENTS } from "../../shared-types/ninePoints";
import { JOKER_EVENTS } from "../../shared-types/joker";

/**
 * Miroir serveur de `client/src/fx/outcomes.ts` (sans Masque-mot, qui a ses
 * propres compteurs) : qui a répondu juste dans un événement de résultat.
 * Un nouveau mode de jeu ajoute son événement ici ET dans outcomes.ts.
 */
type Payload = any;
type Rule = { correct: (p: Payload) => unknown[]; key?: (p: Payload) => unknown };

const justes = (p: Payload) => (p.answers ?? []).filter((a: Payload) => a?.correct).map((a: Payload) => a.player);
const single = (p: Payload) => (p.correct ? [p.player] : []);
const byIndex = (p: Payload) => p.index;

const RULES: Record<string, Rule> = {
    [LIST_EVENTS.result]: { correct: justes, key: byIndex },
    [POINTS_EVENTS.result]: { correct: justes, key: byIndex },
    [PHARE_OUEST_EVENTS.result]: { correct: justes, key: byIndex },
    [BR_EVENTS.result]: { correct: (p) => justes(p).filter((n: string) => !(p.eliminated ?? []).includes(n)), key: byIndex },
    [CINQ_ETAGES_EVENTS.result]: { correct: single, key: (p) => `${p.theme}:${p.rung}` },
    [CONQUETE_EVENTS.result]: { correct: single, key: (p) => p.cell },
    [GRID_EVENTS.result]: { correct: single, key: byIndex },
    [PICKBAN_EVENTS.result]: { correct: single, key: (p) => `${p.theme_id}:${p.questionIndex}` },
    // Pas d'index de question au Timer : chaque résultat s'additionne (aucune correction ne le ré-émet).
    [TIMER_EVENTS.result]: { correct: single },
    [DUEL_EVENTS.result]: { correct: single, key: (p) => p.questionIndex },
    [NINE_POINTS_EVENTS.reveal]: { correct: (p) => (p.winner ? [p.winner] : []), key: byIndex },
    [JOKER_EVENTS.reveal]: { correct: (p) => (p.results ?? []).filter((x: Payload) => x.raw > 0 || x.total > 0).map((x: Payload) => x.name), key: byIndex },
};

/** Noms (ou ids d'équipe) jugés justes ; vide pour un événement qui n'est pas un résultat. */
export function correctPlayers(event: string, payload: unknown): string[] {
    const rule = Object.hasOwn(RULES, event) ? RULES[event] : undefined;
    if (!rule || !payload || typeof payload !== "object") return [];
    return rule.correct(payload).filter((n): n is string => typeof n === "string");
}

/**
 * Clé de la question résolue : une correction d'arbitre ré-émet le résultat
 * de la même question, et la dernière émission fait foi. `null` : cumul simple.
 */
export function resultKey(event: string, payload: unknown): string | null {
    const rule = Object.hasOwn(RULES, event) ? RULES[event] : undefined;
    if (!rule?.key || !payload || typeof payload !== "object") return null;
    const key = rule.key(payload);
    return key === undefined || key === null ? null : `${event}#${key}`;
}

/**
 * Joueurs mis hors jeu par le moteur lui-même (BR, Phare Ouest) : partir
 * ensuite ne leur retire pas leur partie jouée, comme un éliminé d'émission.
 */
export function knockedOutPlayers(event: string, payload: unknown): string[] {
    if (!payload || typeof payload !== "object") return [];
    const p = payload as Payload;
    const names: unknown[] =
        event === BR_EVENTS.result ? p.eliminated ?? []
        : event === PHARE_OUEST_EVENTS.result ? (p.events ?? []).filter((e: Payload) => e?.type === "lifeLost" && e.eliminated).map((e: Payload) => e.player)
        : [];
    return names.filter((n): n is string => typeof n === "string");
}

export const isResultEvent = (event: string) => Object.hasOwn(RULES, event);
