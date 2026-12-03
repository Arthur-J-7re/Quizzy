import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import PeopleAltRounded from "@mui/icons-material/PeopleAltRounded";
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded";
import QuizOutlined from "@mui/icons-material/QuizOutlined";
import LocalOfferOutlined from "@mui/icons-material/LocalOfferOutlined";
import LiveTvOutlined from "@mui/icons-material/LiveTvOutlined";
import GavelRounded from "@mui/icons-material/GavelRounded";
import TaskAltRounded from "@mui/icons-material/TaskAltRounded";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded";
import type { ActivityType, AdminDashboard, PrivacySplit } from "shared-types";
import makeRequest from "../../tools/requestScheme";
import { ago } from "../../tools/relativeTime";
import { AdminShell } from "./AdminShell";
import "../CommonCss.css";

import { ROUTES } from "../../routes";
const TYPE: Record<ActivityType, { label: string; one: string; icon: ReactNode }> = {
    user: { label: "Comptes", one: "Nouveau compte", icon: <PeopleAltRounded fontSize="small" /> },
    question: { label: "Questions", one: "Nouvelle question", icon: <HelpOutlineRounded fontSize="small" /> },
    quizz: { label: "Quizz", one: "Nouveau quizz", icon: <QuizOutlined fontSize="small" /> },
    theme: { label: "Thèmes", one: "Nouveau thème", icon: <LocalOfferOutlined fontSize="small" /> },
    emission: { label: "Émissions", one: "Nouvelle émission", icon: <LiveTvOutlined fontSize="small" /> },
};
const TYPES = Object.keys(TYPE) as ActivityType[];

const ROLE_LABEL: Record<string, string> = { user: "joueur", admin: "admin", superadmin: "super admin" };
/** Activité affichée avant « Afficher plus ». */
const ACTIVITY_STEP = 8;

const QUESTION_STATUS = [
    { key: "approved", label: "Publiques" },
    { key: "pending", label: "En validation" },
    { key: "rejected", label: "Refusées" },
    { key: "private", label: "Privées" },
];

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** Barre segmentée + légende (statuts des questions, public / privé). */
function SplitBar({ parts }: { parts: { key: string; label: string; value: number }[] }) {
    const shown = parts.filter((p) => p.value > 0);
    if (shown.length === 0) return null;
    return (
        <div className="adminSplit">
            <div className="adminSplitBar" aria-hidden>
                {shown.map((p) => <i key={p.key} className={p.key} style={{ flexGrow: p.value }} />)}
            </div>
            <div className="adminSplitLegend">
                {shown.map((p) => (
                    <span key={p.key}><i className={p.key} />{p.value} {(p.value > 1 ? p.label : p.label.replace(/s$/, "")).toLowerCase()}</span>
                ))}
            </div>
        </div>
    );
}

function Kpi({ type, total, week, children }: { type: ActivityType; total: number; week: number; children?: ReactNode }) {
    return (
        <article className={`adminKpi ${type}`}>
            <div className="adminKpiHead">
                <span className="adminKpiIcon">{TYPE[type].icon}</span>
                <span className="adminKpiLabel">{TYPE[type].label}</span>
                {week > 0 && <span className="adminKpiWeek" title="Créations des 7 derniers jours">+{week} cette semaine</span>}
            </div>
            <span className="adminKpiTotal">{total}</span>
            {children}
        </article>
    );
}

const privacy = (s: PrivacySplit, fem = false) => [
    { key: "public", label: fem ? "Publiques" : "Publics", value: s.public },
    { key: "private", label: fem ? "Privées" : "Privés", value: s.private },
];

