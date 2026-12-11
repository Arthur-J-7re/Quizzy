import { fourInARowQuizzError } from "../../shared-types/fourInARow";

const FACE_A_FACE_MIN_QUESTIONS = 30;
import {QuizzModel, ListQuizzModel, GridQuizzModel, PickAndBanQuizzModel, CinqEtagesQuizzModel, ConqueteQuizzModel, TimerQuizzModel, FourInARowQuizzModel, CoupParCoupQuizzModel, FaceAFaceQuizzModel, NinePointsQuizzModel, JokerQuizzModel} from "../Collection/quizz";
import { cinqEtagesQuizzError } from "../../shared-types/cinqEtages";
import { conqueteQuizzError } from "../../shared-types/conquete";
import { jokerCompatibilityError, nextChoiceCount } from "../../shared-types/joker";
import { ninePointsCompatibilityError } from "../../shared-types/ninePoints";
import { QuestionModel } from "../Collection/questions";

import { QuizzMode } from "../Interface/Quizz";
import questionManager from "./questionManager";
import { Socket } from 'socket.io';
import logger from "../utils/logger";
import { isQuizzEffectivelyPublic, getQuizzBlockingCount } from "./publicationStatus";
import { cascadePrivatizeEmissionsUsingQuizz } from "./publicationCascade";
import { createEntityQueryHelpers } from "./entityQueryHelpers";

const {
    getByCreator: getQuizzByCreator,
    getAvailable: getAvailableQuizz,
    getPublic: getPublicQuizz,
    getByIds: getQuizzByIds,
    getCreatorOf: getCreatorOfQuizz,
    getPublicationStatus,
} = createEntityQueryHelpers({
    model: QuizzModel,
    idField: "quizz_id",
    entityLabel: "quizz",
    isEffectivelyPublic: isQuizzEffectivelyPublic,
    getBlockingCount: getQuizzBlockingCount,
});

const createQuizz = async ( data : any) => {
    switch (data.mode){
        case "LIST":
            return createListQuizz(data);
        case "GRID":
            return createGridQuizz(data);
        case "PICKANDBAN":
            return createPickAndBanQuizz(data);
        case "CINQETAGES":
            return createCinqEtagesQuizz(data);
        case "CONQUETE":
            return createConqueteQuizz(data);
        case "TIMER":
            return createTimerQuizz(data);
        case "FOUR_IN_A_ROW":
            return createFourInARowQuizz(data);
        case "COUP_PAR_COUP":
            return createCoupParCoupQuizz(data);
        case "FACE_A_FACE_LIST":
            return createFaceAFaceQuizz(data);
        case "NINE_POINTS":
            return createNinePointsQuizz(data);
        case "JOKER":
            return createJokerQuizz(data);
        default:
            // Mode inconnu : la route traduit ça en 400 plutôt qu'un undefined
            // qui remontait jusqu'au client.
            return {success : false};
    }
};

const createListQuizz = async (data : any) =>{
    try {
        let newQuizz;
                
        newQuizz = await ListQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.LIST,
            tags: data.tags,
            title: data.title,
            private: data.private,
            questions : data.questions,
            answerDurationMs : data.answerDurationMs,
            scoring : data.scoring,
            forcedType : data.forcedType
        });
        logger.debug("après la création List");
        await questionManager.addQuizzToQuestion(data.questions, newQuizz.quizz_id);
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})
        
            
    } catch (error) {
        if (error instanceof Error) {
            console.error(error.message);
        } else {
            console.error("Une erreur inconnue est survenue", error);
        }
        return ({success : false});
    }
}

const updateListQuizzObj = async (quizzObj : any) =>{
    try {
        logger.debug("les infos de l'update", quizzObj);
        logger.debug("l'id", quizzObj.quizz_id);
        const quizzUPdated = await ListQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id},{$set : {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            questions : quizzObj.questions,
            answerDurationMs : quizzObj.answerDurationMs,
            scoring : quizzObj.scoring,
            forcedType : quizzObj.forcedType
        }});
        logger.debug(quizzUPdated);
        await questionManager.addQuizzToQuestion(quizzObj.questionList, quizzObj.quizz_id);
        return({success : true});
    } catch (error) {
        console.error("Erreur lors de l'update du quizz liste", error);
        return({success : false});
    }
}

