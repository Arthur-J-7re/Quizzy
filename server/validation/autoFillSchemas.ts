import { z } from "zod";

const tagList = z.array(z.string().trim().min(1).max(50)).max(500).default([]);
const idList = z.array(z.number().int()).max(2000).default([]);

/** POST /question/auto-fill — les types autorisés sont déduits du profil côté serveur. */
export const autoFillSchema = z
  .object({
    profile: z.enum(["LIST", "COUP_PAR_COUP", "FACE_A_FACE", "NINE_POINTS", "JOKER", "THEME", "GRID_NEUTRAL"]),
    count: z.number().int().min(1).max(200),
    wantedTags: tagList,
    excludedTags: tagList,
    level: z.enum(["all", "easy", "medium", "hard", "mixed"]).default("all"),
    forcedType: z.enum(["ALL", "QCM", "CASH", "DCC"]).optional(),
    excludedIds: idList,
    currentCount: z.number().int().min(0).max(2000).default(0),
    currentChoice: z.number().int().min(0).max(2000).optional(),
    currentFree: z.number().int().min(0).max(2000).optional(),
  })
  .strict();

/** POST /theme/auto-fill */
export const themeAutoFillSchema = z
  .object({
    count: z.number().int().min(1).max(100),
    wantedTags: tagList,
    excludedTags: tagList,
    minQuestions: z.number().int().min(0).max(100).default(1),
    excludedIds: idList,
  })
  .strict();
