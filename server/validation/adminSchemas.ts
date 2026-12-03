import { z } from "zod";
import { HOST_SETTINGS_LIMITS } from "../../shared-types/rules";

// "superadmin" n'est jamais accepté ici : ce rôle ne se distribue que via le
// script de bootstrap (cf. server/scripts/setSuperAdmin.ts), jamais par API.
export const setRoleSchema = z.object({
  role: z.enum(["user", "admin"]),
});

export type SetRoleInput = z.infer<typeof setRoleSchema>;

const { lines, lineLength, nicknames, nicknameLength } = HOST_SETTINGS_LIMITS;
// Texte affiché en texte brut et lu par la synthèse vocale : seules la taille et le nombre sont bornés.
const lineList = (max: number, maxLength: number) => z.array(
  z.string().trim().min(1, "Une ligne est vide.").max(maxLength, `Une ligne dépasse ${maxLength} caractères.`),
).max(max, `${max} lignes maximum.`);

export const hostSettingsSchema = z.object({
  voice: z.boolean(),
  intro: lineList(lines, lineLength),
  outro: lineList(lines, lineLength),
  // Au moins un : sinon « {surnom} » laisserait un trou dans les règles.
  nicknames: lineList(nicknames, nicknameLength).min(1, "Il faut au moins un surnom."),
});
