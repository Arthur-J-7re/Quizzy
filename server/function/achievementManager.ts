import { AchievementProgressModel } from "../Collection/achievementProgress";
import User from "../Collection/user";
import notificationManager from "./notificationManager";
import { emitToUser } from "../social/emitter";
import logger from "../utils/logger";
import { sanitizeAvatar } from "../../shared-types/avatar";
import {
    ACHIEVEMENTS, newlyReached, restrictAvatar,
    type AchievementCounter, type AchievementSummary, type PieceAccess, type ReservedKey,
} from "../../shared-types/achievements";

const EVENT = "achievement:unlocked";
const GRANT_LABEL: Record<ReservedKey, string> = { crown: "la couronne", founder: "le badge fondateur", brush: "le pinceau" };
const DAY_MS = 86_400_000;

// Lu à chaque pièce d'avatar écrite ou diffusée : un aller-retour Mongo par joueur à chaque fois serait trop.
// shortcut: cache par processus, valable tant qu'il n'y a qu'une instance serveur.
type Access = Exclude<PieceAccess, null>;
const ACCESS_TTL_MS = 5 * 60_000;
const accessCache = new Map<number, { access: Access; expires: number }>();
// Une lecture en vol ne doit pas réécrire une valeur périmée après une invalidation survenue pendant elle.
const generations = new Map<number, number>();
const generationOf = (userId: number) => generations.get(userId) ?? 0;

const invalidateAccess = (userId: number) => {
    accessCache.delete(userId);
    generations.set(userId, generationOf(userId) + 1);
};

// Les types lean de Mongoose (DocumentArray) ne se laissent pas affiner : on lit à la main.
const unlockedIds = (doc: { unlocked?: Iterable<{ id?: string | null }> } | null): string[] =>
    [...(doc?.unlocked ?? [])].map((u) => u.id as string);

/** Compteurs + ancienneté (calculée sur la création du compte, jamais stockée). */
const seniorityDays = (createdAt: unknown) => createdAt ? Math.floor((Date.now() - new Date(createdAt as Date).getTime()) / DAY_MS) : 0;

/** Pousse chaque succès atteint ; le filtre `$ne` rend l'ajout atomique, donc sans doublon même en concurrence. */
async function unlockReached(userId: number, counters: Partial<Record<AchievementCounter, number>>, already: string[]): Promise<string[]> {
    const done: string[] = [];
    for (const id of newlyReached(counters, already)) {
        const res = await AchievementProgressModel.updateOne(
            { user_id: userId, "unlocked.id": { $ne: id } },
            { $push: { unlocked: { id, at: new Date() } } },
        );
        if (!res.modifiedCount) continue;
        done.push(id);
        await notificationManager.create(userId, "achievement_unlocked", `Succès débloqué : ${ACHIEVEMENTS.find((a) => a.id === id)!.label}`);
        emitToUser(userId, EVENT, { id });
    }
    if (done.length) invalidateAccess(userId);
    return done;
}

/** Ne lève jamais : un succès raté ne doit pas casser une partie. */
const increment = async (userId: number, counter: AchievementCounter, by = 1): Promise<string[]> => {
    if (!(by > 0)) return [];
    try {
        const doc = await AchievementProgressModel.findOneAndUpdate(
            { user_id: userId }, { $inc: { [`counters.${counter}`]: by } }, { upsert: true, new: true },
        ).lean();
        invalidateAccess(userId);
        return await unlockReached(userId, (doc?.counters ?? {}) as Partial<Record<AchievementCounter, number>>, unlockedIds(doc));
    } catch (error) {
        logger.error("erreur lors de l'incrément d'un compteur de succès", error);
        return [];
    }
};

const incrementMany = async (entries: { userId: number; counter: AchievementCounter; by?: number }[]): Promise<void> => {
    await Promise.all(entries.map((e) => increment(e.userId, e.counter, e.by)));
};

const toAccess = (doc: { unlocked?: Iterable<{ id?: string | null }>; grants?: string[] } | null | undefined, role: unknown): Access =>
    ({ unlocked: unlockedIds(doc ?? null), grants: (doc?.grants ?? []) as ReservedKey[], superadmin: role === "superadmin" });

