import dotenv from "dotenv";
dotenv.config();

import mongoose from "../db";
import themeTagManager from "../function/themeTagManager";

/**
 * Migration unique : les tags libres des thèmes de la bibliothèque deviennent
 * des tags de thème canoniques (majuscules, dédoublonnés, 5 au maximum),
 * enregistrés dans la collection `themetags`. Les copies de thèmes embarquées
 * dans les quizz ne sont pas touchées. Idempotent.
 */
async function migrate(): Promise<void> {
    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is not defined in the environment variables.");
    }
    await mongoose.connect(process.env.MONGO_URI);
    const themes = mongoose.connection.collection("themes");

    let migrated = 0;
    for await (const doc of themes.find({ tags: { $exists: true, $type: "array" } })) {
        const before: string[] = (doc.tags ?? []).map(String);
        const after = await themeTagManager.canonicalize(before);
        if (JSON.stringify(before) !== JSON.stringify(after)) {
            await themes.updateOne({ _id: doc._id }, { $set: { tags: after } });
            migrated += 1;
        }
    }
    const total = await mongoose.connection.collection("themetags").countDocuments();
    console.log(`Migration terminée : ${migrated} thème(s) migré(s), ${total} tag(s) de thème en base.`);
    await mongoose.disconnect();
}

migrate().catch((error) => {
    console.error("Erreur pendant la migration des tags de thème :", error);
    process.exit(1);
});
