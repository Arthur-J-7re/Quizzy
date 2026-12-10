import dotenv from "dotenv";
dotenv.config();

import mongoose from "../db";
import { convertBigBucket } from "../function/cinqEtagesMigration";

/**
 * Migration unique : les quizz `BIGBUCKET` deviennent `CINQETAGES` (thèmes
 * gardés tels quels). Aucune suppression ; idempotente (un quizz déjà
 * converti n'est plus sélectionné). Passe par la collection brute : le
 * discriminateur BIGBUCKET n'existe plus côté Mongoose.
 */
async function migrate(): Promise<void> {
    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is not defined in the environment variables.");
    }
    await mongoose.connect(process.env.MONGO_URI);
    const quizzes = mongoose.connection.collection("quizzs");

    let migrated = 0;
    for await (const doc of quizzes.find({ mode: "BIGBUCKET" })) {
        const update = convertBigBucket(doc);
        if (!update) continue;
        await quizzes.updateOne({ _id: doc._id }, { $set: update.set, $unset: update.unset });
        migrated += 1;
    }
    console.log(`Migration terminée : ${migrated} quizz Big Bucket converti(s) en Cinq Étages.`);
    await mongoose.disconnect();
}

migrate().catch((error) => {
    console.error("Erreur pendant la migration Big Bucket -> Cinq Étages :", error);
    process.exit(1);
});
