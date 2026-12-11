import { Router } from "express";
import achievementManager from "../function/achievementManager";
import quizzManager from "../function/quizzManager";
import questionManager from "../function/questionManager";
import token from "../utils/jwt";
import getIdFromReq from "../utils/getIdFromReq";
import asyncHandler from "../utils/asyncHandler";
import assertOwner from "../utils/assertOwner";
import { HttpError } from "../utils/errorHandler";
import { assertUsableQuestionIds } from "../function/questionAccess";
import { assertSafeImageUrls } from "../utils/imageUrl";
import { collectQuizzQuestionIds } from "../function/publicationStatus";
import { isQuizzEffectivelyPublic } from "../function/publicationStatus";
import { markChallengeEdited, proposeChallenge } from "../function/challengeManager";

const routes = Router();

const ownsQuizz = (userId: number, quizz_id: number) =>
  assertOwner(userId, quizz_id, quizzManager.getCreatorOfQuizz, "quizz");

routes.get(
  "/",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await quizzManager.getQuizzByCreator(getIdFromReq(req)));
  })
);

// Résout par lot des quizz déjà connus par id (ouverture directe d'un lien
// d'édition, sans état de navigation) — ne renvoie que ceux visibles par
// l'utilisateur (les siens ou publics).
routes.get(
  "/by-ids",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const ids = String(req.query.ids ?? "")
      .split(",")
      .map((id) => Number(id.trim()))
      .filter((id) => Number.isFinite(id));
    const quizzes = await quizzManager.getQuizzByIds(ids);
    const visible = await Promise.all(quizzes.map(async (q: any) =>
      q.creator === userId || (q.private === false && await isQuizzEffectivelyPublic(q))
    ));
    res.json(quizzes.filter((_: any, i: number) => visible[i]));
  })
);

// Réservé à l'écran d'édition du créateur : pourquoi son quizz "public" ne l'est pas encore vraiment (cf. ROADMAP.md, Phase 3).
routes.get(
  "/:id/publication-status",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const quizz_id = Number(req.params.id);
    await ownsQuizz(userId, quizz_id);
    res.json(await quizzManager.getPublicationStatus(quizz_id));
  })
);

// Envoie en validation mes questions privées du quizz, pour qu'il puisse devenir public.
routes.post(
  "/:id/request-publication",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const quizz_id = Number(req.params.id);
    await ownsQuizz(userId, quizz_id);
    const [quizz] = await quizzManager.getQuizzByIds([quizz_id]);
    res.json(await questionManager.requestPublicationMany(userId, collectQuizzQuestionIds(quizz)));
  })
);

routes.get(
  "/available-quizz",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await quizzManager.getAvailableQuizz(getIdFromReq(req)));
  })
);

routes.get(
  "/public-quizz",
  asyncHandler(async (_req, res) => {
    res.json(await quizzManager.getPublicQuizz());
  })
);

// Cette route n'avait pas de verifyToken alors qu'elle lisait req.user.id :
// elle levait une TypeError et laissait la requête pendante côté client.
routes.post(
  "/create",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const data = { ...req.body, creator: getIdFromReq(req) };
    assertSafeImageUrls(data);
    await assertUsableQuestionIds(data, data.creator);
    const retour: any = await quizzManager.createQuizz(data);
    if (!retour?.success || !retour.quizz_id) {
      throw new HttpError(400, retour?.error ?? "La création du quizz a échoué.");
    }
    // Seul le mode LIST envoie une questionList : les autres modes (GRID,
    // PICKANDBAN...) plantaient ici sur .map(undefined), rattrapé en silence
    // mais logué à chaque création.
    if (data.questionList) {
      await questionManager.addQuizzToQuestion(data.questionList, retour.quizz_id);
    }
    void achievementManager.increment(data.creator, "quizzCreated");
    res.status(201).json(retour);
  })
);

routes.put(
  "/update",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const quizz_id = Number(req.body?.quizz_id);
    await ownsQuizz(userId, quizz_id);
    assertSafeImageUrls(req.body);
    const [current] = await quizzManager.getQuizzByIds([quizz_id]);
    await assertUsableQuestionIds(req.body, userId, collectQuizzQuestionIds(current));
    const retour: any = await quizzManager.updateQuizz({ ...req.body, creator: userId });
    // Refus métier (quizz Cinq Étages mal formé) : 400 avec son message, comme à la création.
    if (retour?.success === false && retour.error) throw new HttpError(400, retour.error);
    if (retour?.success !== false) await markChallengeEdited(quizz_id);
    res.json(retour);
  })
);

routes.post(
  "/:id/propose-challenge",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const quizz_id = Number(req.params.id);
    await ownsQuizz(userId, quizz_id);
    await proposeChallenge(quizz_id, userId);
    res.json({ success: true });
  })
);

routes.delete(
  "/",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const quizz_id = Number(req.body?.quizz_id);
    await ownsQuizz(userId, quizz_id);
    const retour = await quizzManager.deleteQuizz(quizz_id);
    res.json(retour);
  })
);

export default routes;
