import NotificationModel from "../Collection/notification";
import logger from "../utils/logger";
import { emitToUser } from "../social/emitter";
import { SOCIAL_EVENTS, type NotificationType } from "../../shared-types/social";

const create = async (
    recipient: number,
    type: NotificationType,
    message: string,
    extra?: { sender?: number; payload?: unknown }
) => {
    try {
        const doc = await NotificationModel.create({ recipient, type, message, sender: extra?.sender, payload: extra?.payload });
        // En direct : la cloche se met à jour sans attendre d'être rouverte.
        emitToUser(recipient, SOCIAL_EVENTS.notification, doc.toObject());
        return { success: true };
    } catch (error) {
        logger.error("erreur lors de la création d'une notification", error);
        return { success: false };
    }
};

/** 50 dernières notifications d'un utilisateur, plus récentes en premier. */
const getForUser = async (user_id: number) => {
    try {
        return await NotificationModel.find({ recipient: user_id }).sort({ createdAt: -1 }).limit(50);
    } catch (error) {
        logger.error("erreur lors de la récupération des notifications", error);
        return [];
    }
};

const getUnreadCount = async (user_id: number) => {
    try {
        return await NotificationModel.countDocuments({ recipient: user_id, read: false });
    } catch (error) {
        logger.error("erreur lors du comptage des notifications non lues", error);
        return 0;
    }
};

const markRead = async (notification_id: number, user_id: number) => {
    try {
        await NotificationModel.updateOne({ notification_id, recipient: user_id }, { $set: { read: true } });
        return { success: true };
    } catch (error) {
        logger.error("erreur lors du marquage d'une notification comme lue", error);
        return { success: false };
    }
};

const markAllRead = async (user_id: number) => {
    try {
        await NotificationModel.updateMany({ recipient: user_id, read: false }, { $set: { read: true } });
        return { success: true };
    } catch (error) {
        logger.error("erreur lors du marquage des notifications comme lues", error);
        return { success: false };
    }
};

const remove = async (notification_id: number, user_id: number) => {
    try {
        await NotificationModel.deleteOne({ notification_id, recipient: user_id });
        return { success: true };
    } catch (error) {
        logger.error("erreur lors de la suppression d'une notification", error);
        return { success: false };
    }
};

/**
 * Tri en masse de la cloche. Les demandes d'ami restent : elles attendent une
 * réponse (Accepter/Refuser), et leur suppression ne la donnerait pas.
 */
const removeMany = async (user_id: number, onlyRead: boolean) => {
    try {
        const { deletedCount } = await NotificationModel.deleteMany({
            recipient: user_id,
            type: { $ne: "friend_request" },
            ...(onlyRead ? { read: true } : {}),
        });
        return { success: true, deleted: deletedCount };
    } catch (error) {
        logger.error("erreur lors de la suppression des notifications", error);
        return { success: false };
    }
};

/**
 * Une demande d'ami acceptée ou refusée (depuis la bulle comme depuis la
 * cloche) n'a plus rien à faire dans la cloche : ses boutons Accepter/Refuser
 * pointaient sur une demande traitée.
 */
const removeFriendRequest = async (recipient: number, friendship_id: number) => {
    try {
        const { deletedCount } = await NotificationModel.deleteMany({ recipient, type: "friend_request", "payload.friendship_id": friendship_id });
        if (deletedCount) emitToUser(recipient, SOCIAL_EVENTS.notificationsChanged);
    } catch (error) {
        logger.error("erreur lors de la suppression d'une notification de demande d'ami", error);
    }
};

export default { create, getForUser, getUnreadCount, markRead, markAllRead, remove, removeMany, removeFriendRequest };
