import raw from "./repliques.txt?raw";

/**
 * Répliques de Hank, lues depuis `repliques.txt` (fichier texte complété à la
 * main : une section `[situation]`, puis une réplique par ligne, `#` pour
 * commenter). Importé tel quel par Vite (`?raw`) : modifier le fichier suffit.
 */
export const SITUATIONS = [
    "debut_partie",
    "nouvelle_question",
    "bonne_reponse",
    "mauvaise_reponse",
    "pas_de_reponse",
    "tout_le_monde_juste",
    "personne_juste",
    "serie",
    "elimination",
    "taunt",
    "fin_partie",
] as const;

export type Situation = (typeof SITUATIONS)[number];

export function parseLines(text: string): Record<Situation, string[]> {
    const out = Object.fromEntries(SITUATIONS.map((s) => [s, [] as string[]])) as Record<Situation, string[]>;
    let current: Situation | null = null;
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const section = line.match(/^\[([a-z_]+)\]$/i);
        if (section) {
            const name = section[1].toLowerCase();
            current = (SITUATIONS as readonly string[]).includes(name) ? (name as Situation) : null;
            if (!current && import.meta.env.DEV) console.warn(`[Hank] situation inconnue dans repliques.txt : [${name}]`);
            continue;
        }
        if (current) out[current].push(line);
    }
    return out;
}

export const HANK_LINES = parseLines(raw);

/** Remplace `{joueur}`, `{points}`… ; une variable absente est laissée telle quelle. */
export function fillLine(line: string, vars: Record<string, string | number | undefined>) {
    return line.replace(/\{(\w+)\}/g, (all, key: string) => (vars[key] !== undefined ? String(vars[key]) : all));
}
