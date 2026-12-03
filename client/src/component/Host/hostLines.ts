import { HOST_IDS, type HostId } from "shared-types";
import raw from "./repliques.txt?raw";

/**
 * Répliques des animateurs, lues depuis `repliques.txt` (fichier texte
 * complété à la main : une section `[nom]`, puis une réplique par ligne, `#`
 * pour commenter). Importé tel quel par Vite (`?raw`) : modifier le fichier suffit.
 *
 * L'animateur n'intervient qu'AVANT une partie, pour en expliquer les règles :
 * une réplique de son `[intro_<id>]` au hasard, TOUTES les lignes de la
 * section du mode (communes à tous les animateurs), dans l'ordre, puis une
 * réplique de son `[outro_<id>]` au hasard.
 */

/** Section de règles pour chaque mode de jeu (valeur `mode` du salon). */
export const RULES_SECTION: Record<string, string> = {
    LIST: "regles_quizz",
    POINTS: "regles_points",
    BR: "regles_battle_royale",
    GRID: "regles_grid",
    PICKANDBAN: "regles_pick_ban",
    TIMER: "regles_timer",
    DUEL: "regles_duel",
    JOKER: "regles_joker",
    TEAM_FORMATION: "regles_equipes",
};

/** Nom affiché du mode dans la bulle. */
export const MODE_LABEL: Record<string, string> = {
    LIST: "Quizz",
    POINTS: "Points",
    BR: "Battle Royale",
    GRID: "Grid",
    PICKANDBAN: "Pick & Ban",
    TIMER: "Timer",
    DUEL: "Duel",
    JOKER: "Joker en folie",
    TEAM_FORMATION: "Formation des équipes",
};

const KNOWN = new Set([...HOST_IDS.flatMap((id) => [`intro_${id}`, `outro_${id}`]), ...Object.values(RULES_SECTION)]);

export function parseLines(text: string): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    let current: string | null = null;
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const section = line.match(/^\[([a-z_]+)\]$/i);
        if (section) {
            current = section[1].toLowerCase();
            if (!KNOWN.has(current) && import.meta.env.DEV) console.warn(`[Animateur] section inconnue dans repliques.txt : [${current}]`);
            out[current] ??= [];
            continue;
        }
        if (current) out[current].push(line);
    }
    return out;
}

export const HOST_LINES = parseLines(raw);

const pickOne = (lines: string[] | undefined) => (lines?.length ? [lines[Math.floor(Math.random() * lines.length)]] : []);

/** Ce que dit l'animateur avant une partie de ce mode ; vide = rien à expliquer. */
export function rulesScript(mode: string | null | undefined, host: HostId): string[] {
    const rules = mode ? HOST_LINES[RULES_SECTION[mode]] ?? [] : [];
    if (!rules.length) return [];
    return [...pickOne(HOST_LINES[`intro_${host}`]), ...rules, ...pickOne(HOST_LINES[`outro_${host}`])];
}

export function hasRules(mode: string | null | undefined): boolean {
    return Boolean(mode && HOST_LINES[RULES_SECTION[mode]]?.length);
}
