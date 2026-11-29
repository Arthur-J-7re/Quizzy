import dotenv from "dotenv";
dotenv.config();

import mongoose from "../db";
import { remapEmbeddedThemes } from "../function/embeddedThemeIds";

/**
 * Migration unique, après le passage des quizz à EmbeddedThemeSchema : rend
 * aux copies de thèmes déjà enregistrées (renumérotées par l'ancien plugin
 * d'auto-incrément) l'id de leur thème de bibliothèque, et recale le thème
 * mystère des 4 à la suite. Idempotent ; une copie sans correspondance sûre
 * est laissée telle quelle.
 */
async function migrate(): Promise<void> {
    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is not defined in the environment variables.");
    }
    await mongoose.connect(process.env.MONGO_URI);
    const library = (await mongoose.connection.collection("themes").find({}, { projection: { theme_id: 1, title: 1, questions: 1 } }).toArray())
        .map((t: any) => ({ theme_id: Number(t.theme_id), title: String(t.title), questions: (t.questions ?? []).map(Number) }));
    const quizzs = mongoose.connection.collection("quizzs");

    let migrated = 0;
    let skipped = 0;
    for await (const doc of quizzs.find({ "themes.0": { $exists: true } })) {
        const res = remapEmbeddedThemes({ themes: doc.themes, mysteryThemeId: doc.mysteryThemeId }, library);
        if (!res) {
            skipped += 1;
            continue;
        }
        const $set: Record<string, unknown> = { themes: res.themes };
        if (doc.mysteryThemeId !== undefined) $set.mysteryThemeId = res.mysteryThemeId;
        await quizzs.updateOne({ _id: doc._id }, { $set });
        migrated += 1;
    }
    console.log(`Migration terminée : ${migrated} quizz recalé(s), ${skipped} inchangé(s).`);
    await mongoose.disconnect();
}

migrate().catch((error) => {
    console.error("Erreur pendant la migration des thèmes embarqués :", error);
    process.exit(1);
});