const createGridQuizz = async (data : any) =>{
    try {
        let newQuizz;
                
        newQuizz = await GridQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.GRID,
            tags: data.tags,
            title: data.title,
            private: data.private,
            themes : data.themes,
            width : data.width,
            height : data.height,
            cellsPerTheme : data.cellsPerTheme,
            neutralQuestions : data.neutralQuestions,
            memorizeDurationMs : data.memorizeDurationMs,
            answerDurationMs : data.answerDurationMs,
            scoring : data.scoring,
            forcedType : data.forcedType
        });
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})


    } catch (error) {
        if (error instanceof Error) {
            console.error(error.message);
        } else {
            console.error("Une erreur inconnue est survenue", error);
        }
        return ({success : false});
    }
}

const updateGridQuizzObj = async (quizzObj : any) =>{
    try {
        logger.debug("les infos de l'update", quizzObj);
        logger.debug("l'id", quizzObj.quizz_id);
        const quizzUPdated = await GridQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id},{$set : {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            themes : quizzObj.themes,
            width : quizzObj.width,
            height : quizzObj.height,
            cellsPerTheme : quizzObj.cellsPerTheme,
            neutralQuestions : quizzObj.neutralQuestions,
            memorizeDurationMs : quizzObj.memorizeDurationMs,
            answerDurationMs : quizzObj.answerDurationMs,
            scoring : quizzObj.scoring,
            forcedType : quizzObj.forcedType
        }});
        logger.debug(quizzUPdated);
        return({success : true});
    } catch (error) {
        console.error("Erreur lors de l'update du quizz grille", error);
        return({success : false});
    }
}

const createPickAndBanQuizz = async (data : any) =>{
    try {
        let newQuizz;
                
        newQuizz = await PickAndBanQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.PICKANDBAN,
            tags: data.tags,
            title: data.title,
            private: data.private,
            themes : data.themes,
            columns : data.columns,
            draftTurnDurationMs : data.draftTurnDurationMs,
            answerDurationMs : data.answerDurationMs,
            scoring : data.scoring,
            forcedType : data.forcedType,
            allowBan : data.allowBan
        });
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})
        
            
    } catch (error) {
        if (error instanceof Error) {
            console.error(error.message);
        } else {
            console.error("Une erreur inconnue est survenue", error);
        }
        return ({success : false});
    }
}

const updatePickAndBanQuizzObj = async (quizzObj : any) =>{
    try {
        logger.debug("les infos de l'update", quizzObj);
        logger.debug("l'id", quizzObj.quizz_id);
        const quizzUPdated = await PickAndBanQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id},{$set : {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            themes : quizzObj.themes,
            columns : quizzObj.columns,
            draftTurnDurationMs : quizzObj.draftTurnDurationMs,
            answerDurationMs : quizzObj.answerDurationMs,
            scoring : quizzObj.scoring,
            forcedType : quizzObj.forcedType,
            allowBan : quizzObj.allowBan
        }});
        logger.debug(quizzUPdated);
        return({success : true});
    } catch (error) {
        console.error("Erreur lors de l'update du quizz pick and ban", error);
        return({success : false});
    }
}

const createCinqEtagesQuizz = async (data : any) =>{
    const error = cinqEtagesQuizzError(data.themes);
    if (error) return { success: false, error };
    try {
        const newQuizz = await CinqEtagesQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.CINQETAGES,
            tags: data.tags,
            title: data.title,
            private: data.private,
            themes : data.themes,
        });
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})
    } catch (error) {
        logger.error("Erreur lors de la création du quizz Cinq Étages", error);
        return ({success : false});
    }
}

const updateCinqEtagesQuizzObj = async (quizzObj : any) =>{
    const error = cinqEtagesQuizzError(quizzObj.themes);
    if (error) return { success: false, error };
    try {
        await CinqEtagesQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id},{$set : {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            themes : quizzObj.themes,
        }});
        return({success : true});
    } catch (error) {
        logger.error("Erreur lors de l'update du quizz Cinq Étages", error);
        return({success : false});
    }
}

