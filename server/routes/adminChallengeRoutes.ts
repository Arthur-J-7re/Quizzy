import { Router } from "express";
import { z } from "zod";
import token from "../utils/jwt";
import requireRole from "../utils/requireRole";
import asyncHandler from "../utils/asyncHandler";
import { HttpError } from "../utils/errorHandler";
import { approveChallenge, pendingChallenges, rejectChallenge } from "../function/challengeManager";

const routes = Router();
routes.use(token.verifyToken, requireRole(["admin", "superadmin"]));

// Motif facultatif, contrairement aux questions : un défi refusé se corrige souvent sans explication.
const rejectSchema = z.object({ reason: z.string().trim().max(500).optional() });

const quizzId = (raw: string) => {
  const id = Number(raw);
  if (!Number.isFinite(id)) throw new HttpError(400, "Identifiant de quizz invalide.");
  return id;
};

routes.get("/pending", asyncHandler(async (_req, res) => {
  res.json(await pendingChallenges());
}));

routes.put("/:id/approve", asyncHandler(async (req, res) => {
  await approveChallenge(quizzId(req.params.id));
  res.json({ success: true });
}));

routes.put("/:id/reject", asyncHandler(async (req, res) => {
  const { reason } = rejectSchema.parse(req.body ?? {});
  await rejectChallenge(quizzId(req.params.id), reason || undefined);
  res.json({ success: true });
}));

export default routes;
