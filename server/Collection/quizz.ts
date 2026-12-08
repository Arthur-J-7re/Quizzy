import mongoose from "../db";
import { Document } from "mongoose";
import { QuizzMode, Quizz, ListQuizz, GridQuizz, PickAndBanQuizz, CinqEtagesQuizz, ConqueteQuizz, TimerQuizz, FourInARowQuizz, CoupParCoupQuizz, FaceAFaceQuizz, NinePointsQuizz, JokerQuizz} from "../Interface/Quizz";
import { EmbeddedThemeSchema } from "./theme";
import { CHALLENGE_STATUSES } from "../../shared-types/solo";

const AutoIncrement = require('mongoose-sequence')(mongoose);
const QuizzSchema = new mongoose.Schema({
    quizz_id: Number, 
    creator: Number,
    title : String,
    private : Boolean,
    mode: { type: String, enum: Object.values(QuizzMode), required: true },
    played :{type: Number, default : 0},
    best_players : {type:[Number],default : []},
    tags :{type : [String], default : []},
    createdAt: { type: Date, default: Date.now },
});

QuizzSchema.plugin(AutoIncrement, { inc_field: 'quizz_id' });
QuizzSchema.index({ quizz_id: 1 }, { unique: true });
QuizzSchema.index({ creator: 1 });

export type QuizzDocument = Document & Quizz;
export type ListQuizzDocument = Document & ListQuizz;
export type GridQuizzDocument = Document & GridQuizz;
export type PickAndBanQuizzDocument = Document & PickAndBanQuizz;
export type CinqEtagesQuizzDocument = Document & CinqEtagesQuizz;
export type ConqueteQuizzDocument = Document & ConqueteQuizz;
export type TimerQuizzDocument = Document & TimerQuizz;
export type FourInARowQuizzDocument = Document & FourInARowQuizz;
export type CoupParCoupQuizzDocument = Document & CoupParCoupQuizz;
export type FaceAFaceQuizzDocument = Document & FaceAFaceQuizz;
export type NinePointsQuizzDocument = Document & NinePointsQuizz;
export type JokerQuizzDocument = Document & JokerQuizz;

export const QuizzModel = mongoose.model("Quizz",QuizzSchema);

const ForcedTypeField = { type: String, enum: ["ALL", "QCM", "CASH"], default: "ALL" };

export const ListQuizzModel = QuizzModel.discriminator<ListQuizzDocument>(
    "LIST",
    new mongoose.Schema({
        questions : {type :[Number], default : []},
        answerDurationMs : {type : Number, default : 20000},
        scoring : {
            correctPoints : {type : Number, default : 1},
            wrongPoints : {type : Number, default : 0},
        },
        forcedType : ForcedTypeField,
        // Défi (cf. function/challengeManager.ts) : modération propre au quizz Liste.
        challenge : {type : String, enum : CHALLENGE_STATUSES, default : "none"},
        challengeRejectReason : String,
        challengeApprovedAt : Date,
    })
);

export const GridQuizzModel = QuizzModel.discriminator<GridQuizzDocument>(
    "GRID",
    new mongoose.Schema({
        themes : {type :[EmbeddedThemeSchema], default : []},
        width : {type : Number, default : 4},
        height : {type : Number, default : 4},
        cellsPerTheme : {type : Number, default : 3},
        neutralQuestions : {type : [Number], default : []},
        memorizeDurationMs : {type : Number, default : 8000},
        answerDurationMs : {type : Number, default : 20000},
        scoring : {
            correctPoints : {type : Number, default : 1},
            wrongPoints : {type : Number, default : 0},
        },
        forcedType : ForcedTypeField,
    })
);

export const PickAndBanQuizzModel = QuizzModel.discriminator<PickAndBanQuizzDocument>(
    "PICKANDBAN",
    new mongoose.Schema({
        themes : {type :[EmbeddedThemeSchema], default : []},
        columns : {type : Number, default : 6},
        draftTurnDurationMs : {type : Number, default : 20000},
        answerDurationMs : {type : Number, default : 20000},
        scoring : {
            correctPoints : {type : Number, default : 1},
            wrongPoints : {type : Number, default : 0},
            dccPoints : {
                cash : {type : Number, default : 5},
                carre : {type : Number, default : 3},
                duo : {type : Number, default : 1},
            },
        },
        forcedType : ForcedTypeField,
        allowBan : {type : Boolean, default : true},
    })
);

export const CinqEtagesQuizzModel = QuizzModel.discriminator<CinqEtagesQuizzDocument>(
    "CINQETAGES",
    new mongoose.Schema({
        themes : {type :[EmbeddedThemeSchema], default : []},
    })
);