// L'indice est validé après trim : on enregistre donc la forme normalisée.
const normalizeConqueteCells = (cells : any) =>
    Array.isArray(cells) ? cells.map((c : any) => ({ question: Number(c.question), hint: String(c.hint).trim() })) : cells;

const createConqueteQuizz = async (data : any) =>{
    const error = conqueteQuizzError(data.size, data.cells);
    if (error) return { success: false, error };
    try {
        const newQuizz = await ConqueteQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.CONQUETE,
            tags: data.tags,
            title: data.title,
            private: data.private,
            size: Number(data.size),
            cells: normalizeConqueteCells(data.cells),
        });
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})
    } catch (error) {
        logger.error("Erreur lors de la création du quizz Conquête", error);
        return ({success : false});
    }
}

const updateConqueteQuizzObj = async (quizzObj : any) =>{
    const error = conqueteQuizzError(quizzObj.size, quizzObj.cells);
    if (error) return { success: false, error };
    try {
        await ConqueteQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id},{$set : {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            size: Number(quizzObj.size),
            cells: normalizeConqueteCells(quizzObj.cells),
        }});
        return({success : true});
    } catch (error) {
        logger.error("Erreur lors de l'update du quizz Conquête", error);
        return({success : false});
    }
}

const createTimerQuizz = async (data : any) =>{
    try {
        let newQuizz;

        newQuizz = await TimerQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.TIMER,
            tags: data.tags,
            title: data.title,
            private: data.private,
            themes : data.themes,
            turnDurationMs : data.turnDurationMs,
            hostModeEnabled : Boolean(data.hostModeEnabled),
            scoring : data.scoring,
            forcedType : data.forcedType
        });
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})

    } catch (error) {
        if (error instanceof Error) {
            console.error(error.message);
        } else {
            console.error("Une erreur inconnue est survenue", error);
        }
        return ({success : false});
    }
}

const updateTimerQuizzObj = async (quizzObj : any) =>{
    try {
        logger.debug("les infos de l'update", quizzObj);
        logger.debug("l'id", quizzObj.quizz_id);
        const quizzUPdated = await TimerQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id},{$set : {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            themes : quizzObj.themes,
            turnDurationMs : quizzObj.turnDurationMs,
            hostModeEnabled : Boolean(quizzObj.hostModeEnabled),
            scoring : quizzObj.scoring,
            forcedType : quizzObj.forcedType
        }});
        logger.debug(quizzUPdated);
        return({success : true});
    } catch (error) {
        console.error("Erreur lors de l'update du quizz timer", error);
        return({success : false});
    }
}

/**
 * Quizz "4 à la suite" (Questions pour un Champion) : réservé à l'éditeur de
 * l'étape "Les Thèmes" du blueprint QPUC, jamais la nav de création générale.
 */
const createFourInARowQuizz = async (data : any) =>{
    try {
        const invalid = fourInARowQuizzError(data.themes ?? [], data.mysteryThemeId);
        if (invalid) return { success: false, error: invalid };
        const newQuizz = await FourInARowQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.FOUR_IN_A_ROW,
            tags: data.tags,
            title: data.title,
            private: data.private,
            themes : data.themes,
            mysteryThemeId : Number(data.mysteryThemeId),
            turnDurationMs : data.turnDurationMs,
            hostModeEnabled : Boolean(data.hostModeEnabled),
            forcedType : data.forcedType
        });
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})

    } catch (error) {
        if (error instanceof Error) {
            console.error(error.message);
        } else {
            console.error("Une erreur inconnue est survenue", error);
        }
        return ({success : false});
    }
}

const updateFourInARowQuizzObj = async (quizzObj : any) =>{
    try {
        const invalid = fourInARowQuizzError(quizzObj.themes ?? [], quizzObj.mysteryThemeId);
        if (invalid) return { success: false, error: invalid };
        const quizzUPdated = await FourInARowQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id},{$set : {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            themes : quizzObj.themes,
            mysteryThemeId : Number(quizzObj.mysteryThemeId),
            turnDurationMs : quizzObj.turnDurationMs,
            hostModeEnabled : Boolean(quizzObj.hostModeEnabled),
            forcedType : quizzObj.forcedType
        }});
        logger.debug(quizzUPdated);
        return({success : true});
    } catch (error) {
        console.error("Erreur lors de l'update du quizz 4 à la suite", error);
        return({success : false});
    }
}

