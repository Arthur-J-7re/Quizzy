import { useContext, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { AuthContext } from "../../context/authentContext";
import { ROUTES } from "../../routes";

/**
 * Garde d'une page admin tapée à la main : sans les droits, retour à l'accueil
 * (ou à la modération pour un admin simple sur une page super admin) au lieu
 * d'une page qui n'affiche que des erreurs 403. Attend la relecture du rôle :
 * celui du localStorage peut dater d'avant une nomination. Les routes serveur
 * (requireRole) restent seules juges des droits.
 */
export function AdminGuard({ superadmin = false, children }: { superadmin?: boolean; children: ReactNode }) {
    const auth = useContext(AuthContext);
    const role = auth?.user?.role;
    if (!auth?.user) return <Navigate to="/" replace />;
    if (!auth.roleChecked) return <div className="loading"><div className="spinner" /></div>;
    if (role === "superadmin") return <>{children}</>;
    if (role === "admin") return superadmin ? <Navigate to={ROUTES.adminModeration} replace /> : <>{children}</>;
    return <Navigate to="/" replace />;
}
