// Équipes de salon : contrat commun client/serveur.

export type TeamPattern = "solid" | "stripes" | "dots" | "checks" | "waves" | "cross" | "diagonal" | "grid" | "zigzag" | "rings";

/**
 * Couleurs d'équipe dans l'ordre d'attribution. Les 4 premières servent aux
 * salons (2 à 4 équipes) ; violet et orange aux duos plus nombreux de
 * l'étape TEAM_FORMATION. Un motif par couleur, pour qui distingue mal les
 * couleurs. `label` est accordé avec « équipe ».
 */
export const TEAM_COLORS: { key: string; label: string; color: string; pattern: TeamPattern }[] = [
    { key: "rouge", label: "rouge", color: "#ef4444", pattern: "solid" },
    { key: "bleu", label: "bleue", color: "#3b82f6", pattern: "stripes" },
    { key: "vert", label: "verte", color: "#16a34a", pattern: "dots" },
    { key: "jaune", label: "jaune", color: "#eab308", pattern: "checks" },
    { key: "violet", label: "violette", color: "#a855f7", pattern: "waves" },
    { key: "orange", label: "orange", color: "#f97316", pattern: "cross" },
];

export const TEAM_COUNT_BOUNDS = { min: 2, max: 4 };

const colorAt = (index: number) => TEAM_COLORS[index % TEAM_COLORS.length];
const lap = (index: number) => Math.floor(index / TEAM_COLORS.length);

export function teamIdOf(index: number): string {
    return `team-${colorAt(index).key}${lap(index) ? `-${lap(index) + 1}` : ""}`;
}

export function teamColorOf(index: number): string {
    return colorAt(index).color;
}

export function teamNameOf(index: number): string {
    return `Équipe ${colorAt(index).label}${lap(index) ? ` ${lap(index) + 1}` : ""}`;
}

/** Style (couleur + motif) d'une équipe à partir de sa couleur ; undefined pour une couleur inconnue. */
export function teamPaletteOf(color: string) {
    return TEAM_COLORS.find((c) => c.color === color);
}

/** Répartition du lobby : pseudo → index d'équipe. `count === 0` : salon sans équipes. */
export interface LobbyTeams {
    count: number;
    assignments: Record<string, number>;
}

/** Équipe formée, telle qu'envoyée au client dans `infoRoom.teams`. */
export interface TeamInfo {
    id: string;
    name: string;
    color: string;
    members: string[];
    score: number;
}

export const TEAM_ACTIONS = {
    setup: "team:setup",
    join: "team:join",
    shuffle: "team:shuffle",
    draft: "team:draft",
} as const;

export const TEAM_EVENTS = {
    draft: "team:draft",
} as const;

/** Sélection en cours d'un joueur, partagée avec ses coéquipiers (réponse commune). */
export interface TeamDraft {
    title: string;
    value: string | number;
}

export interface TeamDraftRelay extends TeamDraft {
    from: string;
}

/** Sélection relayée telle quelle aux coéquipiers : bornée, jamais d'objet libre. */
export function sanitizeTeamDraft(data: unknown): TeamDraft | null {
    const d = data as Partial<TeamDraft> | null;
    if (!d || typeof d.title !== "string" || d.title.length > 300) return null;
    const v = d.value;
    if (typeof v === "string" && v.length <= 200) return { title: d.title, value: v };
    if (typeof v === "number" && Number.isInteger(v)) return { title: d.title, value: v };
    return null;
}

export const TEAM_BLOCKED_STEP_MODES = ["BR", "PHAREOUEST", "DUEL", "MASQUEMOT", "TEAM_FORMATION"];

/** Une étape d'émission jouable dans un salon en équipes ? Message d'erreur sinon. */
export function teamStepError(step: { mode: string; faceAFaceStep?: boolean; ninePointsStep?: boolean; dynamicThemeStep?: boolean }): string | null {
    if (TEAM_BLOCKED_STEP_MODES.includes(step.mode) || step.faceAFaceStep || step.ninePointsStep) {
        return "Ce mode ne se joue pas en équipes.";
    }
    // Le Timer garde ses manches par membre, chacun sur son thème : il accepte le thème par joueur.
    // La Grid à thème par joueur répartit les cases par joueur, pas par équipe.
    if (step.dynamicThemeStep && step.mode !== "TIMER") return "Une Grid à thème par joueur ne se joue pas en équipes.";
    return null;
}