/**
 * Vérifie que chaque id référence bien une question INTRUS à exactement 7
 * entrées — pas un validateur de schéma (la référence vit dans un autre
 * document), donc contrôlé ici avant tout create/update de quizz Coup par
 * Coup. Renvoie un message d'erreur, ou `null` si tout est valide.
 */
const assertOnlyCoupParCoupCompatible = async (questionIds: number[]): Promise<string | null> => {
    if (!questionIds || questionIds.length === 0) return null;
    const found = await QuestionModel.find({ question_id: { $in: questionIds } }).select("question_id mode entries");
    const byId = new Map(found.map((q: any) => [q.question_id, q]));
    for (const id of questionIds) {
        const q: any = byId.get(id);
        if (!q || q.mode !== "INTRUS") return `La question ${id} n'est pas une question Intrus.`;
        if ((q.entries ?? []).length !== 7) return `La question ${id} n'a pas exactement 7 entrées.`;
    }
    return null;
};

/**
 * Même principe qu'`assertOnlyCoupParCoupCompatible` pour un quizz Face à
 * Face : uniquement des questions FACE_A_FACE.
 */
const assertOnlyFaceAFaceCompatible = async (questionIds: number[]): Promise<string | null> => {
    // Même minimum que l'étape du modèle QPUC (minQuestionsRequired : 30).
    if ((questionIds?.length ?? 0) < FACE_A_FACE_MIN_QUESTIONS) return `Un quizz Face à face doit contenir au moins ${FACE_A_FACE_MIN_QUESTIONS} questions.`;
    const found = await QuestionModel.find({ question_id: { $in: questionIds } }).select("question_id mode");
    const byId = new Map(found.map((q: any) => [q.question_id, q]));
    for (const id of questionIds) {
        const q: any = byId.get(id);
        if (!q || q.mode !== "FACE_A_FACE") return `La question ${id} n'est pas une question Face à Face.`;
    }
    return null;
};

/**
 * Quizz "9 points gagnants" : au moins 30 questions FREE/DCC. Le mode d'une
 * question est son discriminator Mongoose, figé après création : aucune
 * édition ne peut la rendre incompatible, donc pas de cascade à prévoir
 * (contrairement au nombre d'entrées Intrus, cf. cascadeIntrusEntryCountChange).
 */
const assertOnlyNinePointsCompatible = async (questionIds: number[]): Promise<string | null> => {
    const found = await QuestionModel.find({ question_id: { $in: questionIds } }).select("question_id mode");
    return ninePointsCompatibilityError(questionIds, new Map(found.map((q: any) => [q.question_id, q.mode])));
};

const createNinePointsQuizz = async (data: any) => {
    try {
        const invalid = await assertOnlyNinePointsCompatible((data.questions ?? []).map(Number));
        if (invalid) return { success: false, error: invalid };

        const newQuizz = await NinePointsQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.NINE_POINTS,
            tags: data.tags,
            title: data.title,
            private: data.private,
            questions: data.questions,
        });
        await questionManager.addQuizzToQuestion(data.questions, newQuizz.quizz_id);
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})
    } catch (error) {
        logger.error("Erreur lors de la création du quizz 9 points gagnants", error);
        return ({success : false});
    }
};

const updateNinePointsQuizzObj = async (quizzObj: any) => {
    try {
        const invalid = await assertOnlyNinePointsCompatible((quizzObj.questions ?? []).map(Number));
        if (invalid) return { success: false, error: invalid };

        await NinePointsQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id }, { $set: {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            questions: quizzObj.questions,
        }});
        await questionManager.addQuizzToQuestion(quizzObj.questions, quizzObj.quizz_id);
        return({success : true});
    } catch (error) {
        logger.error("Erreur lors de l'update du quizz 9 points gagnants", error);
        return({success : false});
    }
};

