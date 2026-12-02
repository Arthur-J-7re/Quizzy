import dotenv from "dotenv";
dotenv.config();

import mongoose from "../db";
import User from "../Collection/user";
import { DCCModel, FreeModel, IntrusModel, QCMModel, QuestionModel, VFModel } from "../Collection/questions";
import tagManager from "../function/tagManager";
import { hashPassword } from "../utils/encryptPassword";

/**
 * Remplit une base de DÉVELOPPEMENT vide : un compte superadmin et une
 * cinquantaine de questions déjà approuvées (tous types, plusieurs tags),
 * pour que les modes à tirage aléatoire (Points, Battle Royale, émission
 * automatique) aient de quoi piocher. Sans ça, une base neuve fait échouer
 * tout lancement avec « Aucune question ne correspond aux tags choisis. »
 *
 * Idempotent : un compte ou une question (même intitulé) déjà présents ne
 * sont pas recréés. Refuse de tourner si NODE_ENV=production.
 *
 * Usage : npm run seed
 */

const DEV_ACCOUNT = { email: "dev@quizzy.local", username: "Dev", password: "quizzydev" };

const GEO = "Géographie";
const HIST = "Histoire";
const SCI = "Sciences";
const SPORT = "Sport";
const CINE = "Cinéma";
const MUSIC = "Musique";
const LIT = "Littérature";

type Seed =
    | { mode: "QCM"; title: string; tags: string[]; level: number; choices: [string, string, string, string]; answer: number }
    | { mode: "VF"; title: string; tags: string[]; level: number; truth: boolean }
    | { mode: "FREE"; title: string; tags: string[]; level: number; answers: string[] }
    | { mode: "DCC"; title: string; tags: string[]; level: number; carre: [string, string, string, string]; answer: number; duo: number; cash: string[] }
    | { mode: "INTRUS"; title: string; qcmTitle: string; tags: string[]; level: number; entries: string[]; intrusIndex: number };

