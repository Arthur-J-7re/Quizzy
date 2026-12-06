import { Router } from "express";
import userRoutes from "./userRoutes";
import quizzRoutes from "./quizzRoutes";
import questionRoutes from "./questionRoutes";
import themeRoutes from "./themeRoutes";
import folderRoutes from "./folderRoutes";
import emissionRoutes from "./emissionRoutes";
import tagRoutes from "./tagRoutes";
import themeTagRoutes from "./themeTagRoutes";
import adminRoutes from "./adminRoutes";
import adminQuestionRoutes from "./adminQuestionRoutes";
import adminChallengeRoutes from "./adminChallengeRoutes";
import notificationRoutes from "./notificationRoutes";
import friendRoutes from "./friendRoutes";
import duelRoutes from "./duelRoutes";
import soloRoutes from "./soloRoutes";
import messageRoutes from "./messageRoutes";
import userManager from "../function/userManager";
import HostSettingsModel from "../Collection/hostSettings";
import asyncHandler from "../utils/asyncHandler";
import { loginSchema, registerSchema } from "../validation/userSchemas";
import { createLimiter } from "../utils/rateLimit";
import { HttpError } from "../utils/errorHandler";

const routes = Router();

// Quotas par IP (req.ip, cf. TRUST_PROXY dans index.ts). Seuls les échecs de
// connexion comptent, sans remise à zéro sur succès : sinon un attaquant
// remettrait son compteur à zéro en se connectant à son propre compte.
// En mode ngrok/LAN tout arrive via le proxy Vite (127.0.0.1) : quota partagé, acceptable en test.
const loginFailures = createLimiter({ max: 10, windowMs: 15 * 60_000 });
const registrations = createLimiter({ max: 30, windowMs: 60 * 60_000 });

routes.use("/user", userRoutes);
routes.use("/quizz", quizzRoutes);
routes.use("/question", questionRoutes);
routes.use("/theme", themeRoutes);
routes.use("/folder", folderRoutes);
routes.use("/emission", emissionRoutes);
routes.use("/tag", tagRoutes);
routes.use("/theme-tag", themeTagRoutes);
routes.use("/notification", notificationRoutes);
routes.use("/duel", duelRoutes);
routes.use("/solo", soloRoutes);
routes.use("/friend", friendRoutes);
routes.use("/message", messageRoutes);
// Préfixe le plus spécifique en premier : sinon adminRoutes ("/admin", avec
// son middleware requireRole(["superadmin"]) posé en `.use()` sans chemin)
// intercepte aussi "/admin/questions/*" avant qu'Express n'ait la chance de
// tester adminQuestionRoutes.
routes.use("/admin/questions", adminQuestionRoutes);
routes.use("/admin/challenges", adminChallengeRoutes);
routes.use("/admin", adminRoutes);

// Réglages des animateurs (voix, répliques) : publics, lus par chaque salon ; modifiés via /admin/hosts.
routes.get(
  "/hosts",
  asyncHandler(async (_req, res) => {
    res.json(await HostSettingsModel.find().select("-_id host_id voice intro outro nicknames").lean());
  })
);

routes.post(
  "/login",
  asyncHandler(async (req, res) => {
    const loginData = loginSchema.parse(req.body?.loginData);
    const key = req.ip ?? "?";
    if (!loginFailures.allowed(key)) {
      throw new HttpError(429, "Trop de tentatives de connexion, réessayez dans quelques minutes.");
    }
    const retour = await userManager.login(loginData);
    if (!retour.success) loginFailures.hit(key);
    res.status(retour.success ? 200 : 401).json(retour);
  })
);

routes.post(
  "/register",
  asyncHandler(async (req, res) => {
    const ip = req.ip ?? "?";
    if (!registrations.allowed(ip)) {
      throw new HttpError(429, "Trop de créations de compte, réessayez plus tard.");
    }
    registrations.hit(ip);
    const signupData = registerSchema.parse(req.body?.signupData);
    const retour = await userManager.register(signupData);
    res.status(retour.success ? 201 : 409).json(retour);
  })
);

export default routes;
