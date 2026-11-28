import { Router } from "express";
import themeTagManager from "../function/themeTagManager";
import asyncHandler from "../utils/asyncHandler";

const routes = Router();

/** Tags de thème canoniques + nombre de thèmes (sélecteur du remplissage automatique des thèmes). */
routes.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json(await themeTagManager.getAllThemeTags());
  })
);

export default routes;