/** Accès de plusieurs comptes en deux requêtes (les comptes déjà en cache n'en coûtent aucune). */
const getAccessMany = async (userIds: number[]): Promise<Map<number, PieceAccess>> => {
    const out = new Map<number, PieceAccess>();
    const missing: number[] = [];
    for (const id of new Set(userIds)) {
        const hit = accessCache.get(id);
        if (hit && hit.expires > Date.now()) out.set(id, hit.access);
        else missing.push(id);
    }
    if (!missing.length) return out;
    const gens = new Map(missing.map((id) => [id, generationOf(id)]));
    try {
        const [docs, users] = await Promise.all([
            AchievementProgressModel.find({ user_id: { $in: missing } }).lean(),
            User.find({ user_id: { $in: missing } }).select("user_id role").lean(),
        ]);
        for (const id of missing) {
            const access = toAccess(docs.find((d) => d.user_id === id), users.find((u) => u.user_id === id)?.role);
            if (generationOf(id) === gens.get(id)) accessCache.set(id, { access, expires: Date.now() + ACCESS_TTL_MS });
            out.set(id, access);
        }
    } catch (error) {
        // Panne Mongo : pièces libres plutôt qu'une lecture cassée.
        logger.error("erreur lors de la lecture des accès aux pièces", error);
        for (const id of missing) out.set(id, null);
    }
    return out;
};

const getAccess = async (userId: number | undefined): Promise<PieceAccess> =>
    userId === undefined ? null : (await getAccessMany([userId])).get(userId) ?? null;

const checkSeniority = async (userId: number): Promise<void> => {
    try {
        const user = await User.findOne({ user_id: userId }).select("createdAt").lean();
        if (!user) return;
        const doc = await AchievementProgressModel.findOne({ user_id: userId }).lean();
        const need = newlyReached({ seniorityDays: seniorityDays(user.createdAt) }, unlockedIds(doc));
        if (!need.length) return;
        // La fiche peut ne pas exister encore : le push du déblocage a besoin d'un document.
        await AchievementProgressModel.findOneAndUpdate({ user_id: userId }, { $setOnInsert: { user_id: userId } }, { upsert: true }).lean();
        await unlockReached(userId, { seniorityDays: seniorityDays(user.createdAt) }, unlockedIds(doc));
    } catch (error) {
        logger.error("erreur lors du contrôle de l'ancienneté", error);
    }
};

const summary = async (userId: number): Promise<AchievementSummary> => {
    const [doc, user] = await Promise.all([
        AchievementProgressModel.findOne({ user_id: userId }).lean(),
        User.findOne({ user_id: userId }).select("role createdAt").lean(),
    ]);
    return {
        counters: { ...(doc?.counters as Partial<Record<AchievementCounter, number>> | undefined), seniorityDays: seniorityDays(user?.createdAt) },
        unlocked: (doc?.unlocked ?? []).map((u) => ({ id: u.id as string, at: new Date(u.at as Date).toISOString() })),
        grants: (doc?.grants ?? []) as ReservedKey[],
        superadmin: user?.role === "superadmin",
    };
};

/** Journalise puis relance : l'appelant admin doit savoir que l'enregistrement a échoué. */
const setGrants = async (userId: number, grants: ReservedKey[]): Promise<void> => {
    try {
    const before = await AchievementProgressModel.findOneAndUpdate(
        { user_id: userId }, { $set: { grants } }, { upsert: true, new: false },
    ).lean();
    invalidateAccess(userId);
    for (const key of grants.filter((g) => !(before?.grants ?? []).includes(g))) {
        await notificationManager.create(userId, "cosmetic_granted", `Tu as reçu ${GRANT_LABEL[key]} !`);
        emitToUser(userId, EVENT, { grant: key });
    }
    // Pièce retirée alors que l'avatar la porte : on le réécrit pour ne pas diffuser une pièce interdite.
    const user = await User.findOne({ user_id: userId }).select("avatar").lean();
    const avatar = sanitizeAvatar(user?.avatar);
    if (!avatar) return;
    const fixed = restrictAvatar(avatar, await getAccess(userId));
    if (fixed.accessory !== avatar.accessory || fixed.pattern !== avatar.pattern || fixed.shape !== avatar.shape) {
        await User.updateOne({ user_id: userId }, { $set: { avatar: fixed } });
    }
    } catch (error) {
        logger.error("erreur lors de l'enregistrement des pièces données", error);
        throw error;
    }
};

export default { increment, incrementMany, getAccess, getAccessMany, checkSeniority, summary, setGrants, invalidateAccess };
