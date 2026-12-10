import { Router } from "express";
import userManager from "../function/userManager";
import token from "../utils/jwt";
import getIdFromReq from "../utils/getIdFromReq";
import asyncHandler from "../utils/asyncHandler";
import { HttpError } from "../utils/errorHandler";
import { updateUsernameSchema } from "../validation/userSchemas";
import { sanitizeAvatar } from "../../shared-types/avatar";
import { restrictAvatar } from "../../shared-types/achievements";
import achievementManager from "../function/achievementManager";
import { getCreationsSummary } from "../function/creationsSummary";

const routes = Router();

// Utilisé pour trouver qui ajouter en ami (cf. ROADMAP.md, Phase 5).
routes.get(
  "/search",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    const query = String(req.query.q ?? "");
    res.json(await userManager.searchUsers(query, userId));
  })
);

routes.put(
  "/updateUsername",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    // L'id vient du token, jamais du body : sinon n'importe qui pouvait
    // renommer n'importe quel compte en passant un autre user_id.
    const user_id = getIdFromReq(req);
    const { username } = updateUsernameSchema.parse(req.body);

    if (await userManager.usernameExist(username)) {
      throw new HttpError(409, "Ce nom d'utilisateur est déjà pris.");
    }

    const retour = await userManager.updateUsername(user_id, username);
    if (!retour.success) {
      throw new HttpError(500, "La mise à jour du nom d'utilisateur a échoué.");
    }
    res.json(retour);
  })
);

// Rôle actuel, lu en base : le client le relit au chargement et au retour sur
// l'onglet. Sinon il gardait celui reçu à la connexion, et un joueur nommé
// admin ne voyait pas l'espace admin tant qu'il ne s'était pas reconnecté.
routes.get(
  "/role",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json({ role: await userManager.getRole(getIdFromReq(req)) });
  })
);

// Tableau de bord de la page « Mes créations ».
routes.get(
  "/creations",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json(await getCreationsSummary(getIdFromReq(req)));
  })
);

// Avatar du compte : le client le recharge à la connexion, et l'enregistre
// depuis les paramètres du profil ou quand il le modifie dans un salon.
routes.get(
  "/avatar",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    res.json({ avatar: await userManager.getAvatar(getIdFromReq(req)) });
  })
);

routes.put(
  "/avatar",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    // Uniquement des index dans les listes fixes : jamais de SVG ni de couleur libre.
    const avatar = sanitizeAvatar(req.body?.avatar);
    if (!avatar) throw new HttpError(400, "Avatar invalide.");
    const restricted = restrictAvatar(avatar, await achievementManager.getAccess(getIdFromReq(req)));
    if (restricted.accessory !== avatar.accessory || restricted.pattern !== avatar.pattern || restricted.shape !== avatar.shape) {
      throw new HttpError(400, "Cette pièce n'est pas encore débloquée.");
    }
    if (!(await userManager.updateAvatar(getIdFromReq(req), avatar))) {
      throw new HttpError(404, "Compte introuvable.");
    }
    res.json({ avatar });
  })
);

routes.get(
  "/achievements",
  token.verifyToken,
  asyncHandler(async (req, res) => {
    const userId = getIdFromReq(req);
    await achievementManager.checkSeniority(userId);
    res.json(await achievementManager.summary(userId));
  })
);

export default routes;
