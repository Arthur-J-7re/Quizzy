import { useContext, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import ShieldRounded from "@mui/icons-material/ShieldRounded";
import InsightsRounded from "@mui/icons-material/InsightsRounded";
import GavelRounded from "@mui/icons-material/GavelRounded";
import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
import AdminPanelSettingsRounded from "@mui/icons-material/AdminPanelSettingsRounded";
import CheckroomRounded from "@mui/icons-material/CheckroomRounded";
import RecordVoiceOverRounded from "@mui/icons-material/RecordVoiceOverRounded";
import { AuthContext } from "../../context/authentContext";
import "./Admin.css";

import { ROUTES } from "../../routes";
/**
 * Habillage commun de l'espace admin (préfixe ad) : en-tête foncé et onglets
 * Vue d'ensemble / Modération / Défis / Admins / Animateurs. Un admin simple ne voit que la
 * modération et les défis ; les routes serveur (requireRole) font foi.
 */
export function AdminShell({ title, subtitle, actions, children }: {
    title: string;
    subtitle?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
}) {
    const auth = useContext(AuthContext);
    const role = auth?.user?.role;
    const superadmin = role === "superadmin";
    const tabs = [
        ...(superadmin ? [{ to: ROUTES.adminDashboard, label: "Vue d'ensemble", icon: <InsightsRounded fontSize="small" /> }] : []),
        { to: ROUTES.adminModeration, label: "Modération", icon: <GavelRounded fontSize="small" /> },
        { to: ROUTES.adminChallenges, label: "Défis", icon: <EmojiEventsRounded fontSize="small" /> },
        ...(superadmin ? [{ to: ROUTES.adminTeam, label: "Admins", icon: <AdminPanelSettingsRounded fontSize="small" /> }] : []),
        ...(superadmin ? [{ to: ROUTES.adminHosts, label: "Animateurs", icon: <RecordVoiceOverRounded fontSize="small" /> }] : []),
        ...(superadmin ? [{ to: ROUTES.adminCosmetics, label: "Pièces", icon: <CheckroomRounded fontSize="small" /> }] : []),
    ];

    return (
        <div className="adminPage">
            <header className="adminHero">
                <div className="adminHeroTop">
                    <div className="adminHeroText">
                        <span className="adminKicker"><ShieldRounded fontSize="inherit" /> Espace admin</span>
                        <h1>{title}</h1>
                        {subtitle && <p>{subtitle}</p>}
                    </div>
                    {actions && <div className="adminHeroActions">{actions}</div>}
                </div>
                {tabs.length > 1 && (
                    <nav className="adminTabs" aria-label="Espace admin">
                        {tabs.map((t) => (
                            <NavLink key={t.to} to={t.to} end className={({ isActive }) => `adminTab${isActive ? " active" : ""}`}>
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
