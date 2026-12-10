import type { QuestionStatus } from "./questionStatus";

export enum Mode {
    QCM = "QCM",
    FREE = "FREE",
    DCC = "DCC",
    VF = "VF",
    /**
     * Round "Coup par Coup" (12 Coups de Midi) : 7 entrées reliées par un
     * point commun, 1 seule est fausse (l'intrus) — cf. shared-types/scoring.ts
     * FORCED_TYPE_ALLOWED_MODES.QCM (seul contexte où elle peut aussi être
     * tirée hors de son quizz dédié, transformée en QCM 4 choix).
     */
    INTRUS = "INTRUS",
    /**
     * Round "Face à Face" (Questions pour un Champion) : réponse libre comme
     * FREE, mais réservée au blueprint QPUC (jamais tirée dans un quizz/pool
     * générique) — cf. shared-types/emission.ts EMISSION_BLUEPRINTS.
     */
    FACE_A_FACE = "FACE_A_FACE",
}

export enum DCCMode {
  CARRE = "Carre",
  DUO = "Duo",
  CASH = "Cash"
}

export interface IQuestionBase {
  question_id: number;
  // Nommé "creator" et non "author" : c'est le nom du champ en base, et c'est
  // la clé que le serveur comme le client manipulent déjà partout.
  creator: number;
  mode: Mode;
  title: string;
  status: QuestionStatus;
  // Motif du dernier refus admin (cf. shared-types/questionStatus.ts) : posé
  // sur "rejected", effacé dès qu'une nouvelle demande de publication part.
  rejectionReason?: string;
  // Serveur seulement : posé à la première approbation (succès « question validée »).
  approvalCounted?: boolean;
  // Auto-assignation en modération : un admin "prend" une question pour
  // signaler aux autres qu'elle est en cours de review (cf. ROADMAP.md,
  // Phase 2). Pas un verrou dur : informatif, n'importe quel admin peut
  // relâcher ou approuver/rejeter quand même.
  reviewingBy?: number;
  reviewingAt?: Date;
  quizz: number[];
  playlist: number[];
  level?: number;
  report?: { date: Date; reporter: number }[];
  played?: number;
  succeed?: number;
  tags?: string[];
  // Absent = "sans dossier" (défaut). Dossier libre, à plat, propre à
  // chaque créateur (cf. shared-types/folder.ts).
  folder_id?: number;
  // Absent sur les documents créés avant la Phase 6 (pas de backfill) :
  // ceux-ci n'apparaissent simplement pas dans le flux d'activité récente.
  createdAt?: Date;
}

export interface IQCMQuestion extends IQuestionBase {
  mode: Mode.QCM;
  choices: { ans1: string; ans2: string; ans3: string; ans4: string };
  answer: number;
  // Posé par le serveur : ordre d'affichage des 4 propositions (index 1-4),
  // identique pour tous les joueurs d'une room. `answer` reste l'index
  // canonique, non affecté par cet ordre d'affichage.
  choiceOrder?: number[];
}

export interface IFreeQuestion extends IQuestionBase {
  mode: Mode.FREE;
  answers: string[];
}

export interface IDCCQuestion extends IQuestionBase {
  mode: Mode.DCC;
  carre: { ans1: string; ans2: string; ans3: string; ans4: string };
  duo: number;
  answer: number;
  cash: string[];
  // Posé par le serveur quand le quizz force un type de question (voir
  // shared-types/scoring.ts) : le client doit jouer ce sous-mode directement
  // au lieu de proposer le sélecteur Duo/Carré/Cash.
  forcedDccMode?: "CARRE" | "DUO" | "CASH";
  // Posé par le serveur : ordre d'affichage des 4 propositions en mode Carré
  // (index 1-4), identique pour tous les joueurs d'une room.
  choiceOrder?: number[];
  // Posé par le serveur : les 2 propositions du mode Duo (la bonne réponse et
  // son "duo"), déjà résolues en texte et mélangées — le client n'a jamais
  // besoin de `answer` (masqué tant que la question n'est pas révélée) pour
  // les afficher, contrairement à l'ancienne implémentation client-only.
  duoChoices?: { id: number; value: string }[];
}

export interface IVFQuestion extends IQuestionBase {
  mode: Mode.VF;
  truth: boolean;
}

/**
 * `title` (champ de base) porte la formulation "point commun" (ex. "Quel
 * réalisateur est bien associé à son film ?"), affichée avec les 7 entrées en
 * mode Intrus natif (quizz Coup par Coup). `qcmTitle` porte la formulation
 * inversée pour la transformation QCM (ex. "Quel réalisateur n'est PAS bien
 * associé à son film ?"), utilisée quand la question est tirée hors de son
 * quizz dédié (cf. threadHelper.resolveIntrusAsQcm) — jamais montrée avec les
 * 7 entrées, seulement avec les 4 choix générés par la transformation.
 */
export interface IIntrusQuestion extends IQuestionBase {
  mode: Mode.INTRUS;
  /** Les propositions affichées ensemble ; une seule est fausse. */
  entries: string[];
  /** Index (0-based) de l'entrée fausse (l'intrus) parmi `entries`. */
  intrusIndex: number;
  qcmTitle: string;
  /** Posé par le serveur : ordre d'affichage des entrées, identique pour tous les joueurs d'une room. */
  entryOrder?: number[];
}

/**
 * `title` reste un intitulé court à usage interne (bibliothèque, gestion) —
 * jamais montré aux joueurs. Ce qu'ils voient, c'est `clues` : 4 indices, du
 * plus difficile (révélé en premier) au plus facile, un à la fois, cf.
 * FaceAFaceDuelGame. Le nombre d'indices révélés avant la bonne réponse
 * détermine les points gagnés.
 */
export interface IFaceAFaceQuestion extends IQuestionBase {
  mode: Mode.FACE_A_FACE;
  clues: [string, string, string, string];
  answers: string[];
}

export type Question =
  | IQCMQuestion
  | IFreeQuestion
  | IDCCQuestion
  | IVFQuestion
  | IIntrusQuestion
  | IFaceAFaceQuestion;
