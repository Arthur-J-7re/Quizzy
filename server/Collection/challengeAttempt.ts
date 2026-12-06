import mongoose from "../db";

/**
 * Tentative classée d'un défi (la 1ʳᵉ d'un compte sur ce défi). Les réponses
 * brutes sont gardées pour pouvoir recalculer `points` si le barème change
 * (cf. function/challengeScoring.ts, SCORING_VERSION).
 */
const ChallengeAttemptSchema = new mongoose.Schema({
    attempt_id: { type: String, required: true },
    user_id: { type: Number, required: true },
    quizz_id: { type: Number, required: true },
    questionIds: { type: [Number], default: [] }, // figées au départ
    durationMs: Number,
    startedAt: { type: Date, default: Date.now },
    finishedAt: Date,
    // Question servie en dernier : une reprise après redémarrage la compte expirée, pas neuve.
    servedIndex: { type: Number, default: -1 },
    servedAt: Number,
    answers: {
        type: [{
            _id: false,
            question_id: Number,
            servedAt: Number,
            answeredAt: Number,
            given: mongoose.Schema.Types.Mixed,
            correct: Boolean,
            remainingMs: Number,
        }],
        default: [],
    },
    points: Number,
    scoringVersion: Number,
});

ChallengeAttemptSchema.index({ attempt_id: 1 }, { unique: true });
// Une seule tentative classée par compte et par défi.
ChallengeAttemptSchema.index({ user_id: 1, quizz_id: 1 }, { unique: true });

export default mongoose.model("ChallengeAttempt", ChallengeAttemptSchema);