/**
 * Quizz "Joker en folie" : 2/3 de questions à choix puis 1/3 de réponses
 * libres, au moins 15. Comme pour le 9 points, le mode d'une question est figé
 * après création : pas de cascade sur un changement de type.
 */
const assertOnlyJokerCompatible = async (questionIds: number[], choiceCount: number): Promise<string | null> => {
    const found = await QuestionModel.find({ question_id: { $in: questionIds } }).select("question_id mode");
    return jokerCompatibilityError(questionIds, new Map(found.map((q: any) => [q.question_id, q.mode])), choiceCount);
};

/** Au lancement : un quizz devenu invalide (question supprimée) est refusé avec un message clair. */
const jokerQuizzPlayabilityError = async (quizz: { questions?: number[]; choiceCount?: number }): Promise<string | null> => {
    const error = await assertOnlyJokerCompatible((quizz.questions ?? []).map(Number), Number(quizz.choiceCount ?? 0));
    return error ? `Ce quizz Joker ne respecte plus la composition : ${error}` : null;
};

const createJokerQuizz = async (data: any) => {
    try {
        const questions = (data.questions ?? []).map(Number);
        const choiceCount = Number(data.choiceCount ?? 0);
        const invalid = await assertOnlyJokerCompatible(questions, choiceCount);
        if (invalid) return { success: false, error: invalid };

        const newQuizz = await JokerQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.JOKER,
            tags: data.tags,
            title: data.title,
            private: data.private,
            questions,
            choiceCount,
        });
        await questionManager.addQuizzToQuestion(questions, newQuizz.quizz_id);
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})
    } catch (error) {
        logger.error("Erreur lors de la création du quizz Joker en folie", error);
        return ({success : false});
    }
};

const updateJokerQuizzObj = async (quizzObj: any) => {
    try {
        const questions = (quizzObj.questions ?? []).map(Number);
        const choiceCount = Number(quizzObj.choiceCount ?? 0);
        const invalid = await assertOnlyJokerCompatible(questions, choiceCount);
        if (invalid) return { success: false, error: invalid };

        await JokerQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id }, { $set: {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            questions,
            choiceCount,
        }});
        await questionManager.addQuizzToQuestion(questions, quizzObj.quizz_id);
        return({success : true});
    } catch (error) {
        logger.error("Erreur lors de l'update du quizz Joker en folie", error);
        return({success : false});
    }
};

const createCoupParCoupQuizz = async (data: any) => {
    try {
        const invalid = await assertOnlyCoupParCoupCompatible((data.questions ?? []).map(Number));
        if (invalid) return { success: false, error: invalid };

        const newQuizz = await CoupParCoupQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.COUP_PAR_COUP,
            tags: data.tags,
            title: data.title,
            private: data.private,
            questions: data.questions,
            answerDurationMs: data.answerDurationMs,
            scoring: data.scoring,
        });
        await questionManager.addQuizzToQuestion(data.questions, newQuizz.quizz_id);
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})
    } catch (error) {
        if (error instanceof Error) {
            console.error(error.message);
        } else {
            console.error("Une erreur inconnue est survenue", error);
        }
        return ({success : false});
    }
};

const updateCoupParCoupQuizzObj = async (quizzObj: any) => {
    try {
        const invalid = await assertOnlyCoupParCoupCompatible((quizzObj.questions ?? []).map(Number));
        if (invalid) return { success: false, error: invalid };

        await CoupParCoupQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id }, { $set: {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            questions: quizzObj.questions,
            answerDurationMs: quizzObj.answerDurationMs,
            scoring: quizzObj.scoring,
        }});
        await questionManager.addQuizzToQuestion(quizzObj.questions, quizzObj.quizz_id);
        return({success : true});
    } catch (error) {
        console.error("Erreur lors de l'update du quizz coup par coup", error);
        return({success : false});
    }
};

