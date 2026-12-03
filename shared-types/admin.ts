import type { AvatarConfig } from "./avatar";
import type { UserRole } from "./user";

export type ActivityType = "user" | "question" | "quizz" | "theme" | "emission";

export interface PrivacySplit {
  total: number;
  public: number;
  private: number;
}

/** GET /admin/stats : tableau de bord super admin. */
export interface AdminDashboard {
  users: { total: number; byRole: Record<string, number> };
  questions: { total: number; byStatus: Record<string, number> };
  quizz: PrivacySplit;
  themes: PrivacySplit;
  emissions: PrivacySplit;
  backlogSize: number;
  /** Créations des 7 derniers jours, par type. */
  newThisWeek: Record<ActivityType, number>;
  /** Comptes connectés à la bulle d'amis (au moins un onglet ouvert). */
  online: number;
  recentActivity: { type: ActivityType; label: string; createdAt: string }[];
}

/** GET /admin/users?role=… */
export interface AdminUser {
  user_id: number;
  username: string;
  email?: string;
  role: UserRole;
  avatar?: AvatarConfig | null;
  createdAt?: string;
}
