import mongoose from "../db";
import { Document } from "mongoose";
import { QuestionMode } from "../Interface/Question";
import { Question } from "../Interface/Question";
import { QUESTION_STATUS_VALUES } from "../../shared-types/questionStatus";
const AutoIncrement = require("mongoose-sequence")(mongoose);



const Answers4 = {
    ans1: { type: String, required: true },
    ans2: { type: String, required: true },
    ans3: { type: String, required: true },
    ans4: { type: String, required: true },
};

export type QuestionDocument = Document & Question;

const QuestionSchema = new mongoose.Schema<QuestionDocument>({
    question_id: Number,
    creator: { type: Number, required: true },
    mode: { type: String, enum: Object.values(QuestionMode), required: true },
    title: { type: String, required: true },
    status: { type: String, enum: QUESTION_STATUS_VALUES, default: "private" },
    rejectionReason: { type: String },
    reviewingBy: { type: Number },
    reviewingAt: { type: Date },
    quizz: { type: [Number], default: [] },
    playlist: { type: [Number], default: [] },
    level: Number,
    report: { type: [{ date: Date, reporter: Number }], default: [] },
    played: { type: Number, default: 0 },
    succeed: { type: Number, default: 0 },
    // Ids canoniques (cf. Collection/tag.ts) : le texte libre saisi par le
    // créateur est résolu en amont par tagManager.resolveTags, jamais stocké
    // directement ici (harmonisation de casse SPORT/sport/Sport -> un seul tag).
    tags: { type: [Number], default: [] },
    folder_id: { type: Number, required: false },
    // Posé à la première approbation : un succès « question validée » ne se gagne qu'une fois par question.
    approvalCounted: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
});

QuestionSchema.plugin(AutoIncrement, { inc_field: "question_id" });
QuestionSchema.index({ question_id: 1 }, { unique: true });
QuestionSchema.index({ creator: 1 });

export const QuestionModel = mongoose.model("Question", QuestionSchema);

export const QCMModel = QuestionModel.discriminator<QuestionDocument>(
    "QCM",
    new mongoose.Schema({
        choices: Answers4,
        answer: { type: Number, required: true },
    })
);

export const FreeModel = QuestionModel.discriminator<QuestionDocument>(
    "FREE",
    new mongoose.Schema({
        answers: { type: [String], required: true },
    })
);

export const DCCModel = QuestionModel.discriminator<QuestionDocument>(
    "DCC",
    new mongoose.Schema({
        carre: Answers4,
        cash: { type: [String], required: true },
        duo: { type: Number, required: true },
        answer: { type: Number, required: true },
    })
);

export const VFModel = QuestionModel.discriminator<QuestionDocument>(
    "VF",
    new mongoose.Schema({
        truth: { type: Boolean, required: true },
    })
);

/**
 * Round "Coup par Coup" (12 Coups de Midi) : `title` porte la formulation
 * "point commun", `qcmTitle` la formulation inversée pour la transformation
 * QCM (cf. threadHelper.resolveIntrusAsQcm). `entries.length` n'est PAS
 * contraint ici : c'est le quizz "Coup par Coup" (cf. Collection/quizz.ts)
 * qui exige exactement 7 entrées pour toute question qu'il référence, et une
 * édition qui en change le nombre cascade hors de ce quizz (cf.
 * quizzManager.cascadeIntrusEntryCountChange).
 */
export const IntrusModel = QuestionModel.discriminator<QuestionDocument>(
    "INTRUS",
    new mongoose.Schema({
        entries: { type: [String], required: true },
        intrusIndex: { type: Number, required: true },
        qcmTitle: { type: String, required: true },
    })
);

/**
 * Round "Face à Face" (Questions pour un Champion) : 4 indices révélés un à
 * la fois (le plus difficile en premier), réponse libre comme FREE une fois
 * un indice affiché — réservée au blueprint QPUC (cf. FaceAFaceDuelGame).
 */
export const FaceAFaceModel = QuestionModel.discriminator<QuestionDocument>(
    "FACE_A_FACE",
    new mongoose.Schema({
        clues: {
            type: [String],
            required: true,
            validate: { validator: (arr: string[]) => arr.length === 4, message: "Il faut exactement 4 indices." },
        },
        answers: { type: [String], required: true },
    })
);
