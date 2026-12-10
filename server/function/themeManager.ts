import { folderUpdate } from "./folderUpdate";
import { ThemeModel } from "../Collection/theme";
import logger from "../utils/logger";
import themeTagManager from "./themeTagManager";
import { isThemeEffectivelyPublic, getThemeBlockingCount } from "./publicationStatus";
import { createEntityQueryHelpers } from "./entityQueryHelpers";

/** Un thème avec moins de `min` questions ne peut illustrer le mode qui l'embarque (ex. `cellsPerTheme` en Grid) — filtré en amont plutôt que côté client. */
const minQuestionsFilter = (min: number): Record<string, unknown> => ({
    $expr: { $gte: [{ $size: "$questions" }, min] },
});

const folderFilter = (folder?: number | "none"): Record<string, unknown> => {
    if (folder === "none") return { folder_id: { $exists: false } };
    if (folder !== undefined) return { folder_id: folder };
    return {};
};

const {
    getByCreator: getThemesByCreatorRaw,
    getAvailable: getAvailableThemesRaw,
    getPublic: getPublicThemesRaw,
    getByIds: getThemesByIds,
    getCreatorOf: getCreatorOfTheme,
    getPublicationStatus,
} = createEntityQueryHelpers({
    model: ThemeModel,
    idField: "theme_id",
    entityLabel: "thèmes",
    isEffectivelyPublic: isThemeEffectivelyPublic,
    getBlockingCount: getThemeBlockingCount,
});

const getThemeByCreator = (creator_id: number, min: number, folder?: number | "none") =>
    getThemesByCreatorRaw(creator_id, { ...minQuestionsFilter(min), ...folderFilter(folder) });

const getPublicThemes = (min: number) => getPublicThemesRaw(minQuestionsFilter(min));

const getAvailableThemes = (id: number, min: number) => getAvailableThemesRaw(id, minQuestionsFilter(min));

const create = async (data : any) =>{
    logger.debug("tentative de création de theme avec la data : ", data);
    try {
        const newTheme = await ThemeModel.create({
            imgOrString: data.imgOrString || false,
            img: data.img,
            title: data.title,
            creator: data.creator,
            private: data.private,
            questions: data.questions || [],
            tags: await themeTagManager.canonicalize(data.tags || []),
            folder_id: Number.isInteger(data.folder_id) ? data.folder_id : undefined,
        });
        return ({success : true, theme:newTheme})
    } catch (error) {
        return ({success : false});
    }
}

const update = async (data : any) =>{
    try {
        await ThemeModel.updateOne({theme_id: data.theme_id}, folderUpdate("folder_id", data.folder_id, {
            imgOrString: data.imgOrString,
            img: data.img,
            title: data.title,
            private: data.private,
            questions: data.questions || [],
            tags: await themeTagManager.canonicalize(data.tags || []),
        }));
        return ({success : true})
    } catch (error) {
        return ({success : false});
    }
}

/**
 * Rattache une question fraîchement créée à des thèmes existants (cf.
 * création de question, action "créer et ajouter"). Filtré par `creator` :
 * un theme_id qui n'appartient pas à l'appelant est simplement ignoré
 * (`matchedCount === 0`) plutôt que de faire échouer tout le lot.
 * `publicationStatus` renvoyé pour feedback immédiat côté client (cf.
 * ROADMAP.md, Phase 3 : la cascade est calculée à la lecture, rien à
 * "déclencher" à part relire l'état juste après l'attache).
 */
const attachQuestion = async (themeIds: number[], question_id: number, creator: number) => {
    return Promise.all(themeIds.map(async (theme_id) => {
        try {
            const result = await ThemeModel.updateOne(
                { theme_id, creator },
                { $addToSet: { questions: question_id } }
            );
            if (result.matchedCount === 0) {
                return { theme_id, success: false };
            }
            return { theme_id, success: true, publicationStatus: await getPublicationStatus(theme_id) };
        } catch (error) {
            logger.error("erreur lors du rattachement de la question au thème", error);
            return { theme_id, success: false };
        }
    }));
};

const deleteTheme = async (theme_id : number) =>{
    try {
        await ThemeModel.deleteOne({theme_id: theme_id});
        
        return ({success : true})
    } catch (error) {
        return ({success : false});
    }
}

const getThemeById = async (theme_id : number) =>{
    try {
        return await ThemeModel.findOne({theme_id: theme_id});    
    } catch (error) {
        return null;
    }
}

/** Range des thèmes dans un dossier (ou les en sort). */
const moveToFolder = async (theme_ids: number[], folder_id: number | null) => {
    await ThemeModel.updateMany(
        { theme_id: { $in: theme_ids } },
        folder_id === null ? { $unset: { folder_id: "" } } : { $set: { folder_id } },
    );
    return { success: true };
};

export default{
    moveToFolder,
    create,
    update,
    attachQuestion,
    deleteTheme,
    getThemeById,
    getThemesByIds,
    getThemeByCreator,
    getCreatorOfTheme,
    getPublicThemes,
    getAvailableThemes,
    getPublicationStatus,
}