const createFaceAFaceQuizz = async (data: any) => {
    try {
        const invalid = await assertOnlyFaceAFaceCompatible((data.questions ?? []).map(Number));
        if (invalid) return { success: false, error: invalid };

        const newQuizz = await FaceAFaceQuizzModel.create({
            creator: Number(data.creator),
            mode: QuizzMode.FACE_A_FACE,
            tags: data.tags,
            title: data.title,
            private: data.private,
            questions: data.questions,
            answerDurationMs: data.answerDurationMs,
            scoring: data.scoring,
        });
        await questionManager.addQuizzToQuestion(data.questions, newQuizz.quizz_id);
        return ({success : true, quizz_id : newQuizz.quizz_id, creator:newQuizz.creator})
    } catch (error) {
        if (error instanceof Error) {
            console.error(error.message);
        } else {
            console.error("Une erreur inconnue est survenue", error);
        }
        return ({success : false});
    }
};

const updateFaceAFaceQuizzObj = async (quizzObj: any) => {
    try {
        const invalid = await assertOnlyFaceAFaceCompatible((quizzObj.questions ?? []).map(Number));
        if (invalid) return { success: false, error: invalid };

        await FaceAFaceQuizzModel.updateOne({ quizz_id: quizzObj.quizz_id }, { $set: {
            tags: quizzObj.tags,
            title: quizzObj.title,
            private: quizzObj.private,
            questions: quizzObj.questions,
            answerDurationMs: quizzObj.answerDurationMs,
            scoring: quizzObj.scoring,
        }});
        await questionManager.addQuizzToQuestion(quizzObj.questions, quizzObj.quizz_id);
        return({success : true});
    } catch (error) {
        console.error("Erreur lors de l'update du quizz face à face", error);
        return({success : false});
    }
}

/**
 * Une édition de question INTRUS qui change son nombre d'entrées (donc plus
 * 7) casse l'invariant d'un quizz Coup par Coup qui la référencerait : on la
 * retire de tous, plutôt que de laisser le quizz silencieusement incohérent
 * avec sa propre règle de création — cf. questionManager.updateIntrusQuestion.
 */
const cascadeIntrusEntryCountChange = async (question_id: number, entries: string[]) => {
    if ((entries ?? []).length === 7) return { success: true };
    try {
        await CoupParCoupQuizzModel.updateMany(
            { questions: question_id },
            { $pull: { questions: question_id } }
        );
        return { success: true };
    } catch (error) {
        console.error("Erreur lors du retrait en cascade d'une question Intrus du quizz coup par coup", error);
        return { success: false };
    }
}

/**
 * Rattache une question fraîchement créée à des quizz lists existantes (cf.
 * création de question, action "créer et ajouter"). `ListQuizzModel` est un
 * discriminator Mongoose scopé sur `mode: "LIST"` : un quizz_id d'un autre
 * mode (Grid, PickAndBan...) ne matche jamais, donc ce filtre restreint déjà
 * naturellement l'attache aux quizz "liste plate" sans vérification à part.
 * Filtré par `creator` : un quizz_id qui n'appartient pas à l'appelant est
 * simplement ignoré (`matchedCount === 0`) plutôt que de faire échouer tout
 * le lot.
 */
const attachQuestionToLists = async (quizzIds: number[], question_id: number, creator: number) => {
    return Promise.all(quizzIds.map(async (quizz_id) => {
        try {
            const result = await ListQuizzModel.updateOne(
                { quizz_id, creator },
                { $addToSet: { questions: question_id } }
            );
            if (result.matchedCount === 0) {
                return { quizz_id, success: false };
            }
            await questionManager.addQuizzToQuestion([question_id], quizz_id);
            return { quizz_id, success: true, publicationStatus: await getPublicationStatus(quizz_id) };
        } catch (error) {
            logger.error("erreur lors du rattachement de la question à la quizz list", error);
            return { quizz_id, success: false };
        }
    }));
};

