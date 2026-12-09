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
const accessCache = new Map<number, Exclude<PieceAccess, null>>();

const invalidateAccess = (userId: number) => { accessCache.delete(userId); };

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

const getAccess = async (userId: number | undefined): Promise<PieceAccess> => {
    if (userId === undefined) return null;
    const cached = accessCache.get(userId);
    if (cached) return cached;
    try {
        const [doc, user] = await Promise.all([
            AchievementProgressModel.findOne({ user_id: userId }).lean(),
            User.findOne({ user_id: userId }).select("role").lean(),
        ]);
        const access = { unlocked: unlockedIds(doc), grants: (doc?.grants ?? []) as ReservedKey[], superadmin: user?.role === "superadmin" };
        accessCache.set(userId, access);
        return access;
    } catch (error) {
        // Panne Mongo : on retombe sur les pièces libres plutôt que de casser l'entrée en salon.
        logger.error("erreur lors de la lecture des accès aux pièces", error);
        return null;
    }
};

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

const setGrants = async (userId: number, grants: ReservedKey[]): Promise<void> => {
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
    if (fixed.accessory !== avatar.accessory || fixed.pattern !== avatar.pattern) {
        await User.updateOne({ user_id: userId }, { $set: { avatar: fixed } });
    }
};

export default { increment, incrementMany, getAccess, checkSeniority, summary, setGrants, invalidateAccess };
