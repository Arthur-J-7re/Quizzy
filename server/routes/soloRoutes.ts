import { Router, type Request } from "express";
import { userIdFromToken } from "../utils/jwt";
import asyncHandler from "../utils/asyncHandler";
import { HttpError } from "../utils/errorHandler";
import { createLimiter } from "../utils/rateLimit";
import { answerQuestion, nextQuestion, soloSessions, startChallenge } from "../function/challengePlay";
import { answerTraining, nextTraining, startTraining, stopTraining } from "../function/trainingPlay";
import { listApprovedChallenges } from "../function/challengeManager";
import { challengeLeaderboard } from "../function/challengeLeaderboard";
import tagManager from "../function/tagManager";
import { TRAINING_IDLE_MS } from "../../shared-types/solo";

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

routes.get("/challenges", asyncHandler(async (req, res) => {
  const userId = userIdFromToken(req.headers["authorization"]?.split(" ")[1]);
  res.json(await listApprovedChallenges(userId, {
    search: typeof req.query.search === "string" ? req.query.search : undefined,
    notPlayed: req.query.notPlayed === "1",
  }));
}));

routes.get("/leaderboard", asyncHandler(async (req, res) => {
  res.json(await challengeLeaderboard(userIdFromToken(req.headers["authorization"]?.split(" ")[1])));
}));

routes.post("/training/start", asyncHandler(async (req, res) => {
  // Le sélecteur de tags du client travaille en noms (comme pour Points/BR) ; aucun nom choisi = tous les thèmes.
  const names = (raw: unknown) => (Array.isArray(raw) ? raw.map(String).slice(0, 200) : []);
  const wanted = names(req.body?.tagNames);
  const tags = wanted.length ? await tagManager.lookupTagIds(wanted) : null;
  const excludedTags = await tagManager.lookupTagIds(names(req.body?.excludedTagNames));
  const formats = names(req.body?.formats);
  res.json(await startTraining(soloIdentity(req).owner, { tags, excludedTags, formats }));
}));

routes.post("/training/:id/next", asyncHandler(async (req, res) => {
  res.json(await nextTraining(String(req.params.id), soloIdentity(req).owner));
}));

routes.post("/training/:id/answer", asyncHandler(async (req, res) => {
  res.json(await answerTraining(String(req.params.id), soloIdentity(req).owner, req.body?.given));
}));

routes.post("/training/:id/stop", asyncHandler(async (req, res) => {
  res.json(await stopTraining(String(req.params.id), soloIdentity(req).owner));
}));

// Séries et parties abandonnées : oubliées après 1 h sans requête (une tentative classée reste en base).
setInterval(() => soloSessions.sweep(TRAINING_IDLE_MS), 10 * 60_000).unref();

export default routes;
