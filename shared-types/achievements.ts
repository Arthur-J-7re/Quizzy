/**
 * Succès et pièces d'avatar à débloquer. Forme, yeux, bouche, accessoire et
 * motif sont soumis au catalogue (`CATALOG_TRAITS`) ; seules les couleurs sont
 * toujours libres.
 * Le serveur est la seule source de vérité (compteurs, déblocages) ; ce module
 * ne porte que les règles pures partagées avec le client.
 */
import type { AvatarConfig } from "./avatar";

export type AchievementCounter =
  | "played" | "wins" | "teamWins" | "rankedDuelWins" | "masqueMotPlayed" | "masqueMotPerfect"
  | "trainings" | "challenges" | "quizzCreated" | "emissionsCreated" | "questionsApproved"
  | "friends" | "correctAnswers" | "seniorityDays" | "completed"
  | "phareOuestWins" | "jokerWins" | "listWins" | "pointsWins" | "brWins" | "gridWins" | "pickBanWins"
  | "timerWins" | "duelWins" | "cinqEtagesWins" | "conqueteWins";

/**
 * Victoire dans une partie d'un seul mode : compteur propre au mode (missions de mode).
 * Certains n'ont pas encore de succès : ils comptent dès maintenant pour que la récompense, une fois ajoutée, tienne compte des victoires passées.
 */
export const MODE_WIN_COUNTER: Partial<Record<string, AchievementCounter>> = {
  PHAREOUEST: "phareOuestWins", JOKER: "jokerWins", LIST: "listWins", POINTS: "pointsWins", BR: "brWins", GRID: "gridWins",
  PICKANDBAN: "pickBanWins", TIMER: "timerWins", DUEL: "duelWins", CINQETAGES: "cinqEtagesWins", CONQUETE: "conqueteWins",
};

/** Traits dont certaines pièces se débloquent (les couleurs restent toutes libres). */
export const CATALOG_TRAITS = ["accessory", "pattern", "shape", "eyes", "mouth"] as const;
export type PieceRef = { trait: (typeof CATALOG_TRAITS)[number]; index: number };
export type ReservedKey = "crown" | "founder" | "brush" | "shoes";

const acc = (index: number): PieceRef => ({ trait: "accessory", index });
const pat = (index: number): PieceRef => ({ trait: "pattern", index });
const shape = (index: number): PieceRef => ({ trait: "shape", index });
const eyes = (index: number): PieceRef => ({ trait: "eyes", index });
const mouth = (index: number): PieceRef => ({ trait: "mouth", index });

/** `hidden` : mission cachée, ni affichée ni comptée dans « tous les succès » tant qu'elle n'est pas débloquée. */
type Achievement = { id: string; counter: AchievementCounter; threshold: number; label: string; reward: PieceRef; hidden?: boolean };
const a = (id: string, counter: AchievementCounter, threshold: number, label: string, reward: PieceRef): Achievement =>
  ({ id, counter, threshold, label, reward });

export const ACHIEVEMENTS: readonly Achievement[] = [
  a("played1", "played", 1, "Jouer une partie", acc(4)),
  a("played10", "played", 10, "Jouer 10 parties", acc(20)),
  a("played50", "played", 50, "Jouer 50 parties", pat(4)),
  a("wins1", "wins", 1, "Gagner une partie", acc(8)),
  a("wins10", "wins", 10, "Gagner 10 parties", acc(16)),
  a("wins50", "wins", 50, "Gagner 50 parties", acc(22)),
  a("teamWins10", "teamWins", 10, "Gagner 10 parties en équipe", pat(7)),
  a("phareOuest1", "phareOuestWins", 1, "Gagner une partie de Phare Ouest", acc(28)),
  a("phareOuest10", "phareOuestWins", 10, "Gagner 10 parties de Phare Ouest", acc(30)),
  a("joker1", "jokerWins", 1, "Gagner une partie de Joker en folie", acc(29)),
  a("pickBan1", "pickBanWins", 1, "Gagner une partie de Pick & Ban", eyes(9)),
  a("pickBan10", "pickBanWins", 10, "Gagner 10 parties de Pick & Ban", shape(4)),
  a("br1", "brWins", 1, "Gagner une partie de Battle Royale", acc(10)),
  a("list1", "listWins", 1, "Gagner une partie de Quizz", mouth(7)),
  a("points1", "pointsWins", 1, "Gagner une partie de Points", mouth(12)),
  a("grid1", "gridWins", 1, "Gagner une partie de Grid", eyes(17)),
  a("cinqEtages1", "cinqEtagesWins", 1, "Gagner une partie de Cinq Étages", acc(23)),
  a("conquete1", "conqueteWins", 1, "Gagner une partie de Conquête", eyes(16)),
  a("timer1", "timerWins", 1, "Gagner une partie de Timer", eyes(7)),
  a("duelMode1", "duelWins", 1, "Gagner une partie de Duel", mouth(8)),
  a("duel1", "rankedDuelWins", 1, "Gagner un duel classé", acc(18)),
  a("masqueMot1", "masqueMotPlayed", 1, "Jouer une partie de Masque-mot", acc(17)),
  a("masqueMotPerfect", "masqueMotPerfect", 1, "Réussir un Masque-mot parfait (10 manches)", acc(7)),
  a("training1", "trainings", 1, "Faire un entraînement", acc(15)),
  a("challenge1", "challenges", 1, "Terminer un défi", acc(11)),
  a("quizz1", "quizzCreated", 1, "Créer un quizz", acc(14)),
  a("emission1", "emissionsCreated", 1, "Créer une émission", acc(24)),
  a("question1", "questionsApproved", 1, "Faire valider une question", acc(21)),
  a("friends3", "friends", 3, "Avoir 3 amis", acc(12)),
  a("correct100", "correctAnswers", 100, "Donner 100 bonnes réponses", pat(5)),
  a("correct1000", "correctAnswers", 1000, "Donner 1000 bonnes réponses", pat(8)),
  a("senior1y", "seniorityDays", 365, "Un an sur Quizzy", pat(6)),
  // Débloqué par newlyReached quand tous les autres le sont : le compteur `completed` n'est jamais incrémenté.
  { id: "complete", counter: "completed", threshold: 1, label: "100 %", reward: { trait: "shape", index: 5 }, hidden: true },
];

