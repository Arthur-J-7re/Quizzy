import { QuestionModel } from "../Collection/questions";
import tagManager from "./tagManager";
import { autoFillQuestions } from "./questionAutoFill";
import { autoStepKind, autoStepProblems, autoStepQuestionsNeeded, autoStepSettings, type AutoStepKind } from "../../shared-types/autoEmission";
import { FORCED_TYPE_ALLOWED_MODES } from "../../shared-types/scoring";
import type { AutoFillProfile, AutoFillRequest } from "../../shared-types/autoFill";
import { stepPlayerCounts, type EmissionAutoFilter, type Step } from "../../shared-types/emission";

export interface PoolQuestion {
    question_id: number;
    tags: number[];
}

export interface AutoEmissionDeps {
    /** Ids tirés dans l'ordre ; le filtre global est déjà dans `req`. */
    drawQuestions: (req: AutoFillRequest) => Promise<number[]>;
    /** Questions publiques approuvées passant le filtre global, utilisables dans un thème. */
    themePool: () => Promise<PoolQuestion[]>;
    tagNames: (ids: number[]) => Promise<Map<number, string>>;
    /** Questions publiques approuvées passant le filtre global, tous modes. */
    countMatching: () => Promise<number>;
    random: () => number;
}

export type AutoEmissionResult = { ok: true; quizzes: (any | null)[] } | { ok: false; error: string };

const QUESTION_PROFILES: Partial<Record<AutoStepKind, AutoFillProfile>> = {
    LIST: "LIST",
    DUEL: "LIST",
    COUP_PAR_COUP: "COUP_PAR_COUP",
    NINE_POINTS: "NINE_POINTS",
    FACE_A_FACE: "FACE_A_FACE",
};

const shuffle = <T>(items: T[], random: () => number): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
};

/**
 * Thèmes automatiques : un tag = un thème, `perTheme` questions libres tirées
 * au hasard. Seul point à remplacer pour un regroupement par mots-clés.
 */
export function buildTagThemes(
    pool: PoolQuestion[],
    taken: Set<number>,
    count: number,
    perTheme: number,
    random: () => number
): { tagId: number; questions: number[] }[] {
    const tagIds = shuffle([...new Set(pool.flatMap((q) => q.tags))], random);
    const themes: { tagId: number; questions: number[] }[] = [];
    for (const tagId of tagIds) {
        if (themes.length >= count) break;
        const free = pool.filter((q) => q.tags.includes(tagId) && !taken.has(q.question_id)).map((q) => q.question_id);
        if (free.length < perTheme) continue;
        const questions = shuffle(free, random).slice(0, perTheme);
        questions.forEach((id) => taken.add(id));
        themes.push({ tagId, questions });
    }
    return themes;
}

const missing = (step: Step, got: number, wanted: number, unit: "questions" | "thèmes") =>
    `Pas assez de questions pour « ${step.name} » : ${got} ${unit} sur ${wanted} avec ces tags.`;

