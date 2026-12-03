import { Router } from "express";
import friendshipManager from "../function/friendshipManager";
import token from "../utils/jwt";
import getIdFromReq from "../utils/getIdFromReq";
import asyncHandler from "../utils/asyncHandler";
import { HttpError } from "../utils/errorHandler";
import { emitToUser, presence } from "../social/socialSocket";
import { SOCIAL_EVENTS } from "../../shared-types/social";

const routes = Router();

routes.get(
  "/",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const friends = await friendshipManager.listFriends(getIdFromReq(req));
    // Statut de présence en direct (bulle d'amis), mis à jour ensuite par le socket /social.
    res.json(friends.map((f) => ({ ...f, status: presence.statusOf(f.user_id) })));
  })
);

routes.get(
  "/pending",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await friendshipManager.listPendingReceived(getIdFromReq(req)));
  })
);

routes.post(
  "/request",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const recipient_id = Number(req.body?.recipient_id);
    if (!Number.isFinite(recipient_id)) {
      throw new HttpError(400, "Identifiant de destinataire invalide.");
    }
    const result = await friendshipManager.sendRequest(getIdFromReq(req), recipient_id);
    emitToUser(recipient_id, SOCIAL_EVENTS.friendsChanged);
    res.status(201).json(result);
  })
);

routes.put(
  "/:id/accept",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const friendship_id = Number(req.params.id);
    if (!Number.isFinite(friendship_id)) {
      throw new HttpError(400, "Identifiant de demande invalide.");
    }
    const result = await friendshipManager.acceptRequest(friendship_id, getIdFromReq(req));
    emitToUser(result.requester, SOCIAL_EVENTS.friendsChanged);
    emitToUser(getIdFromReq(req), SOCIAL_EVENTS.friendsChanged);
    res.json({ success: result.success });
  })
);

routes.put(
  "/:id/decline",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const friendship_id = Number(req.params.id);
    if (!Number.isFinite(friendship_id)) {
      throw new HttpError(400, "Identifiant de demande invalide.");
    }
    const result = await friendshipManager.declineRequest(friendship_id, getIdFromReq(req));
    // Refusée depuis la cloche : la bulle (autres onglets compris) retire la demande.
    emitToUser(getIdFromReq(req), SOCIAL_EVENTS.friendsChanged);
    res.json(result);
  })
);

routes.delete(
  "/:friendId",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const friendId = Number(req.params.friendId);
    if (!Number.isFinite(friendId)) {
      throw new HttpError(400, "Identifiant d'ami invalide.");
    }
    const result = await friendshipManager.removeFriend(getIdFromReq(req), friendId);
    emitToUser(friendId, SOCIAL_EVENTS.friendsChanged);
    emitToUser(getIdFromReq(req), SOCIAL_EVENTS.friendsChanged);
    res.json(result);
  })
);

export default routes;
