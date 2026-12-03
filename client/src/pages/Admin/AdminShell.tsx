import { useContext, type ReactNode } from "react";
import { Navigate, NavLink } from "react-router-dom";
import ShieldRounded from "@mui/icons-material/ShieldRounded";
import InsightsRounded from "@mui/icons-material/InsightsRounded";
import GavelRounded from "@mui/icons-material/GavelRounded";
import AdminPanelSettingsRounded from "@mui/icons-material/AdminPanelSettingsRounded";
import RecordVoiceOverRounded from "@mui/icons-material/RecordVoiceOverRounded";
import { AuthContext } from "../../context/authentContext";
import "./Admin.css";

import { ROUTES } from "../../routes";
/**
 * Habillage commun de l'espace admin (préfixe ad) : en-tête foncé et onglets
 * Vue d'ensemble / Modération / Admins / Animateurs. Un admin simple ne voit que la
 * modération (pas d'onglets) ; les routes serveur (requireRole) font foi.
 */
export function AdminShell({ title, subtitle, actions, children, minRole = "superadmin" }: {
    title: string;
    /** Rôle minimal pour voir la page ; la modération est ouverte aux admins. */
    minRole?: "admin" | "superadmin";
    subtitle?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
}) {
    const auth = useContext(AuthContext);
    const role = auth?.user?.role;
    const superadmin = role === "superadmin";
    // Confort d'affichage seulement : les routes serveur (requireRole) restent la vraie barrière.
    if (!superadmin && !(minRole === "admin" && role === "admin")) return <Navigate to="/" replace />;
    const tabs = [
        ...(superadmin ? [{ to: ROUTES.adminDashboard, label: "Vue d'ensemble", icon: <InsightsRounded fontSize="small" /> }] : []),
        { to: ROUTES.adminModeration, label: "Modération", icon: <GavelRounded fontSize="small" /> },
        ...(superadmin ? [{ to: ROUTES.adminTeam, label: "Admins", icon: <AdminPanelSettingsRounded fontSize="small" /> }] : []),
        ...(superadmin ? [{ to: ROUTES.adminHosts, label: "Animateurs", icon: <RecordVoiceOverRounded fontSize="small" /> }] : []),
    ];

    return (
        <div className="adPage">
            <header className="adHero">
                <div className="adHeroTop">
                    <div className="adHeroText">
                        <span className="adKicker"><ShieldRounded fontSize="inherit" /> Espace admin</span>
                        <h1>{title}</h1>
                        {subtitle && <p>{subtitle}</p>}
                    </div>
                    {actions && <div className="adHeroActions">{actions}</div>}
                </div>
                {tabs.length > 1 && (
                    <nav className="adTabs" aria-label="Espace admin">
                        {tabs.map((t) => (
                            <NavLink key={t.to} to={t.to} className={({ isActive }) => `adTab${isActive ? " active" : ""}`}>
                                {t.icon} {t.label}
                            </NavLink>
                        ))}
                    </nav>
                )}
            </header>
            {children}
        </div>
    );
}