/** Une tentative complète, ensemble « déjà pris » vide au départ. */
async function attempt(steps: Step[], filter: EmissionAutoFilter, deps: AutoEmissionDeps): Promise<AutoEmissionResult> {
    const taken = new Set<number>();
    const pool = await deps.themePool();
    const quizzes: (any | null)[] = [];
    const players = stepPlayerCounts(steps);

    for (const [index, step] of steps.entries()) {
        const kind = autoStepKind(step);
        const s = autoStepSettings(step, players[index]);
        const draw = async (profile: AutoFillProfile, count: number) => {
            const ids = await deps.drawQuestions({
                profile,
                count,
                wantedTags: filter.wantedTags,
                excludedTags: filter.excludedTags,
                level: profile === "NINE_POINTS" ? "mixed" : "all",
                ...(profile === "LIST" ? { forcedType: s.forcedType } : {}),
                excludedIds: [...taken],
                currentCount: 0,
            });
            ids.forEach((id) => taken.add(id));
            return ids;
        };

        if (kind === "TEAM_FORMATION") {
            quizzes.push(null);
            continue;
        }

        const profile = QUESTION_PROFILES[kind];
        if (profile) {
            const questions = await draw(profile, s.count);
            if (questions.length < s.count) return { ok: false, error: missing(step, questions.length, s.count, "questions") };
            quizzes.push(
                kind === "LIST" ? { mode: "LIST", questions, forcedType: s.forcedType, scoring: { correctPoints: s.correctPoints, wrongPoints: s.wrongPoints } }
                : kind === "DUEL" ? { mode: "LIST", questions }
                : { mode: kind === "FACE_A_FACE" ? "FACE_A_FACE_LIST" : kind, questions }
            );
            continue;
        }

        const built = buildTagThemes(pool, taken, s.themeCount, s.questionsPerTheme, deps.random);
        if (built.length < s.themeCount) return { ok: false, error: missing(step, built.length, s.themeCount, "thèmes") };
        const names = await deps.tagNames(built.map((t) => t.tagId));
        const themes = built.map((t, i) => ({ theme_id: i + 1, title: names.get(t.tagId) ?? `Thème ${i + 1}`, questions: t.questions }));

        if (kind === "GRID") {
            const neutralQuestions = s.neutralCount > 0 ? await draw("GRID_NEUTRAL", s.neutralCount) : [];
            if (neutralQuestions.length < s.neutralCount) {
                return { ok: false, error: missing(step, neutralQuestions.length, s.neutralCount, "questions") };
            }
            quizzes.push({ mode: "GRID", width: s.width, height: s.height, cellsPerTheme: s.cellsPerTheme, themes, neutralQuestions });
        } else if (kind === "FOUR_IN_A_ROW") {
            const mystery = themes[Math.floor(deps.random() * themes.length)];
            quizzes.push({ mode: "FOUR_IN_A_ROW", themes, mysteryThemeId: mystery.theme_id });
        } else {
            quizzes.push({ mode: kind, themes });
        }
    }
    return { ok: true, quizzes };
}

/**
 * Réglages validés, test de faisabilité (nombre de questions du filtre contre
 * nombre demandé), puis jusqu'à `attempts` tirages complets : l'aléa peut
 * faire échouer une tentative qu'une autre réussit.
 */
export async function generateAutoEmission(
    steps: Step[],
    filter: EmissionAutoFilter,
    deps: AutoEmissionDeps,
    attempts = 5
): Promise<AutoEmissionResult> {
    const players = stepPlayerCounts(steps);
    const problems = steps.flatMap((step, i) => autoStepProblems(step, players[i]));
    if (problems.length > 0) return { ok: false, error: problems[0] };

    const needed = steps.reduce((sum, step, i) => sum + autoStepQuestionsNeeded(step, players[i]), 0);
    const available = await deps.countMatching();
    if (available < needed) {
        return { ok: false, error: `« ${available} questions correspondent à ces tags, l'émission en demande ${needed}. »` };
    }

    let last: AutoEmissionResult = { ok: false, error: "Génération impossible." };
    for (let i = 0; i < attempts; i++) {
        last = await attempt(steps, filter, deps);
        if (last.ok) return last;
    }
    return last;
}

/** Branchement réel : questions publiques approuvées seulement (cf. runAutoFill sans utilisateur). */
export function autoEmissionDeps(filter: EmissionAutoFilter): AutoEmissionDeps {
    const tagMatch = async (): Promise<Record<string, unknown>> => {
        const [wanted, excluded] = await Promise.all([
            tagManager.lookupTagIds(filter.wantedTags),
            tagManager.lookupTagIds(filter.excludedTags),
        ]);
        const tags: Record<string, unknown> = {};
        if (filter.wantedTags.length > 0) tags.$in = wanted;
        if (excluded.length > 0) tags.$nin = excluded;
        return Object.keys(tags).length > 0 ? { tags } : {};
    };
    return {
        drawQuestions: async (req) => (await autoFillQuestions(req, null)).questions.map((q: any) => Number(q.question_id)),
        // shortcut: charge tout le réservoir filtré en mémoire, à paginer/agréger quand la base dépassera quelques milliers de questions
        themePool: async () => {
            const docs = await QuestionModel.find(
                { status: "approved", mode: { $in: FORCED_TYPE_ALLOWED_MODES.ALL }, ...(await tagMatch()) },
                { question_id: 1, tags: 1 }
            ).lean();
            return docs.map((d: any) => ({ question_id: Number(d.question_id), tags: (d.tags ?? []).map(Number) }));
        },
        tagNames: (ids) => tagManager.getNameMapForIds(ids),
        countMatching: async () => QuestionModel.countDocuments({ status: "approved", ...(await tagMatch()) }),
        random: Math.random,
    };
}