const updateQuizz = async (information : any) =>{
    logger.debug("on modifie le quizz");
    try {
        let quizzObj = information;
        const updateByMode: Record<string, (obj: any) => Promise<{ success: boolean }>> = {
            LIST: updateListQuizzObj,
            GRID: updateGridQuizzObj,
            PICKANDBAN: updatePickAndBanQuizzObj,
            CINQETAGES: updateCinqEtagesQuizzObj,
            CONQUETE: updateConqueteQuizzObj,
            TIMER: updateTimerQuizzObj,
            FOUR_IN_A_ROW: updateFourInARowQuizzObj,
            COUP_PAR_COUP: updateCoupParCoupQuizzObj,
            FACE_A_FACE_LIST: updateFaceAFaceQuizzObj,
            NINE_POINTS: updateNinePointsQuizzObj,
            JOKER: updateJokerQuizzObj,
        };
        const update = updateByMode[information.mode];
        if (!update) {
            return ({success:false});
        }
        const retour = await update(quizzObj);
        if (retour.success && quizzObj.private) {
            // Privatisation manuelle : les émissions qui dépendaient de ce
            // quizz public doivent repasser privées aussi (cf. ROADMAP.md,
            // Phase 4) — no-op si rien n'en dépendait ou s'il était déjà privé.
            await cascadePrivatizeEmissionsUsingQuizz([Number(quizzObj.quizz_id)]);
        }
        return retour;
    } catch (error){
        if (error instanceof Error) {
            console.error(error.message);
        } else {
            console.error("Une erreur inconnue est survenue", error);
        }
        return({success : false});
    }
};


const deleteQuizz = async (quizzId : string | number) => {
    try {
        const questionsToUpdate =await getQuestionsOfQuizz(Number(quizzId));
        await QuizzModel.deleteOne({quizz_id : quizzId});
        if (questionsToUpdate){
            await questionManager.handleDeletedQuizz(questionsToUpdate, Number(quizzId));
        }
        // Toute émission publique dont une étape référençait ce quizz devient
        // injouable immédiatement (résolu en direct au lancement, pas une
        // copie figée) — cf. ROADMAP.md, Phase 4.
        await cascadePrivatizeEmissionsUsingQuizz([Number(quizzId)]);
        return ({success : true});
    } catch (error) {
        console.error("error de la suprression du quizz : " + quizzId, error);
        return ({success : false});
    }
};

const handleDeletedQuestion = async (quizzIds: number[], question_id: number) => {
    try {
        await Promise.all(quizzIds.map(async (quizz_id: number) => {
            // `questions` n'existe que sur le schéma discriminator LIST : passer
            // par le modèle de base `QuizzModel` fait taire silencieusement le
            // $pull (mode strict Mongoose, champ inconnu du schéma de base).
            await ListQuizzModel.updateOne(
                { quizz_id: quizz_id },
                { $pull: { questions: question_id } }
            );
            // Quizz Joker : discriminator distinct (le $pull ci-dessus ne le
            // vise pas) et `choiceCount` à recalculer si la question supprimée
            // était dans la colonne à choix.
            const joker = await JokerQuizzModel.findOne({ quizz_id });
            if (joker) {
                await JokerQuizzModel.updateOne({ quizz_id }, {
                    $set: { choiceCount: nextChoiceCount(joker.questions.map(Number), Number(joker.choiceCount), question_id) },
                    $pull: { questions: question_id },
                });
            }
        }));
        return { success: true };
    } catch (error) {
        console.error("Erreur dans l'update des questions après la suppression d'un quizz", error);
        return { success: false };
    }
};

const getQuestionsOfQuizz = async (id : number) => {
    const retour = await  ListQuizzModel.findOne().where("quizz_id").equals(id);
    return retour?.questions;
};
/** Quizz LIST complet (questions, durée de réponse). */
const getListQuizz = async (id : number) => {
    return await ListQuizzModel.findOne().where("quizz_id").equals(id);
};

/** Quizz TIMER complet (thèmes, durée de tour). */
const getTimerQuizz = async (id : number) => {
    return await TimerQuizzModel.findOne().where("quizz_id").equals(id);
};

/** Quizz "4 à la suite" complet (4 thèmes, id du thème mystère). */
const getFourInARowQuizz = async (id : number) => {
    return await FourInARowQuizzModel.findOne().where("quizz_id").equals(id);
};

