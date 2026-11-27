import { ThemeTagModel } from "../Collection/themeTag";
import { ThemeModel } from "../Collection/theme";
import { normalizeThemeTags } from "../../shared-types/autoFill";
import logger from "../utils/logger";

/**
 * Enregistre un nom canonique. `create()`, jamais un upsert : le plugin
 * mongoose-sequence qui pose `theme_tag_id` ne tourne que sur save (cf.
 * tagManager.resolveOneTag).
 */
const ensureOne = async (name: string): Promise<void> => {
    if (await ThemeTagModel.exists({ name })) return;
    try {
        await ThemeTagModel.create({ name });
    } catch (error: any) {
        // Course : créé entre-temps par un autre appel (index unique).
        if (error?.code !== 11000) throw error;
    }
};

/** Normalise les tags d'un thème et les enregistre comme tags de thème canoniques. */
const canonicalize = async (names: string[]): Promise<string[]> => {
    const normalized = normalizeThemeTags(names ?? []);
    await Promise.all(normalized.map(ensureOne));
    return normalized;
};

/** Tous les tags de thème avec leur nombre de thèmes, du plus utilisé au moins utilisé (sélecteur). */
const getAllThemeTags = async () => {
    try {
        const [tags, counts] = await Promise.all([
            ThemeTagModel.find(),
            ThemeModel.aggregate([{ $unwind: "$tags" }, { $group: { _id: "$tags", count: { $sum: 1 } } }]),
        ]);
        const countByName = new Map(counts.map((c) => [c._id, c.count]));
        return tags
            .map((t) => ({ theme_tag_id: t.theme_tag_id, name: t.name, themeCount: countByName.get(t.name) ?? 0 }))
            .sort((a, b) => b.themeCount - a.themeCount || a.name.localeCompare(b.name));
    } catch (error) {
        logger.error("erreur lors de la récupération des tags de thème", error);
        return [];
    }
};

export default { canonicalize, getAllThemeTags };
