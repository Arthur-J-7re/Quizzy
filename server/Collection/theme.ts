import mongoose from "mongoose";
import { Document } from "mongoose";
import { Theme, THEME_FOLDER_VALUES } from "../Interface/Theme";

const AutoIncrement = require('mongoose-sequence')(mongoose);
export type ThemeDocument = Document & Theme;
const themeFields = {
    theme_id: Number,
    creator: Number,
    private: Boolean,
    imgOrString: { type: Boolean, default: false },
    img: { type: String },
    title: { type: String, required: true },
    questions: { type: [Number], default: [] },
    tags: { type: [String], default: [] },
    // Facet de filtre fixe, purement indicatif (cf. shared-types/theme.ts) :
    // absent = "sans dossier".
    folder: { type: String, enum: THEME_FOLDER_VALUES, required: false },
    // Ce schéma est aussi embarqué comme sous-document dans les quizz Grid/
    // PickAndBan/CinqEtages/Timer (quizz.ts) : sur une copie embarquée, cette
    // date représente le moment de l'embarquement, pas celle du thème de
    // bibliothèque d'origine — comportement attendu, pas un bug.
    createdAt: { type: Date, default: Date.now },
};

/** Thème de bibliothèque : `theme_id` attribué automatiquement. */
export const ThemeSchema = new mongoose.Schema(themeFields);
ThemeSchema.plugin(AutoIncrement, { inc_field: 'theme_id' });
ThemeSchema.index({ theme_id: 1 }, { unique: true });
ThemeSchema.index({ creator: 1 });

/**
 * Copie d'un thème embarquée dans un quizz (Grid/PickAndBan/CinqEtages/Timer/
 * 4 à la suite) : mêmes champs, SANS le plugin d'auto-incrément. Avec, chaque
 * copie recevait un nouveau theme_id à l'enregistrement du quizz : l'éditeur ne
 * retrouvait plus ses thèmes et le thème mystère pointait à côté.
 */
export const EmbeddedThemeSchema = new mongoose.Schema(themeFields);
export const ThemeModel = mongoose.model("Theme", ThemeSchema);