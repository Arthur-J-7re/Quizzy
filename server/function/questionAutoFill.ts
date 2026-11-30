import { QuestionModel } from "../Collection/questions";
import questionManager from "./questionManager";
import tagManager from "./tagManager";
import {
    LEVEL_RANGES,
    planAutoFill,
    type AutoFillRequest,
    type AutoFillResponse,
    type AutoFillSlot,
    type LevelTier,
} from "../../shared-types/autoFill";

/** Tire au hasard `size` questions qui vérifient `match` (en production : `$match` + `$sample`). */
export type Sampler = (match: Record<string, unknown>, size: number) => Promise<any[]>;

interface AutoFillDeps {
    sample: Sampler;
    tagIds: (names: string[]) => Promise<number[]>;
    /** Post-traitement des questions tirées (noms de tags…), ordre conservé. */
    finalize: (docs: any[]) => Promise<any[]>;
}

const levelFilter = (tier: LevelTier): Record<string, unknown> => {
    const [min, max] = LEVEL_RANGES[tier];
    const range = { level: { $gte: min, $lte: max } };
    // Une question sans niveau compte comme niveau 1 (cf. levelColor).
    return tier === "easy" ? { $or: [range, { level: { $exists: false } }, { level: null }] } : range;
};

/**
 * Exécute le plan de `planAutoFill` : un tirage par groupe de créneaux
 * identiques (types, tranche, colonne), questions remises dans l'ordre des
 * créneaux. Visibilité de création : approuvées ou du créateur connecté ;
 * en jeu (userId null) : approuvées seulement.
 */
export async function runAutoFill(req: AutoFillRequest, userId: number | null, deps: AutoFillDeps): Promise<AutoFillResponse> {
    const slots = planAutoFill(req);
    const [wanted, excluded, wantedOneByOne] = await Promise.all([
        deps.tagIds(req.wantedTags),
        deps.tagIds(req.excludedTags),
        Promise.all(req.wantedTags.map((name) => deps.tagIds([name]))),
    ]);
    const unknownTags = req.wantedTags.filter((_, i) => wantedOneByOne[i].length === 0);
    const taken = new Set<number>(req.excludedIds);

    const baseMatch = (slot: AutoFillSlot, tier: LevelTier | null): Record<string, unknown> => {
        // userId null = tirage en jeu : jamais de question privée (ébauche possible).
        const and: Record<string, unknown>[] = [userId === null ? { status: "approved" } : { $or: [{ status: "approved" }, { creator: userId }] }];
        if (tier) and.push(levelFilter(tier));
        const match: Record<string, unknown> = {
            $and: and,
            mode: { $in: slot.modes },
            question_id: { $nin: [...taken] },
        };
        const tags: Record<string, unknown> = {};
        if (req.wantedTags.length > 0) tags.$in = wanted;
        if (excluded.length > 0) tags.$nin = excluded;
        if (Object.keys(tags).length > 0) match.tags = tags;
        if (req.profile === "COUP_PAR_COUP") {
            match["entries.6"] = { $exists: true };
            match["entries.7"] = { $exists: false };
        }
        return match;
    };

    const filled: (any | null)[] = slots.map(() => null);
    const drawGroups = async (indexes: number[], tierOf: (slot: AutoFillSlot) => LevelTier | null) => {
        const groups = new Map<string, number[]>();
        for (const i of indexes) {
            const key = `${slots[i].modes.join(",")}|${tierOf(slots[i])}|${slots[i].column ?? ""}`;
            groups.set(key, [...(groups.get(key) ?? []), i]);
        }
        for (const group of groups.values()) {
            const first = slots[group[0]];
            const drawn = await deps.sample(baseMatch(first, tierOf(first)), group.length);
            drawn.forEach((doc, k) => {
                taken.add(Number(doc.question_id));
                filled[group[k]] = doc;
            });
        }
    };

    await drawGroups(slots.map((_, i) => i), (s) => s.tier);
    if (req.level === "mixed" && req.profile !== "NINE_POINTS") {
        // Tranche épuisée : complétée par n'importe quel niveau.
        await drawGroups(slots.map((_, i) => i).filter((i) => !filled[i]), () => null);
    }

    // 9 points : la position donne la valeur (1, 2, 3 en boucle). Un niveau
    // épuisé décalerait toute la suite : on s'arrête au premier créneau vide.
    if (req.profile === "NINE_POINTS") {
        const firstEmpty = filled.findIndex((doc) => !doc);
        if (firstEmpty >= 0) filled.fill(null, firstEmpty);
    }

    const ordered = slots.map((slot, i) => (filled[i] ? { doc: filled[i], column: slot.column } : null)).filter(Boolean) as { doc: any; column?: "choice" | "free" }[];
    const finalized = await deps.finalize(ordered.map((o) => o.doc));
    const byId = new Map(finalized.map((d: any) => [Number(d.question_id), d]));
    const questions = ordered
        .map((o) => {
            const doc = byId.get(Number(o.doc.question_id));
            return doc ? { ...(doc.toObject?.() ?? doc), ...(o.column ? { column: o.column } : {}) } : null;
        })
        .filter(Boolean);
    return { questions, missing: slots.length - questions.length, ...(unknownTags.length > 0 ? { unknownTags } : {}) };
}

/** Branchement réel : `$sample` Mongo, tags canoniques, noms de tags joints aux questions. */
export function autoFillQuestions(req: AutoFillRequest, userId: number | null): Promise<AutoFillResponse> {
    return runAutoFill(req, userId, {
        sample: (match, size) => QuestionModel.aggregate([{ $match: match }, { $sample: { size } }]),
        tagIds: (names) => tagManager.lookupTagIds(names),
        finalize: (docs) => questionManager.getQuestionsByIds(docs.map((d) => Number(d.question_id))),
    });
}
