import mongoose from "../db";

/**
 * Fiche de progression d'un compte : compteurs, succès débloqués (définitifs,
 * même si un compteur redescend) et pièces réservées données par un admin.
 */
const AchievementProgressSchema = new mongoose.Schema({
    user_id: { type: Number, required: true },
    counters: { type: mongoose.Schema.Types.Mixed, default: {} },
    unlocked: { type: [{ _id: false, id: String, at: Date }], default: [] },
    grants: { type: [String], default: [] },
});

AchievementProgressSchema.index({ user_id: 1 }, { unique: true });

export const AchievementProgressModel = mongoose.model("achievementprogress", AchievementProgressSchema);
