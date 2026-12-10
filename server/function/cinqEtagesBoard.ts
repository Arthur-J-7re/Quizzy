import type { CinqEtagesTheme } from "../../shared-types/cinqEtages";
import { CINQ_ETAGES_RUNGS } from "../../shared-types/cinqEtages";
import { QuestionModel } from "../Collection/questions";
import { rungForLevel } from "./cinqEtagesRules";

/** Formats servis sur un plateau Cinq Étages (INTRUS servi en QCM par le moteur). */
export const CINQ_ETAGES_MODES = ["QCM", "VF", "FREE", "DCC", "INTRUS"];

export interface CinqEtagesCandidate {
    tagId: number;
    title: string;
    questions: { question_id: number; level: number }[];
}

type DrawResult = { ok: true; themes: CinqEtagesTheme[] } | { ok: false; error: string };

const NOT_ENOUGH = "Pas assez de thèmes pour ce plateau.";

export function shuffle<T>(items: T[], random: () => number): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/** 5 questions d'un tag parmi celles pas encore utilisées, une par tranche de niveau si possible. */
function ladderFor(tag: CinqEtagesCandidate, used: Set<number>, random: () => number): number[] | null {
    const free = tag.questions.filter((q) => !used.has(q.question_id));
    if (free.length < CINQ_ETAGES_RUNGS) return null;
    const chosen: { question_id: number; level: number }[] = [];
    const missing: number[] = [];
    for (let rung = 0; rung < CINQ_ETAGES_RUNGS; rung++) {
        const band = free.filter((q) => rungForLevel(q.level) === rung);
        if (band.length) chosen.push(band[Math.floor(random() * band.length)]);
        else missing.push(rung);
    }
    // Tranche vide : la question restante au niveau le plus proche du milieu de la tranche.
    for (const rung of missing) {
        const target = rung * 2 + 1.5;
        const rest = free.filter((q) => !chosen.includes(q));
        rest.sort((a, b) => Math.abs(a.level - target) - Math.abs(b.level - target));
        chosen.push(rest[0]);
    }
    return chosen.sort((a, b) => a.level - b.level).map((q) => q.question_id);
}

/**
 * Plateau généré : `themes` tags tirés au hasard, chacun une échelle de 5
 * questions classées par niveau. Une question qui porte deux tags n'est
 * jamais posée deux fois : on attribue d'abord les tags les plus petits, et
 * un tag qui n'a plus 5 questions libres est remplacé par le suivant.
 */
export async function drawCinqEtagesBoard(
    opts: { themes: number },
    deps: { candidates(): Promise<CinqEtagesCandidate[]>; random?: () => number },
): Promise<DrawResult> {
    const random = deps.random ?? Math.random;
    const pool = shuffle(await deps.candidates(), random);
    const selected: CinqEtagesCandidate[] = [];
    let next = 0;
    while (true) {
        while (selected.length < opts.themes && next < pool.length) selected.push(pool[next++]);
        if (selected.length < opts.themes) return { ok: false, error: NOT_ENOUGH };

        const used = new Set<number>();
        const ladders = new Map<CinqEtagesCandidate, number[]>();
        const failed: CinqEtagesCandidate[] = [];
        for (const tag of [...selected].sort((a, b) => a.questions.length - b.questions.length)) {
            const ladder = ladderFor(tag, used, random);
            if (!ladder) { failed.push(tag); continue; }
            ladder.forEach((id) => used.add(id));
            ladders.set(tag, ladder);
        }
        if (!failed.length) {
            return { ok: true, themes: selected.map((tag) => ({ title: tag.title, questions: ladders.get(tag)! })) };
        }
        for (const tag of failed) selected.splice(selected.indexOf(tag), 1);
    }
}

/** Tags candidats en base : au moins `minQuestions` questions approuvées dans les formats du mode. */
export async function mongoCandidates(wantedTagIds: number[] | undefined, blockedTagIds: number[], minQuestions = CINQ_ETAGES_RUNGS): Promise<CinqEtagesCandidate[]> {
    const tagFilter: Record<string, unknown> = {};
    if (wantedTagIds !== undefined) tagFilter.$in = wantedTagIds;
    if (blockedTagIds.length) tagFilter.$nin = blockedTagIds;
    const rows = await QuestionModel.aggregate([
        { $match: { status: "approved", mode: { $in: CINQ_ETAGES_MODES }, ...(blockedTagIds.length ? { tags: { $nin: blockedTagIds } } : {}) } },
        { $unwind: "$tags" },
        ...(Object.keys(tagFilter).length ? [{ $match: { tags: tagFilter } }] : []),
        { $group: { _id: "$tags", questions: { $push: { question_id: "$question_id", level: "$level" } } } },
        { $match: { [`questions.${minQuestions - 1}`]: { $exists: true } } },
        { $lookup: { from: "tags", localField: "_id", foreignField: "tag_id", as: "tag" } },
        { $unwind: "$tag" },
    ]);
    return rows.map((r: any) => ({
        tagId: Number(r._id),
        title: String(r.tag.name),
        questions: r.questions.map((q: any) => ({ question_id: Number(q.question_id), level: Number(q.level) || 1 })),
    }));
}
