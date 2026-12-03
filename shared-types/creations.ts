/** Résumé de la page « Mes créations » (`GET /user/creations`). */
export type CreationKind = "question" | "quizz" | "theme" | "emission";

export interface RecentCreation {
  kind: CreationKind;
  id: number;
  title: string;
  /** ISO 8601. */
  createdAt: string;
  /** Format de la question ou type du quizz (QCM, LIST, GRID…). */
  mode?: string;
  /** Questions seulement : private, pending, approved, rejected. */
  status?: string;
}

export interface CreationsSummary {
  counts: Record<CreationKind, number>;
  questionStatus: { approved: number; pending: number; rejected: number; private: number };
  latest: RecentCreation[];
}
