import { Router } from "express";
import messageManager from "../function/messageManager";
import token from "../utils/jwt";
import getIdFromReq from "../utils/getIdFromReq";
import asyncHandler from "../utils/asyncHandler";
import { HttpError } from "../utils/errorHandler";
import { emitToUser } from "../social/socialSocket";
import { SOCIAL_EVENTS } from "../../shared-types/social";

const routes = Router();

routes.get(
  "/conversations",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await messageManager.getConversationsList(getIdFromReq(req)));
  })
);

routes.get(
  "/conversations/:peerId",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const peerId = Number(req.params.peerId);
    if (!Number.isFinite(peerId)) {
      throw new HttpError(400, "Identifiant d'interlocuteur invalide.");
    }
    res.json(await messageManager.getConversation(getIdFromReq(req), peerId));
  })
);

routes.put(
  "/conversations/:peerId/read",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const peerId = Number(req.params.peerId);
    if (!Number.isFinite(peerId)) {
      throw new HttpError(400, "Identifiant d'interlocuteur invalide.");
    }
    res.json(await messageManager.markRead(getIdFromReq(req), peerId));
  })
);

routes.post(
  "/send",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const recipient = Number(req.body?.recipient);
    const content = String(req.body?.content ?? "");
    if (!Number.isFinite(recipient)) {
      throw new HttpError(400, "Identifiant de destinataire invalide.");
    }
    const result = await messageManager.send(getIdFromReq(req), recipient, content);
    // En direct dans la bulle d'amis : chez le destinataire, et dans les autres onglets de l'expéditeur.
    emitToUser(recipient, SOCIAL_EVENTS.message, result.message);
    emitToUser(getIdFromReq(req), SOCIAL_EVENTS.message, result.message);
    res.status(201).json(result);
  })
);

routes.get(
  "/unread-count",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json({ unreadCount: await messageManager.getUnreadCount(getIdFromReq(req)) });
  })
);

export default routes;
