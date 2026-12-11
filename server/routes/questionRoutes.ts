import { Router } from "express";
import questionManager from "../function/questionManager";
import themeManager from "../function/themeManager";
import quizzManager from "../function/quizzManager";
import token from "../utils/jwt";
import getIdFromReq from "../utils/getIdFromReq";
import asyncHandler from "../utils/asyncHandler";
import assertOwner from "../utils/assertOwner";
import folderManager from "../function/folderManager";
import { parseFolderMove } from "../function/folderUpdate";
import { HttpError } from "../utils/errorHandler";
import { QUESTION_STATUS_VALUES } from "../../shared-types/questionStatus";
import { autoFillSchema } from "../validation/autoFillSchemas";
import { autoFillQuestions } from "../function/questionAutoFill";

const routes = Router();

const ownsQuestion = (userId: number, question_id: number) =>
  assertOwner(userId, question_id, questionManager.getCreatorOfQuestion, "question");

routes.get(
  "/",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await questionManager.getQuestionByCreator(getIdFromReq(req)));
  })
);

routes.get(
  "/available-questions",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await questionManager.getAvailableQuestions(getIdFromReq(req)));
  })
);

const parseFolderIdParam = (raw: unknown): number | "none" | undefined => {
  if (raw === "none") return "none";
  if (raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
};

// Envoi en validation de plusieurs questions (sélection de Mes questions) : seules mes privées partent.
routes.post(
  "/request-publication",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const ids = req.body?.question_ids;
    if (!Array.isArray(ids) || ids.length > 500 || !ids.every((id) => Number.isInteger(id))) {
      throw new HttpError(400, "Liste de questions invalide (500 au plus).");
    }
    res.json(await questionManager.requestPublicationMany(getIdFromReq(req), ids));
  })
);

routes.get(
  "/search",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const scopeRaw = String(req.query.scope ?? "all");
    const scope = scopeRaw === "mine" || scopeRaw === "public" ? scopeRaw : "all";
    const tags = typeof req.query.tags === "string" && req.query.tags.length > 0
      ? req.query.tags.split(",").map((t) => t.trim()).filter(Boolean)
      : undefined;

    res.json(await questionManager.getFilteredQuestions(userId, {
      scope,
      folder_id: parseFolderIdParam(req.query.folder_id),
      tags,
      mode: req.query.mode ? String(req.query.mode) : undefined,
      search: req.query.search ? String(req.query.search) : undefined,
      status: QUESTION_STATUS_VALUES.find((s) => s === req.query.status),
      skip: req.query.skip ? Number(req.query.skip) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    }));
  })
);

// Résout par lot les questions déjà sélectionnées mais absentes de la page
// filtrée courante (cf. cache client du picker de questions) — ne renvoie
// que celles que l'utilisateur a le droit de voir (les siennes ou publiques).
routes.get(
  "/by-ids",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const ids = String(req.query.ids ?? "")
      .split(",")
      .map((id) => Number(id.trim()))
      .filter((id) => Number.isFinite(id));
    const questions = await questionManager.getQuestionsByIds(ids);
    res.json(questions.filter((q: any) => q.creator === userId || q.status === "approved"));
  })
);

const toIdArray = (raw: unknown): number[] =>
  Array.isArray(raw) ? raw.map(Number).filter((id) => Number.isFinite(id)) : [];

// Remplissage automatique d'un éditeur : visibilité de création (approuvées
// ou du créateur connecté), types déduits du profil — cf. questionAutoFill.
routes.post(
  "/auto-fill",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await autoFillQuestions(autoFillSchema.parse(req.body ?? {}), getIdFromReq(req)));
  })
);

routes.post(
  "/create",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const data = { ...req.body, creator: userId };
    // Rangée dès la création : seulement dans un dossier de questions à soi, vérifié avant de créer.
    const folderId = Number.isInteger(req.body.folder_id) ? Number(req.body.folder_id) : null;
    if (folderId !== null) await folderManager.assertUsableFolder(userId, folderId, "question");

    const create = {
      QCM: questionManager.createQCMQuestion,
      FREE: questionManager.createFreeQuestion,
      VF: questionManager.createVFQuestion,
      DCC: questionManager.createDCCQuestion,
      INTRUS: questionManager.createIntrusQuestion,
      FACE_A_FACE: questionManager.createFaceAFaceQuestion,
    }[data.mode as string];

    if (!create) {
      throw new HttpError(400, "Mode de question inconnu.");
    }

    const retour = await create(data);
    if (!retour?.success) {
      throw new HttpError(400, "La création de la question a échoué.");
    }
    const question_id = Number(retour.question_id);
    if (folderId !== null) await questionManager.moveToFolder([question_id], folderId);

    // Rattachement à des thèmes/quizz lists existants + demande de
    // publication immédiate ("créer et publier") : réservé à la création,
    // et uniquement exécuté une fois la question effectivement créée avec
    // succès (cf. demande produit : "ça s'ajoute que si la question a été
    // créée avec succès").
    const attachedThemes = await themeManager.attachQuestion(toIdArray(req.body.themeIds), question_id, userId);
    const attachedQuizzLists = await quizzManager.attachQuestionToLists(toIdArray(req.body.quizzListIds), question_id, userId);

    let publicationRequested = false;
    if (req.body.publish) {
      const pubRetour = await questionManager.requestPublication(question_id);
      publicationRequested = !!pubRetour.success;
    }

    res.status(201).json({ ...retour, attachedThemes, attachedQuizzLists, publicationRequested });
  })
);

routes.put(
  "/update",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const { question_id, data } = req.body ?? {};
    await ownsQuestion(userId, Number(question_id));

    const update = {
      QCM: questionManager.updateQCMQuestion,
      FREE: questionManager.updateFreeQuestion,
      VF: questionManager.updateVFQuestion,
      DCC: questionManager.updateDCCQuestion,
      INTRUS: questionManager.updateIntrusQuestion,
      FACE_A_FACE: questionManager.updateFaceAFaceQuestion,
    }[data?.mode as string];

    if (!update) {
      throw new HttpError(400, "Mode de question inconnu.");
    }
    res.json(await update({ ...req.body, data: { ...data, creator: userId } }));
  })
);

/**
 * Rangement : ne touche qu'au dossier. Passer par /update renvoyait une
 * question approuvée en validation (et ses défis en modération).
 */
routes.put(
  "/folder",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const move = parseFolderMove(req.body);
    if (!move) throw new HttpError(400, "Rangement invalide.");
    if (move.folder_id !== null) await folderManager.assertUsableFolder(userId, move.folder_id, "question");
    for (const id of move.ids) await ownsQuestion(userId, id);
    res.json(await questionManager.moveToFolder(move.ids, move.folder_id));
  })
);

routes.delete(
  "/",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const question_id = Number(req.query.question_id);
    await ownsQuestion(userId, question_id);
    const retour = await questionManager.deleteQuestion(question_id);
    res.json(retour);
  })
);

// Réservé au créateur : demande la publication d'une question private/rejected (cf. ROADMAP.md, Phase 2).
routes.post(
  "/:question_id/request-publication",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const question_id = Number(req.params.question_id);
    await ownsQuestion(userId, question_id);
    const retour = await questionManager.requestPublication(question_id);
    if (!retour.success) {
      throw new HttpError(400, retour.message ?? "La demande de publication a échoué.");
    }
    res.json(retour);
  })
);

export default routes;
