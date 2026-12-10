import type { AvatarConfig } from "./avatar";

/**
 * Bulle d'amis : présence, messages et invitations en temps réel, sur le
 * namespace socket.io `/social` (réservé aux comptes connectés, identité lue
 * dans le JWT du handshake comme pour le jeu).
 */
export const SOCIAL_NAMESPACE = "/social";

export const PRESENCE_STATUSES = ["online", "away", "offline"] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];

/** Ce qu'un client peut annoncer : « hors ligne » se déduit de la déconnexion. */
export function sanitizeOwnStatus(input: unknown): "online" | "away" {
  return input === "away" ? "away" : "online";
}

export const SOCIAL_ACTIONS = {
  /** Client → serveur : `{ status: "online" | "away" }` (5 min sans activité dans l'onglet). */
  setStatus: "presence:set",
  /** Client → serveur : `{ to, room_id }`, avec accusé `{ ok, message? }`. */
  invite: "social:invite",
} as const;

export const SOCIAL_EVENTS = {
  /** Serveur → amis : `{ user_id, status }`. */
  status: "friend:status",
  /** Serveur → les deux interlocuteurs : `SocialMessage`. */
  message: "message:new",
  /** Serveur → invité : `SocialInvite`. */
  invited: "social:invited",
  /** Serveur → concernés : la liste d'amis ou de demandes a changé, la recharger. */
  friendsChanged: "friend:changed",
  /** Serveur → destinataire : `AppNotification` tout juste créée (cloche + toast). */
  notification: "notification:new",
  /** Serveur → destinataire : des notifications ont disparu (demande d'ami traitée), recharger la cloche. */
  notificationsChanged: "notification:changed",
} as const;

export type NotificationType = "question_approved" | "question_rejected" | "entity_unpublished" | "friend_request" | "friend_accepted" | "challenge_approved" | "challenge_rejected" | "achievement_unlocked" | "cosmetic_granted";

/** Notification de la cloche. `payload` : `question_id` (modération) ou `friendship_id` (demande d'ami). */
export interface AppNotification {
  notification_id: number;
  type: NotificationType;
  message: string;
  read: boolean;
  createdAt: string;
  sender?: number;
  payload?: { friendship_id?: number; question_id?: number };
}

export interface SocialFriend {
  user_id: number;
  username?: string;
  avatar: AvatarConfig | null;
  status: PresenceStatus;
}

export interface SocialMessage {
  message_id: number;
  sender: number;
  recipient: number;
  content: string;
  createdAt: string | Date;
}

export interface SocialInvite {
  from: { user_id: number; username?: string; avatar: AvatarConfig | null };
  room: { room_id: string; name: string; isPrivate: boolean };
  /** Invitation du chef d'un salon privé : l'invité entre sans mot de passe. */
  pass: boolean;
}
