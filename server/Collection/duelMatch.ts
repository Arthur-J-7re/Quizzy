import mongoose from "../db";
const AutoIncrement = require('mongoose-sequence')(mongoose);

/**
 * Historique complet des duels classés : de quoi recalculer tout l'Elo si
 * l'on change un jour de barème (décision d'Arthur, 2026-12-05).
 */
const DuelMatchSchema = new mongoose.Schema({
    duel_match_id: Number,
    kind: { type: String, enum: ["POINTS", "BR", "CHRONO"], required: true },
    variant: { type: Number, required: true },
    players: [{
        _id: false,
        user_id: Number,
        name: String,
        score: Number,
        eloBefore: Number,
        eloAfter: Number,
    }],
    /** user_id du vainqueur, null pour une égalité. */
    winner: { type: Number, default: null },
    forfeit: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
});

DuelMatchSchema.plugin(AutoIncrement, { inc_field: 'duel_match_id' });
DuelMatchSchema.index({ duel_match_id: 1 }, { unique: true });

export default mongoose.model("duelMatches", DuelMatchSchema);