export const RESERVED_PIECES: Record<ReservedKey, PieceRef & { label: string }> = {
  crown: { ...acc(2), label: "Couronne" },
  founder: { ...acc(25), label: "Badge fondateur" },
  brush: { ...acc(26), label: "Pinceau" },
  shoes: { ...acc(31), label: "Chaussures de course" },
};

export const FREE_PIECES: Record<PieceRef["trait"], number[]> = {
  accessory: [0, 1, 3, 5, 6, 9, 13, 19, 27],
  pattern: [0, 1, 2, 3],
  shape: [0, 1, 2, 3, 6],
  // Cyclope (9), Reptile (16) et Trois yeux (17) : missions de mode.
  eyes: [0, 1, 2, 3, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15, 18, 19],
  // Bisou (7) et Bec (12) : missions de mode.
  mouth: [0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 13],
};

/** `null` = invité : seules les pièces libres. */
export type PieceAccess = { unlocked: string[]; grants: ReservedKey[]; superadmin: boolean } | null;

/** Renvoyé par `GET /user/achievements` (dates en ISO dans le JSON). */
export type AchievementSummary = {
  counters: Partial<Record<AchievementCounter, number>>;
  unlocked: { id: string; at: string }[];
  grants: ReservedKey[];
  superadmin: boolean;
};

export function pieceStatus(ref: PieceRef):
  | { kind: "free" }
  | { kind: "achievement"; achievementId: string }
  | { kind: "reserved"; key: ReservedKey }
  | { kind: "unknown" } {
  if (FREE_PIECES[ref.trait].includes(ref.index)) return { kind: "free" };
  const same = (r: PieceRef) => r.trait === ref.trait && r.index === ref.index;
  const ach = ACHIEVEMENTS.find((x) => same(x.reward));
  if (ach) return { kind: "achievement", achievementId: ach.id };
  const key = (Object.keys(RESERVED_PIECES) as ReservedKey[]).find((k) => same(RESERVED_PIECES[k]));
  // Index dans aucune table (pièce ajoutée sans être classée) : fermé, jamais libre par défaut.
  return key ? { kind: "reserved", key } : { kind: "unknown" };
}

export function canUsePiece(access: PieceAccess, ref: PieceRef): boolean {
  const s = pieceStatus(ref);
  if (s.kind === "free") return true;
  if (!access) return false;
  if (access.superadmin) return true;
  if (s.kind === "unknown") return false;
  return s.kind === "achievement" ? access.unlocked.includes(s.achievementId) : access.grants.includes(s.key);
}

/** Les pièces interdites passent à 0 : un avatar déjà enregistré reste lisible. */
export function restrictAvatar(avatar: AvatarConfig, access: PieceAccess): AvatarConfig {
  const out = { ...avatar };
  for (const trait of CATALOG_TRAITS) {
    if (!canUsePiece(access, { trait, index: out[trait] })) out[trait] = 0;
  }
  return out;
}

/** Vrai si restrictAvatar a retiré une pièce. */
export function piecesDiffer(a: AvatarConfig, b: AvatarConfig): boolean {
  return CATALOG_TRAITS.some((t) => a[t] !== b[t]);
}

export function newlyReached(counters: Partial<Record<AchievementCounter, number>>, unlocked: string[]): string[] {
  const reached = ACHIEVEMENTS
    .filter((x) => !x.hidden && (counters[x.counter] ?? 0) >= x.threshold && !unlocked.includes(x.id))
    .map((x) => x.id);
  // « 100 % » en dernier, quel que soit le succès qui complète la liste (ancienneté comprise).
  const all = [...unlocked, ...reached];
  if (!all.includes("complete") && ACHIEVEMENTS.every((x) => x.hidden || all.includes(x.id))) reached.push("complete");
  return reached;
}

/**
 * Ordre d'affichage des pièces d'un trait dans l'éditeur : libres d'abord, puis celles des missions
 * dans l'ordre du catalogue (regroupé par type de mission), puis les réservées. Tri stable : à rang
 * égal, l'ordre reçu (ex. ordre d'affichage des formes) est gardé.
 */
export function sortPieces(trait: PieceRef["trait"], indexes: number[]): number[] {
  const rank = (index: number) => {
    const s = pieceStatus({ trait, index });
    if (s.kind === "free") return 0;
    if (s.kind === "achievement") return 1 + ACHIEVEMENTS.findIndex((a) => a.id === s.achievementId);
    return s.kind === "reserved" ? 1000 : 2000;
  };
  return indexes.map((index, pos) => ({ index, pos, r: rank(index) }))
    .sort((a, b) => a.r - b.r || a.pos - b.pos)
    .map((x) => x.index);
}
