import mongoose from "../db";
import { Document } from "mongoose";
import { Folder } from "../Interface/Folder";
const AutoIncrement = require("mongoose-sequence")(mongoose);

export type FolderDocument = Document & Folder;

const FolderSchema = new mongoose.Schema<FolderDocument>({
    folder_id: Number,
    creator: { type: Number, required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    kind: { type: String, enum: ["question", "theme"], required: false },
});

FolderSchema.plugin(AutoIncrement, { inc_field: "folder_id" });
FolderSchema.index({ folder_id: 1 }, { unique: true });
FolderSchema.index({ creator: 1 });

export const FolderModel = mongoose.model("Folder", FolderSchema);