/**
 * Une étape TIMER référence soit un quizz Timer classique, soit un quizz
 * "4 à la suite" (blueprint QPUC) — les 2 discriminators visés par
 * `EMISSION_STEP_EDITOR_MODES`. On lit d'abord le `mode` réel via le modèle
 * de base avant de requêter le bon discriminator (indispensable pour que les
 * champs propres au discriminator, comme `themes`, soient bien hydratés).
 */
const getTimerOrFourInARowQuizz = async (id: number) => {
    const base = await QuizzModel.findOne().where("quizz_id").equals(id).select("mode");
    if (!base) return null;
    return base.mode === QuizzMode.FOUR_IN_A_ROW ? getFourInARowQuizz(id) : getTimerQuizz(id);
};

/** Quizz "Coup par Coup" complet (questions Intrus, durée de réponse). */
const getCoupParCoupQuizz = async (id: number) => {
    return await CoupParCoupQuizzModel.findOne().where("quizz_id").equals(id);
};

/** Quizz "9 points gagnants" complet (questions à réponse libre). */
const getNinePointsQuizz = async (id: number) => {
    return await NinePointsQuizzModel.findOne().where("quizz_id").equals(id);
};

/** Quizz "Joker en folie" complet (questions, choiceCount). */
const getJokerQuizz = async (id: number) => {
    return await JokerQuizzModel.findOne().where("quizz_id").equals(id);
};

/** Quizz "Face à Face" complet (questions Face à Face, durée de réponse). */
const getFaceAFaceQuizz = async (id: number) => {
    return await FaceAFaceQuizzModel.findOne().where("quizz_id").equals(id);
};

/**
 * Une étape LIST ou DUEL (cf. Thread.startList/startDuel) référence un
 * quizz LIST classique, ou l'un des 2 discriminators réservés à un
 * blueprint : "Coup par Coup" (12 Coups de Midi) ou "Face à Face" (QPUC) —
 * même principe que `getTimerOrFourInARowQuizz` ci-dessus. ListGame/DuelGame
 * n'ont besoin d'aucun changement : les 3 discriminators partagent la même
 * forme (`questions`, `answerDurationMs`, `scoring`).
 */
const getListFamilyQuizz = async (id: number) => {
    const base = await QuizzModel.findOne().where("quizz_id").equals(id).select("mode");
    if (!base) return null;
    if (base.mode === QuizzMode.COUP_PAR_COUP) return getCoupParCoupQuizz(id);
    if (base.mode === QuizzMode.FACE_A_FACE) return getFaceAFaceQuizz(id);
    if (base.mode === QuizzMode.NINE_POINTS) return getNinePointsQuizz(id);
    if (base.mode === QuizzMode.JOKER) return getJokerQuizz(id);
    return getListQuizz(id);
};

/** Quizz GRID complet (thèmes, dimensions, questions neutres). */
const getGridQuizz = async (id : number) => {
    return await GridQuizzModel.findOne().where("quizz_id").equals(id);
};

/** Quizz PICKANDBAN complet (thèmes avec leurs images et questions). */
const getPickAndBanQuizz = async (id : number) => {
    return await PickAndBanQuizzModel.findOne().where("quizz_id").equals(id);
};

const getCinqEtagesQuizz = async (id : number) => {
    return await CinqEtagesQuizzModel.findOne().where("quizz_id").equals(id);
};

const getConqueteQuizz = async (id : number) => {
    return await ConqueteQuizzModel.findOne().where("quizz_id").equals(id);
};

export default{createQuizz,updateQuizz,attachQuestionToLists,deleteQuizz,
handleDeletedQuestion, getQuestionsOfQuizz,getPublicQuizz,
getQuizzByCreator, getAvailableQuizz, getQuizzByIds, getCreatorOfQuizz, getListQuizz, getGridQuizz, getPickAndBanQuizz, getCinqEtagesQuizz, getConqueteQuizz, getTimerQuizz,
getFourInARowQuizz, getTimerOrFourInARowQuizz,
getCoupParCoupQuizz, getFaceAFaceQuizz, getNinePointsQuizz, getJokerQuizz, jokerQuizzPlayabilityError, getListFamilyQuizz, cascadeIntrusEntryCountChange,
getPublicationStatus};