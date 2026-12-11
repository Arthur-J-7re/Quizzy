import { Router } from "express";
import achievementManager from "../function/achievementManager";
import emissionManager from "../function/emissionManager";
import token from "../utils/jwt";
import getIdFromReq from "../utils/getIdFromReq";
import asyncHandler from "../utils/asyncHandler";
import assertOwner from "../utils/assertOwner";
import { HttpError } from "../utils/errorHandler";
import { collectEmissionQuestionIds, isEmissionEffectivelyPublic } from "../function/publicationStatus";
import questionManager from "../function/questionManager";
import { emissionHasMasqueMot } from "../../shared-types/masqueMot";
import { emissionHasPhareOuest } from "../../shared-types/phareOuest";

// L'étape Masque-mot n'existe que dans son propre salon à deux (cf. masqueMotRoomError).
const MASQUE_MOT_IN_EMISSION = "Le Masque-mot ne peut pas faire partie d'une émission.";
const PHARE_OUEST_IN_EMISSION = "Phare Ouest ne peut pas faire partie d'une émission.";

const routes = Router();

const ownsEmission = (userId: number, emission_id: number) =>
  assertOwner(userId, emission_id, emissionManager.getCreatorOfEmission, "émission");

routes.get(
  "/",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await emissionManager.getEmissionByCreator(getIdFromReq(req)));
  })
);

// Résout par lot des émissions déjà connues par id (ouverture directe d'un
// lien d'édition, sans état de navigation) — ne renvoie que celles visibles
// par l'utilisateur (les siennes ou publiques).
routes.get(
  "/by-ids",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const ids = String(req.query.ids ?? "")
      .split(",")
      .map((id) => Number(id.trim()))
      .filter((id) => Number.isFinite(id));
    const emissions = await emissionManager.getEmissionsByIds(ids);
    const visible = await Promise.all(emissions.map(async (e: any) =>
      e.creator === userId || (e.private === false && await isEmissionEffectivelyPublic(e))
    ));
    res.json(emissions.filter((_: any, i: number) => visible[i]));
  })
);

// Réservé à l'écran d'édition du créateur : pourquoi son émission "publique" ne l'est pas encore vraiment (cf. ROADMAP.md, Phase 3).
routes.get(
  "/:id/publication-status",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const emission_id = Number(req.params.id);
    await ownsEmission(userId, emission_id);
    res.json(await emissionManager.getPublicationStatus(emission_id));
  })
);

// Envoie en validation mes questions privées des quizz de l'émission, pour qu'elle puisse devenir publique.
routes.post(
  "/:id/request-publication",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const emission_id = Number(req.params.id);
    await ownsEmission(userId, emission_id);
    const [emission] = await emissionManager.getEmissionsByIds([emission_id]);
    res.json(await questionManager.requestPublicationMany(userId, await collectEmissionQuestionIds(emission)));
  })
);

routes.get(
  "/available-emissions",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await emissionManager.getAvailableEmissions(getIdFromReq(req)));
  })
);

routes.get(
  "/public-emissions",
  asyncHandler(async (_req, res) => {
    res.json(await emissionManager.getPublicEmissions());
  })
);

routes.post(
  "/create",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const creator = getIdFromReq(req);
    if (emissionHasMasqueMot(req.body?.steps)) throw new HttpError(400, MASQUE_MOT_IN_EMISSION);
    if (emissionHasPhareOuest(req.body?.steps)) throw new HttpError(400, PHARE_OUEST_IN_EMISSION);
    const emission = await emissionManager.create({ ...req.body, creator });
    if (!emission.success || !emission.emission_id) {
      throw new HttpError(400, "La création de l'émission a échoué.");
    }
    void achievementManager.increment(creator, "emissionsCreated");
    res.status(201).json({ success: true, emission_id: emission.emission_id });
  })
);

routes.put(
  "/update",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const { emission_id, data } = req.body ?? {};
    await ownsEmission(userId, Number(emission_id));
    if (emissionHasMasqueMot(data?.steps)) throw new HttpError(400, MASQUE_MOT_IN_EMISSION);
    if (emissionHasPhareOuest(data?.steps)) throw new HttpError(400, PHARE_OUEST_IN_EMISSION);
    // emission_id vit hors de `data` dans le payload : oublié ici, l'update
    // échouait systématiquement faute de trouver le document à modifier.
    res.json(await emissionManager.update({ ...data, emission_id, creator: userId }));
  })
);

routes.delete(
  "/",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    // DELETE porte un corps JSON (cf. requestScheme.ts), pas de query string :
    // lire req.query ici renvoyait toujours NaN et la suppression échouait
    // systématiquement avec "Identifiant de émission invalide."
    const emission_id = Number(req.body?.emission_id);
    await ownsEmission(userId, emission_id);
    const retour = await emissionManager.deleteEmission(emission_id);
    res.json(retour);
  })
);

export default routes;
