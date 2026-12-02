import raw from "./repliques.txt?raw";

/**
 * Répliques de Hank, lues depuis `repliques.txt` (fichier texte complété à la
 * main : une section `[nom]`, puis une réplique par ligne, `#` pour
 * commenter). Importé tel quel par Vite (`?raw`) : modifier le fichier suffit.
 *
 * Hank n'intervient plus qu'AVANT une partie, pour en expliquer les règles :
 * une réplique d'`[intro]` au hasard, TOUTES les lignes de la section du mode,
 * dans l'ordre, puis une réplique d'`[outro]` au hasard.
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

const KNOWN = new Set(["intro", "outro", ...Object.values(RULES_SECTION)]);

export function parseLines(text: string): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    let current: string | null = null;
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const section = line.match(/^\[([a-z_]+)\]$/i);
        if (section) {
            current = section[1].toLowerCase();
            if (!KNOWN.has(current) && import.meta.env.DEV) console.warn(`[Hank] section inconnue dans repliques.txt : [${current}]`);
            out[current] ??= [];
            continue;
        }
        if (current) out[current].push(line);
    }
    return out;
}

export const HANK_LINES = parseLines(raw);

const pickOne = (lines: string[] | undefined) => (lines?.length ? [lines[Math.floor(Math.random() * lines.length)]] : []);

/** Ce que Hank dit avant une partie de ce mode ; vide = rien à expliquer. */
export function rulesScript(mode: string | null | undefined): string[] {
    const rules = mode ? HANK_LINES[RULES_SECTION[mode]] ?? [] : [];
    if (!rules.length) return [];
    return [...pickOne(HANK_LINES.intro), ...rules, ...pickOne(HANK_LINES.outro)];
}

export function hasRules(mode: string | null | undefined): boolean {
    return Boolean(mode && HANK_LINES[RULES_SECTION[mode]]?.length);
}
