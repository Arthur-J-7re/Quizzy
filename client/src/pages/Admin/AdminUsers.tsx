import { useCallback, useContext, useEffect, useState } from "react";
import SearchRounded from "@mui/icons-material/SearchRounded";
import PersonAddAlt1Rounded from "@mui/icons-material/PersonAddAlt1Rounded";
import RemoveModeratorRounded from "@mui/icons-material/RemoveModeratorRounded";
import GavelRounded from "@mui/icons-material/GavelRounded";
import WorkspacePremiumRounded from "@mui/icons-material/WorkspacePremiumRounded";
import type { AdminUser, AvatarConfig } from "shared-types";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import { ago } from "../../tools/relativeTime";
import { Avatar } from "../../component/Avatar/Avatar";
import { confirmDialog, errorMessage, toast } from "../../fx/toast";
import { AdminShell } from "./AdminShell";
import "../CommonCss.css";

interface SearchResult {
    user_id: number;
    username: string;
    avatar: AvatarConfig | null;
}

/** Gestion des admins (cf. ROADMAP.md, Phase 6) : réservée aux superadmins, la route serveur (requireRole) fait foi. */
export function AdminUsers() {
    const auth = useContext(AuthContext);
    const myId = Number(auth?.user?.id);
    const [team, setTeam] = useState<AdminUser[] | null>(null);
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<SearchResult[] | null>(null);
    const [busy, setBusy] = useState<number | null>(null);

    const loadTeam = useCallback(async () => {
        try {
            const [admins, superadmins]: AdminUser[][] = await Promise.all([
                makeRequest("/admin/users?role=admin"),
                makeRequest("/admin/users?role=superadmin"),
            ]);
            setTeam([...(superadmins ?? []), ...(admins ?? [])]);
        } catch (e) {
            toast.error(errorMessage(e, "Impossible de charger l'équipe."));
            setTeam([]);
        }
    }, []);

    useEffect(() => { void loadTeam(); }, [loadTeam]);

    // Recherche au fil de la frappe, 300 ms après la dernière touche.
    useEffect(() => {
        const q = query.trim();
        if (!q) { setResults(null); return; }
        const timer = window.setTimeout(() => {
            makeRequest(`/user/search?q=${encodeURIComponent(q)}`)
                .then((users: SearchResult[]) => setResults(users ?? []))
                .catch(() => setResults([]));
        }, 300);
        return () => window.clearTimeout(timer);
    }, [query]);

    const roleOf = (id: number) => team?.find((u) => u.user_id === id)?.role;

    const setRole = async (user: { user_id: number; username: string }, role: "admin" | "user") => {
        const promote = role === "admin";
        const ok = await confirmDialog(promote ? {
            title: `Nommer ${user.username} admin ?`,
            message: "Il pourra valider ou refuser les questions du backlog de modération.",
            confirmLabel: "Nommer admin",
        } : {
            title: `Retirer les droits de ${user.username} ?`,
            message: "Il redeviendra un joueur et n'aura plus accès à la modération.",
            confirmLabel: "Retirer les droits",
            danger: true,
        });
        if (!ok) return;
        setBusy(user.user_id);
        try {
            await makeRequest(`/admin/users/${user.user_id}/role`, "PUT", { role });
            toast.success(promote ? `${user.username} est maintenant admin.` : `${user.username} n'est plus admin.`);
            await loadTeam();
        } catch (e) {
            toast.error(errorMessage(e, "Le changement de rôle a échoué."));
        }
        setBusy(null);
    };

    const adminCount = team?.filter((u) => u.role === "admin").length ?? 0;

    return (
        <AdminShell
            title="Admins"
            subtitle="Les admins valident les questions du backlog. Les super admins voient aussi la vue d'ensemble et gèrent l'équipe."
        >
            <section className="adminCard">
                <div className="adminCardHead">
                    <h2>Nommer un admin</h2>
                </div>
                <label className="adminSearch">
                    <SearchRounded fontSize="small" />
                    <input
                        className="adminField"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Rechercher un joueur par son pseudo"
                        aria-label="Rechercher un joueur par son pseudo"
                    />
                </label>
                {results?.length === 0 && <p className="adminEmpty">Aucun joueur pour « {query.trim()} ».</p>}
                {results && results.length > 0 && (
                    <ul className="adminPeople">
                        {results.map((u) => {
                            const role = roleOf(u.user_id);
                            return (
                                <li key={u.user_id} className="adminPerson">
                                    <Avatar config={u.avatar} name={u.username} size={40} />
                                    <span className="adminPersonText"><strong>{u.username}</strong></span>
                                    {role ? (
                                        <span className={`adminRole ${role}`}>{role === "superadmin" ? "Super admin" : "Déjà admin"}</span>
                                    ) : (
                                        <button type="button" className="adminBtn primary" disabled={busy === u.user_id} onClick={() => void setRole(u, "admin")}>
                                            <PersonAddAlt1Rounded fontSize="small" /> Nommer admin
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>

            <section className="adminCard">
                <div className="adminCardHead">
                    <h2>L'équipe</h2>
                    {team && <span className="adminCardSub">{team.length - adminCount} super admin{team.length - adminCount > 1 ? "s" : ""} · {adminCount} admin{adminCount > 1 ? "s" : ""}</span>}
                </div>
                {!team && <div className="adminSkeleton row" aria-hidden />}
                {team?.length === 0 && <p className="adminEmpty">Personne pour l'instant.</p>}
                {team && team.length > 0 && (
                    <ul className="adminTeam">
                        {team.map((u) => (
                            <li key={u.user_id} className="adminMember">
                                <Avatar config={u.avatar ?? null} name={u.username} size={48} />
                                <span className="adminPersonText">
                                    <strong>{u.username}{u.user_id === myId && <span className="adminYou">Toi</span>}</strong>
                                    <span className="adminMemberMeta">
                                        {u.email && <span className="adminMuted">{u.email}</span>}
                                        {u.createdAt && <span className="adminMuted">Inscrit {ago(u.createdAt)}</span>}
                                    </span>
                                </span>
                                <span className={`adminRole ${u.role}`}>
                                    {u.role === "superadmin"
                                        ? <><WorkspacePremiumRounded fontSize="inherit" /> Super admin</>
                                        : <><GavelRounded fontSize="inherit" /> Admin</>}
                                </span>
                                {u.role === "admin" && u.user_id !== myId && (
                                    <button
                                        type="button"
                                        className="adminIconBtn danger"
                                        disabled={busy === u.user_id}
                                        onClick={() => void setRole(u, "user")}
                                        aria-label={`Retirer les droits de ${u.username}`}
                                        title="Retirer les droits"
                                    >
                                        <RemoveModeratorRounded fontSize="small" />
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </AdminShell>
    );
}

export default AdminUsers;
