import mongoose from "../db";

/**
 * Elo courant d'un compte dans un mode de duel (Points, BR, Chrono). Valeur
 * dérivée : l'historique (duelMatch) permet de la recalculer si le barème change.
 */
const DuelRatingSchema = new mongoose.Schema({
    user_id: { type: Number, required: true },
    kind: { type: String, enum: ["POINTS", "BR", "CHRONO"], required: true },
    elo: { type: Number, required: true },
    games: { type: Number, required: true },
    updatedAt: { type: Date, default: Date.now },
});

DuelRatingSchema.index({ user_id: 1, kind: 1 }, { unique: true });
DuelRatingSchema.index({ kind: 1, elo: -1 });

export default mongoose.model("duelRatings", DuelRatingSchema);
