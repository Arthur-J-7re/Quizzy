import mongoose from "../db";
import { Document } from "mongoose";

const AutoIncrement = require("mongoose-sequence")(mongoose);

/**
 * Tag de thème canonique : même système que les tags de question
 * (Collection/tag.ts), mais une liste séparée. Les thèmes stockent le NOM
 * canonique (ThemeSchema est aussi le sous-document des copies embarquées
 * dans les quizz : passer à des ids casserait leur lecture).
 */
export interface ThemeTag {
    theme_tag_id: number;
    name: string;
}

export type ThemeTagDocument = Document & ThemeTag;

export const ThemeTagSchema = new mongoose.Schema<ThemeTagDocument>({
    theme_tag_id: Number,
    name: { type: String, required: true, unique: true, uppercase: true, trim: true },
});

ThemeTagSchema.plugin(AutoIncrement, { inc_field: "theme_tag_id" });
ThemeTagSchema.index({ theme_tag_id: 1 }, { unique: true });
export const ThemeTagModel = mongoose.model("ThemeTag", ThemeTagSchema);
