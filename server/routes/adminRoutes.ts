import { Router } from "express";
import achievementManager from "../function/achievementManager";
import userManager from "../function/userManager";
import statsManager from "../function/statsManager";
import { presence } from "../social/socialSocket";
import token from "../utils/jwt";
import requireRole from "../utils/requireRole";
import asyncHandler from "../utils/asyncHandler";
import { HttpError } from "../utils/errorHandler";
import { hostSettingsSchema, setRoleSchema } from "../validation/adminSchemas";
import HostSettingsModel from "../Collection/hostSettings";
import { HOST_IDS } from "../../shared-types/rules";
import { RESERVED_PIECES, type ReservedKey } from "../../shared-types/achievements";

const routes = Router();

// Toutes les routes admin passent d'abord par verifyToken (pour avoir un
// user_id), puis par requireRole pour vérifier le rôle en base.
routes.use(token.verifyToken, requireRole(["superadmin"]));

routes.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    res.json({ ...(await statsManager.getDashboard()), online: presence.onlineCount() });
  })
);

routes.get(
  "/users",
  asyncHandler(async (req, res) => {
    // "user" ajouté ici (au-delà de admin/superadmin) pour permettre de
    // vérifier le rôle courant d'un compte trouvé via GET /user/search
    // avant de le promouvoir (cf. ROADMAP.md, Phase 6).
    const role = req.query.role === "superadmin" ? "superadmin" : req.query.role === "user" ? "user" : "admin";
    res.json(await userManager.listUsersByRole(role));
  })
);

routes.put(
  "/users/:id/role",
  asyncHandler(async (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId)) {
      throw new HttpError(400, "Identifiant d'utilisateur invalide.");
    }
    const { role } = setRoleSchema.parse(req.body);
    // Un super admin ne se rétrograde pas par l'API (ni un autre, ni soi-même) :
    // ce rôle ne se gère que par le script de bootstrap.
    if ((await userManager.getRole(targetId)) === "superadmin") {
      throw new HttpError(403, "Le rôle d'un super admin ne se modifie pas ici.");
    }

    const retour = await userManager.setRole(targetId, role);
    if (!retour.success) {
      throw new HttpError(retour.message ? 404 : 500, retour.message ?? "La mise à jour du rôle a échoué.");
    }
    achievementManager.invalidateAccess(targetId);
    res.json(retour);
  })
);

const userIdParam = (raw: string) => {
  const id = Number(raw);
  if (!Number.isInteger(id)) throw new HttpError(400, "Identifiant d'utilisateur invalide.");
  return id;
};

routes.get(
  "/cosmetics/:userId",
  asyncHandler(async (req, res) => {
    res.json({ grants: (await achievementManager.summary(userIdParam(req.params.userId))).grants });
  })
);

routes.put(
  "/cosmetics/:userId",
  asyncHandler(async (req, res) => {
    const userId = userIdParam(req.params.userId);
    const grants = req.body?.grants;
    const known = Object.keys(RESERVED_PIECES);
    if (!Array.isArray(grants) || grants.some((g) => !known.includes(g))) {
      throw new HttpError(400, "Pièces invalides.");
    }
    if (!(await userManager.getRole(userId))) throw new HttpError(404, "Joueur introuvable.");
    const unique = [...new Set(grants)] as ReservedKey[];
    await achievementManager.setGrants(userId, unique);
    res.json({ grants: unique });
  })
);

routes.put(
  "/hosts/:id",
  asyncHandler(async (req, res) => {
    const host_id = req.params.id;
    if (!(HOST_IDS as readonly string[]).includes(host_id)) {
      throw new HttpError(404, "Animateur inconnu.");
    }
    const settings = hostSettingsSchema.parse(req.body);
    await HostSettingsModel.updateOne({ host_id }, { $set: settings }, { upsert: true });
    res.json({ host_id, ...settings });
  })
);

export default routes;
