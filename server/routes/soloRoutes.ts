import { Router, type Request } from "express";
import { userIdFromToken } from "../utils/jwt";
import asyncHandler from "../utils/asyncHandler";
import { HttpError } from "../utils/errorHandler";
import { createLimiter } from "../utils/rateLimit";
import { answerQuestion, nextQuestion, startChallenge } from "../function/challengePlay";

const routes = Router();

// Une réponse et une question par seconde suffisent largement à un humain.
const limiter = createLimiter({ max: 120, windowMs: 60_000 });
routes.use((req, _res, next) => {
  const key = req.ip ?? "?";
  if (!limiter.allowed(key)) return next(new HttpError(429, "Trop de requêtes, ralentis un peu."));
  limiter.hit(key);
  next();
});

const GUEST_ID = /^[0-9a-f-]{36}$/i;

/** Qui joue : le compte du JWT s'il y en a un, sinon l'identifiant invité tiré par le navigateur. */
export function soloIdentity(req: Request): { owner: string; userId?: number } {
  const userId = userIdFromToken(req.headers["authorization"]?.split(" ")[1]);
  if (userId !== undefined) return { owner: `user:${userId}`, userId };
  const guest = String(req.headers["x-solo-guest"] ?? "");
  if (!GUEST_ID.test(guest)) throw new HttpError(400, "Identifiant invité manquant.");
  return { owner: `guest:${guest}` };
}

const id = (raw: string) => {
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new HttpError(400, "Identifiant invalide.");
  return value;
};

routes.post("/challenge/:id/start", asyncHandler(async (req, res) => {
  const { owner, userId } = soloIdentity(req);
  res.json(await startChallenge(id(req.params.id), owner, userId));
}));

routes.post("/attempt/:attemptId/next", asyncHandler(async (req, res) => {
  res.json(await nextQuestion(String(req.params.attemptId), soloIdentity(req).owner));
}));

routes.post("/attempt/:attemptId/answer", asyncHandler(async (req, res) => {
  res.json(await answerQuestion(String(req.params.attemptId), soloIdentity(req).owner, req.body?.given));
}));

export default routes;
