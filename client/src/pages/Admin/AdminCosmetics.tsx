import { useEffect, useRef, useState } from "react";
import SearchRounded from "@mui/icons-material/SearchRounded";
import { RESERVED_PIECES, defaultAvatar, type AvatarConfig, type ReservedKey } from "shared-types";
import makeRequest from "../../tools/requestScheme";
import { Avatar } from "../../component/Avatar/Avatar";
import { errorMessage, toast } from "../../fx/toast";
import { AdminShell } from "./AdminShell";
import "../CommonCss.css";

interface SearchResult {
    user_id: number;
    username: string;
    avatar: AvatarConfig | null;
}

const KEYS = Object.keys(RESERVED_PIECES) as ReservedKey[];

/** Attribution des pièces réservées (couronne, badge fondateur, pinceau, chaussures de course) : la route serveur (super admin) fait foi. */
export function AdminCosmetics() {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<SearchResult[] | null>(null);
    const [target, setTarget] = useState<SearchResult | null>(null);
    const [grants, setGrants] = useState<ReservedKey[] | null>(null);
    const [busy, setBusy] = useState(false);
    // Cible courante : une réponse tardive d'un joueur précédent ne doit pas s'afficher sous le suivant.
    const targetId = useRef<number | null>(null);

    // Recherche au fil de la frappe, 300 ms après la dernière touche (comme l'onglet Admins).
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

    const pick = async (user: SearchResult) => {
        targetId.current = user.user_id;
        setTarget(user);
        setGrants(null);
        try {
            const r: { grants: ReservedKey[] } = await makeRequest(`/admin/cosmetics/${user.user_id}`);
            if (targetId.current === user.user_id) setGrants(r.grants);
        } catch (e) {
            if (targetId.current !== user.user_id) return;
            toast.error(errorMessage(e, "Impossible de charger les pièces du joueur."));
            targetId.current = null;
            setTarget(null);
        }
    };

    const toggle = async (key: ReservedKey) => {
        if (!target || !grants) return;
        const next = grants.includes(key) ? grants.filter((g) => g !== key) : [...grants, key];
        setBusy(true);
        try {
            const r: { grants: ReservedKey[] } = await makeRequest(`/admin/cosmetics/${target.user_id}`, "PUT", { grants: next });
            if (targetId.current !== target.user_id) { setBusy(false); return; }
            setGrants(r.grants);
            toast.success(`${RESERVED_PIECES[key].label} : ${r.grants.includes(key) ? "donné" : "retiré"} à ${target.username}.`);
        } catch (e) {
            toast.error(errorMessage(e, "L'enregistrement a échoué."));
        }
        setBusy(false);
    };

    const base = target?.avatar ?? (target ? defaultAvatar(target.username) : null);

    return (
        <AdminShell title="Pièces" subtitle="Donne ou retire les pièces réservées d'un joueur : la couronne, le badge fondateur, le pinceau et les chaussures de course.">
            <section className="adminCard">
                <div className="adminCardHead"><h2>Choisir un joueur</h2></div>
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
                        {results.map((u) => (
                            <li key={u.user_id} className="adminPerson">
                                <Avatar config={u.avatar} name={u.username} size={40} />
                                <span className="adminPersonText"><strong>{u.username}</strong></span>
                                <button type="button" className="adminBtn primary" onClick={() => void pick(u)}>Choisir</button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {target && base && (
                <section className="adminCard">
                    <div className="adminCardHead"><h2>Pièces de {target.username}</h2></div>
                    {!grants && <div className="adminSkeleton row" aria-hidden />}
                    {grants && (
                        <ul className="adminPeople">
                            {KEYS.map((key) => {
                                const piece = RESERVED_PIECES[key];
                                const has = grants.includes(key);
                                return (
                                    <li key={key} className="adminPerson">
                                        <Avatar config={{ ...base, [piece.trait]: piece.index }} name={target.username} size={56} />
                                        <span className="adminPersonText"><strong>{piece.label}</strong></span>
                                        <button
                                            type="button"
                                            className={`adminBtn${has ? "" : " primary"}`}
                                            disabled={busy}
                                            aria-pressed={has}
                                            aria-label={`${has ? "Retirer" : "Donner"} : ${piece.label}`}
                                            onClick={() => void toggle(key)}
                                        >
                                            {has ? "Retirer" : "Donner"}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            )}
        </AdminShell>
    );
}

export default AdminCosmetics;