const QUESTIONS: Seed[] = [
    // ---- QCM
    { mode: "QCM", title: "Quelle est la capitale de l'Australie ?", tags: [GEO], level: 2, choices: ["Sydney", "Melbourne", "Canberra", "Perth"], answer: 3 },
    { mode: "QCM", title: "Quel est le plus long fleuve de France ?", tags: [GEO], level: 1, choices: ["La Seine", "La Loire", "Le Rhône", "La Garonne"], answer: 2 },
    { mode: "QCM", title: "Avec combien de pays la France métropolitaine partage-t-elle une frontière terrestre ?", tags: [GEO], level: 3, choices: ["6", "7", "8", "9"], answer: 3 },
    { mode: "QCM", title: "Quelle mer sépare la France de l'Angleterre ?", tags: [GEO], level: 1, choices: ["La Manche", "La mer du Nord", "La mer Celtique", "La mer d'Irlande"], answer: 1 },
    { mode: "QCM", title: "En quelle année a eu lieu la prise de la Bastille ?", tags: [HIST], level: 1, choices: ["1776", "1789", "1792", "1815"], answer: 2 },
    { mode: "QCM", title: "Qui fut le premier président de la Ve République ?", tags: [HIST], level: 1, choices: ["René Coty", "Georges Pompidou", "Charles de Gaulle", "Vincent Auriol"], answer: 3 },
    { mode: "QCM", title: "Quelle civilisation a bâti le Machu Picchu ?", tags: [HIST], level: 2, choices: ["Les Aztèques", "Les Mayas", "Les Incas", "Les Olmèques"], answer: 3 },
    { mode: "QCM", title: "Quel mur est tombé en 1989 ?", tags: [HIST], level: 1, choices: ["Le mur d'Hadrien", "Le mur de Berlin", "La Grande Muraille", "Le mur des Lamentations"], answer: 2 },
    { mode: "QCM", title: "Quel est le symbole chimique de l'or ?", tags: [SCI], level: 2, choices: ["Ag", "Au", "Or", "Go"], answer: 2 },
    { mode: "QCM", title: "Quelle planète est la plus proche du Soleil ?", tags: [SCI], level: 1, choices: ["Vénus", "Mars", "Mercure", "La Terre"], answer: 3 },
    { mode: "QCM", title: "Combien d'os compte le squelette d'un adulte ?", tags: [SCI], level: 3, choices: ["186", "206", "226", "256"], answer: 2 },
    { mode: "QCM", title: "Quelle est la formule chimique de l'eau ?", tags: [SCI], level: 1, choices: ["CO2", "O2", "H2O", "NaCl"], answer: 3 },
    { mode: "QCM", title: "Combien de côtés a un hexagone ?", tags: [SCI], level: 1, choices: ["5", "6", "7", "8"], answer: 2 },
    { mode: "QCM", title: "Combien de joueurs une équipe de football aligne-t-elle sur le terrain ?", tags: [SPORT], level: 1, choices: ["9", "10", "11", "12"], answer: 3 },
    { mode: "QCM", title: "Quelle ville a accueilli les Jeux olympiques d'été 2024 ?", tags: [SPORT], level: 1, choices: ["Los Angeles", "Paris", "Tokyo", "Londres"], answer: 2 },
    { mode: "QCM", title: "Quel pays a remporté la Coupe du monde de football 2018 ?", tags: [SPORT], level: 1, choices: ["La Croatie", "La Belgique", "Le Brésil", "La France"], answer: 4 },
    { mode: "QCM", title: "Qui a réalisé « Le Fabuleux Destin d'Amélie Poulain » ?", tags: [CINE], level: 2, choices: ["Luc Besson", "Jean-Pierre Jeunet", "Jacques Audiard", "Michel Gondry"], answer: 2 },
    { mode: "QCM", title: "Dans quel épisode de Star Wars Dark Vador révèle-t-il « Je suis ton père » ?", tags: [CINE], level: 2, choices: ["Un nouvel espoir", "L'Empire contre-attaque", "Le Retour du Jedi", "La Menace fantôme"], answer: 2 },
    { mode: "QCM", title: "Quel compositeur a écrit « La Flûte enchantée » ?", tags: [MUSIC], level: 2, choices: ["Beethoven", "Bach", "Mozart", "Vivaldi"], answer: 3 },
    { mode: "QCM", title: "De quel pays vient le groupe ABBA ?", tags: [MUSIC], level: 1, choices: ["La Norvège", "La Suède", "Le Danemark", "La Finlande"], answer: 2 },

    // ---- Vrai / Faux
    { mode: "VF", title: "La Grande Muraille de Chine est visible à l'œil nu depuis la Lune.", tags: [GEO, SCI], level: 2, truth: false },
    { mode: "VF", title: "Le mont Blanc est le plus haut sommet d'Europe occidentale.", tags: [GEO], level: 1, truth: true },
    { mode: "VF", title: "Les pingouins vivent en Antarctique.", tags: [SCI], level: 3, truth: false },
    { mode: "VF", title: "La lumière du Soleil met environ 8 minutes à atteindre la Terre.", tags: [SCI], level: 2, truth: true },
    { mode: "VF", title: "Napoléon Bonaparte est né en Corse.", tags: [HIST], level: 1, truth: true },
    { mode: "VF", title: "Le tennis de table est un sport olympique.", tags: [SPORT], level: 2, truth: true },
    { mode: "VF", title: "La pieuvre possède trois cœurs.", tags: [SCI], level: 3, truth: true },
    { mode: "VF", title: "Le son se propage plus vite dans l'air que dans l'eau.", tags: [SCI], level: 2, truth: false },
    { mode: "VF", title: "« La Joconde » est exposée au musée du Louvre.", tags: [HIST], level: 1, truth: true },
    { mode: "VF", title: "Le film « Titanic » est sorti au cinéma en 1997.", tags: [CINE], level: 2, truth: true },

    // ---- Réponse libre
    { mode: "FREE", title: "Quel est le plus grand océan du monde ?", tags: [GEO], level: 1, answers: ["Pacifique", "Océan Pacifique", "Le Pacifique"] },
    { mode: "FREE", title: "Qui a peint « La Joconde » ?", tags: [HIST], level: 1, answers: ["Léonard de Vinci", "Leonard de Vinci", "De Vinci", "Vinci"] },
    { mode: "FREE", title: "Quelle est la capitale du Japon ?", tags: [GEO], level: 1, answers: ["Tokyo", "Tokio"] },
    { mode: "FREE", title: "Combien de minutes dure une mi-temps de football ?", tags: [SPORT], level: 1, answers: ["45", "45 minutes", "Quarante-cinq"] },
    { mode: "FREE", title: "Quel gaz les plantes absorbent-elles pour la photosynthèse ?", tags: [SCI], level: 2, answers: ["CO2", "Dioxyde de carbone", "Gaz carbonique"] },
    { mode: "FREE", title: "Qui a écrit « Les Misérables » ?", tags: [LIT], level: 1, answers: ["Victor Hugo", "Hugo"] },
    { mode: "FREE", title: "Quelle note suit « do » dans la gamme ?", tags: [MUSIC], level: 1, answers: ["Ré", "Re"] },
    { mode: "FREE", title: "Dans quel pays se trouve la ville de Marrakech ?", tags: [GEO], level: 1, answers: ["Maroc", "Le Maroc"] },

    // ---- Duo / Carré / Cash
    { mode: "DCC", title: "Quelle est la capitale du Canada ?", tags: [GEO], level: 2, carre: ["Toronto", "Ottawa", "Montréal", "Vancouver"], answer: 2, duo: 3, cash: ["Ottawa"] },
    { mode: "DCC", title: "Quel est l'élément le plus abondant dans l'univers ?", tags: [SCI], level: 2, carre: ["L'hélium", "L'oxygène", "L'hydrogène", "Le carbone"], answer: 3, duo: 1, cash: ["Hydrogène", "Hydrogene", "L'hydrogène"] },
    { mode: "DCC", title: "Combien de cordes compte une guitare classique ?", tags: [MUSIC], level: 1, carre: ["4", "5", "6", "7"], answer: 3, duo: 4, cash: ["6", "Six"] },
    { mode: "DCC", title: "Qui a écrit « Le Petit Prince » ?", tags: [LIT], level: 1, carre: ["Antoine de Saint-Exupéry", "Albert Camus", "Jacques Prévert", "Marcel Pagnol"], answer: 1, duo: 2, cash: ["Saint-Exupéry", "Antoine de Saint-Exupéry", "Saint Exupery"] },
    { mode: "DCC", title: "En quelle année l'Homme a-t-il marché sur la Lune pour la première fois ?", tags: [HIST, SCI], level: 2, carre: ["1965", "1969", "1972", "1961"], answer: 2, duo: 1, cash: ["1969"] },

    // ---- Intrus (servi en QCM hors du quizz Coup par Coup)
    {
        mode: "INTRUS",
        title: "Ces villes sont des capitales européennes… sauf une.",
        qcmTitle: "Laquelle de ces villes n'est pas une capitale ?",
        tags: [GEO],
        level: 1,
        entries: ["Paris", "Rome", "Madrid", "Lisbonne", "Barcelone", "Vienne", "Berlin"],
        intrusIndex: 4,
    },
    {
        mode: "INTRUS",
        title: "Ces animaux sont des mammifères… sauf un.",
        qcmTitle: "Lequel de ces animaux n'est pas un mammifère ?",
        tags: [SCI],
        level: 2,
        entries: ["Le dauphin", "La baleine", "La chauve-souris", "Le requin", "L'ornithorynque", "L'éléphant", "Le lapin"],
        intrusIndex: 3,
    },
];