export const ConqueteQuizzModel = QuizzModel.discriminator<ConqueteQuizzDocument>(
    "CONQUETE",
    new mongoose.Schema({
        size : Number,
        cells : [new mongoose.Schema({ question : Number, hint : String }, { _id : false })],
    })
);

export const TimerQuizzModel = QuizzModel.discriminator<TimerQuizzDocument>(
    "TIMER",
    new mongoose.Schema({
        themes : {type :[EmbeddedThemeSchema], default : []},
        turnDurationMs : {type : Number, default : 100000},
        hostModeEnabled : {type : Boolean, default : false},
        scoring : {
            correctPoints : {type : Number, default : 1},
            wrongPoints : {type : Number, default : 0},
            streakBonus : {
                everyN : {type : Number, default : 2},
                bonusPoints : {type : Number, default : 1},
            },
        },
        forcedType : ForcedTypeField,
    })
);

/**
 * Round "4 à la suite" (Questions pour un Champion) : pas de nav de création
 * générale, réservé à l'éditeur de l'étape "Les Thèmes" du blueprint QPUC
 * (cf. shared-types/emission.ts). Pas de `scoring` : le score est toujours le
 * plus long streak d'affilée (cf. FourInARowTimerGame), jamais configurable.
 */
export const FourInARowQuizzModel = QuizzModel.discriminator<FourInARowQuizzDocument>(
    "FOUR_IN_A_ROW",
    new mongoose.Schema({
        themes : {type :[EmbeddedThemeSchema], default : []},
        mysteryThemeId : {type : Number, required : true},
        turnDurationMs : {type : Number, default : 90000},
        hostModeEnabled : {type : Boolean, default : false},
        forcedType : ForcedTypeField,
    })
);

/**
 * Round "Coup par Coup" (12 Coups de Midi) : rejoue ListGame tel quel, mais
 * `questions` n'est censé contenir QUE des ids de questions INTRUS à
 * exactement 7 entrées — vérifié en amont côté quizzManager (pas un
 * validateur de schéma, cf. quizzManager.assertOnlyCoupParCoupCompatible),
 * pas un nav de création générale (réservé au blueprint "12 Coups de Midi").
 */
export const CoupParCoupQuizzModel = QuizzModel.discriminator<CoupParCoupQuizzDocument>(
    "COUP_PAR_COUP",
    new mongoose.Schema({
        questions : {type :[Number], default : []},
        answerDurationMs : {type : Number, default : 20000},
        scoring : {
            correctPoints : {type : Number, default : 1},
            wrongPoints : {type : Number, default : 0},
        },
    })
);

/**
 * Round "Face à Face" (Questions pour un Champion) : rejoue ListGame/DuelGame
 * tel quel, mais `questions` n'est censé contenir QUE des ids de questions
 * FACE_A_FACE (cf. quizzManager.assertOnlyFaceAFaceCompatible) — pas de nav
 * de création générale, réservé au blueprint QPUC.
 */
export const FaceAFaceQuizzModel = QuizzModel.discriminator<FaceAFaceQuizzDocument>(
    "FACE_A_FACE_LIST", // pas "FACE_A_FACE" : collision de nom avec le discriminator Question (cf. Interface/Quizz.ts, QuizzMode.FACE_A_FACE)
    new mongoose.Schema({
        questions : {type :[Number], default : []},
        answerDurationMs : {type : Number, default : 20000},
        scoring : {
            correctPoints : {type : Number, default : 1},
            wrongPoints : {type : Number, default : 0},
        },
    })
);


/**
 * Round "Les 9 points gagnants" (Questions pour un Champion) : questions à
 * réponse libre uniquement, au moins 30 (cf. quizzManager.assertOnlyNinePointsCompatible).
 * Pas de nav de création générale, réservé au blueprint QPUC.
 */
export const NinePointsQuizzModel = QuizzModel.discriminator<NinePointsQuizzDocument>(
    "NINE_POINTS",
    new mongoose.Schema({
        questions : {type :[Number], default : []},
    })
);

/**
 * Mode "Joker en folie" : questions à choix d'abord (`choiceCount`), puis
 * réponses libres — composition vérifiée par quizzManager.assertOnlyJokerCompatible.
 */
export const JokerQuizzModel = QuizzModel.discriminator<JokerQuizzDocument>(
    "JOKER",
    new mongoose.Schema({
        questions : {type :[Number], default : []},
        choiceCount : {type : Number, default : 0},
    })
);