/** Vue d'ensemble super admin (cf. ROADMAP.md, Phase 6) : la route serveur (requireRole) fait foi pour l'accès. */
export function Dashboard() {
    const navigate = useNavigate();
    const [stats, setStats] = useState<AdminDashboard | null>(null);
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(false);
    const [filter, setFilter] = useState<ActivityType | "all">("all");
    const [shown, setShown] = useState(ACTIVITY_STEP);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setStats(await makeRequest("/admin/stats"));
            setFailed(false);
        } catch (e) {
            console.error("Erreur lors du chargement des statistiques", e);
            setFailed(true);
        }
        setLoading(false);
    }, []);

    useEffect(() => { void load(); }, [load]);

    const activity = stats?.recentActivity.filter((a) => filter === "all" || a.type === filter) ?? [];

    return (
        <AdminShell
            title="Vue d'ensemble"
            subtitle="L'état de Quizzy en un coup d'œil : comptes, contenus et modération."
            actions={(
                <button type="button" className="adminGhostBtn" onClick={() => void load()} disabled={loading}>
                    <RefreshRounded fontSize="small" className={loading ? "adminSpin" : ""} /> Actualiser
                </button>
            )}
        >
            {failed && <p className="adminNotice bad"><ErrorOutlineRounded fontSize="small" /> Impossible de charger les statistiques.</p>}

            {!stats && !failed && (
                <div className="adminKpis" aria-hidden>
                    {[0, 1, 2, 3, 4].map((i) => <div key={i} className="adminSkeleton" />)}
                </div>
            )}

            {stats && (
                <>
                    {stats.backlogSize > 0 ? (
                        <button type="button" className="adminTodo warn" onClick={() => navigate(ROUTES.adminModeration)}>
                            <span className="adminTodoIcon"><GavelRounded /></span>
                            <span className="adminTodoText">
                                <strong>{plural(stats.backlogSize, "question")} en attente de validation</strong>
                                <span>Les joueurs attendent que leurs questions deviennent publiques.</span>
                            </span>
                            <span className="adminTodoCta">Modérer <ArrowForwardRounded fontSize="small" /></span>
                        </button>
                    ) : (
                        <div className="adminTodo ok">
                            <span className="adminTodoIcon"><TaskAltRounded /></span>
                            <span className="adminTodoText">
                                <strong>Rien à modérer</strong>
                                <span>Le backlog est vide : toutes les demandes de publication ont été traitées.</span>
                            </span>
                        </div>
                    )}

                    <section className="adminKpis" aria-label="Chiffres clés">
                        <Kpi type="user" total={stats.users.total} week={stats.newThisWeek.user}>
                            <span className="adminOnline" title="Comptes avec au moins un onglet ouvert"><i /> {stats.online} en ligne</span>
                            <div className="adminChips">
                                {["user", "admin", "superadmin"].map((r) => (stats.users.byRole[r] ?? 0) > 0 && (
                                    <span key={r} className="adminChip">{plural(stats.users.byRole[r], ROLE_LABEL[r])}</span>
                                ))}
                            </div>
                        </Kpi>
                        <Kpi type="question" total={stats.questions.total} week={stats.newThisWeek.question}>
                            <SplitBar parts={QUESTION_STATUS.map((s) => ({ ...s, value: stats.questions.byStatus[s.key] ?? 0 }))} />
                        </Kpi>
                        <Kpi type="quizz" total={stats.quizz.total} week={stats.newThisWeek.quizz}>
                            <SplitBar parts={privacy(stats.quizz)} />
                        </Kpi>
                        <Kpi type="theme" total={stats.themes.total} week={stats.newThisWeek.theme}>
                            <SplitBar parts={privacy(stats.themes)} />
                        </Kpi>
                        <Kpi type="emission" total={stats.emissions.total} week={stats.newThisWeek.emission}>
                            <SplitBar parts={privacy(stats.emissions, true)} />
                        </Kpi>
                    </section>

                    <section className="adminCard">
                        <div className="adminCardHead">
                            <h2>Activité récente</h2>
                            <div className="adminFilters" role="group" aria-label="Filtrer l'activité">
                                <button type="button" className={`adminFilter${filter === "all" ? " active" : ""}`} onClick={() => { setFilter("all"); setShown(ACTIVITY_STEP); }}>Tout</button>
                                {TYPES.map((t) => (
                                    <button key={t} type="button" className={`adminFilter${filter === t ? " active" : ""}`} onClick={() => { setFilter(t); setShown(ACTIVITY_STEP); }}>
                                        {TYPE[t].label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        {activity.length === 0 ? (
                            <p className="adminEmpty">Aucune activité récente{filter !== "all" ? " de ce type" : ""}.</p>
                        ) : (
                            <ul className="adminActivity">
                                {activity.slice(0, shown).map((a, i) => (
                                    <li key={i} className={a.type}>
                                        <span className="adminKpiIcon small">{TYPE[a.type].icon}</span>
                                        <span className="adminActivityText">
                                            <span className="adminActivityLabel">{a.label}</span>
                                            <span className="adminActivityMeta">{TYPE[a.type].one}</span>
                                        </span>
                                        <time className="adminActivityTime" dateTime={a.createdAt} title={new Date(a.createdAt).toLocaleString()}>{ago(a.createdAt)}</time>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {activity.length > shown && (
                            <button type="button" className="adminMore" onClick={() => setShown((n) => n + ACTIVITY_STEP * 2)}>
                                Afficher plus ({activity.length - shown})
                            </button>
                        )}
                    </section>
                </>
            )}
        </AdminShell>
    );
}

export default Dashboard;