const toAnswers4 = ([ans1, ans2, ans3, ans4]: string[]) => ({ ans1, ans2, ans3, ans4 });

async function ensureDevUser(): Promise<number> {
    const existing = await User.findOne({ email: DEV_ACCOUNT.email });
    if (existing) {
        console.log(`Compte ${DEV_ACCOUNT.email} déjà présent (user_id ${existing.user_id}).`);
        return Number(existing.user_id);
    }
    const created = await User.create({
        email: DEV_ACCOUNT.email,
        username: DEV_ACCOUNT.username,
        password: await hashPassword(DEV_ACCOUNT.password),
        role: "superadmin",
    });
    console.log(`Compte créé — pseudo « ${DEV_ACCOUNT.username} », mot de passe « ${DEV_ACCOUNT.password} » (superadmin).`);
    return Number(created.user_id);
}

async function seedQuestion(q: Seed, creator: number): Promise<boolean> {
    if (await QuestionModel.exists({ title: q.title })) return false;
    const base = {
        creator,
        title: q.title,
        level: q.level,
        status: "approved",
        mode: q.mode,
        tags: await tagManager.resolveTags(q.tags),
    };
    switch (q.mode) {
        case "QCM":
            await QCMModel.create({ ...base, choices: toAnswers4(q.choices), answer: q.answer });
            break;
        case "VF":
            await VFModel.create({ ...base, truth: q.truth });
            break;
        case "FREE":
            await FreeModel.create({ ...base, answers: q.answers });
            break;
        case "DCC":
            await DCCModel.create({ ...base, carre: toAnswers4(q.carre), answer: q.answer, duo: q.duo, cash: q.cash });
            break;
        case "INTRUS":
            await IntrusModel.create({ ...base, entries: q.entries, intrusIndex: q.intrusIndex, qcmTitle: q.qcmTitle });
            break;
    }
    return true;
}

async function main(): Promise<void> {
    if (process.env.NODE_ENV === "production") {
        throw new Error("seedDev refuse de tourner en production.");
    }
    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI is not defined in the environment variables.");
    }
    await mongoose.connect(process.env.MONGO_URI);

    const creator = await ensureDevUser();
    let created = 0;
    for (const q of QUESTIONS) {
        if (await seedQuestion(q, creator)) created += 1;
    }
    console.log(`${created} question(s) approuvée(s) ajoutée(s), ${QUESTIONS.length - created} déjà présente(s).`);

    await mongoose.disconnect();
}

main().catch((error) => {
    console.error("Erreur pendant le seed :", error);
    process.exit(1);
});
