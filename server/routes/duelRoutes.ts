import { Router } from "express";
import duelRatingManager from "../function/duelRatingManager";
import token, { userIdFromToken } from "../utils/jwt";
import getIdFromReq from "../utils/getIdFromReq";
import asyncHandler from "../utils/asyncHandler";
import { HttpError } from "../utils/errorHandler";
import { DUEL_KINDS, type DuelKind } from "../../shared-types/duelMatch";

const routes = Router();

// Public : un invité voit les classements ; un compte connecté y retrouve en plus sa ligne.
routes.get(
  "/leaderboard/:kind",
  asyncHandler(async (req, res) => {
    const kind = String(req.params.kind).toUpperCase();
    if (!(DUEL_KINDS as string[]).includes(kind)) throw new HttpError(400, "Mode inconnu.");
    const userId = userIdFromToken(req.headers["authorization"]?.split(" ")[1]);
    res.json(await duelRatingManager.leaderboard(kind as DuelKind, userId));
  })
);

routes.get(
  "/ratings/me",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await duelRatingManager.myRatings(getIdFromReq(req)));
  })
);

export default routes;
