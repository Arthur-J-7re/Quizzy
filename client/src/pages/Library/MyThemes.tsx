import { useCallback, useContext, useEffect, useState } from "react";
import { Button, MenuItem, Select } from "@mui/material";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AuthContext } from "../../context/authentContext";
import { CardArea } from "../../component/Card/CardArea/CardArea";
import ThemeCard from "../../component/Card/EntityCard/ThemeCard";
import FolderGrid from "../../component/FolderGrid/FolderGrid";
import makeRequest from "../../tools/requestScheme";
import FolderManager, { type FolderSummary } from "../../component/FolderManager/FolderManager";
import "../CommonCss.css";
import "../Profil/profil.css";
import "../../component/Card/Card.css";
import "./Library.css";

import { ROUTES } from "../../routes";
/** Page "Mes thèmes" : dossiers libres, comme pour les questions. */
export function MyThemes() {
    const auth = useContext(AuthContext);
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    // Reflété dans l'URL (?folder=) pour qu'un retour arrière depuis
    // l'édition d'un thème restaure le filtre qu'on avait quitté (cf.
    // MyQuestions, même piège avec l'ancien /profil fixe).
    const [folderId, setFolderId] = useState<number | "none" | "">(() => {
        const raw = searchParams.get("folder");
        return raw === null || raw === "" ? "" : raw === "none" ? "none" : Number(raw);
    });

    useEffect(() => {
        const next: Record<string, string> = {};
        if (folderId !== "") next.folder = String(folderId);
        setSearchParams(next, { replace: true });
    }, [folderId, setSearchParams]);

    const [folders, setFolders] = useState<FolderSummary[]>([]);
    const [showFolderManager, setShowFolderManager] = useState(false);
    const loadFolders = useCallback(async () => {
        const list = await makeRequest("/folder?kind=theme");
        setFolders(list ?? []);
    }, []);
    useEffect(() => { loadFolders(); }, [loadFolders]);

    const [themes, setThemes] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    const [selectionMode, setSelectionMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
    const [moveTarget, setMoveTarget] = useState<number | "none" | "">("");

    const loadThemes = useCallback(async () => {
        const params = new URLSearchParams();
        if (folderId !== "") params.set("folder_id", String(folderId));
        setLoading(true);
        try {
            const list = await makeRequest(`/theme?${params.toString()}`);
            setThemes(list ?? []);
        } finally {
            setLoading(false);
        }
    }, [folderId]);

    useEffect(() => { loadThemes(); }, [loadThemes]);

    const buttonPressedTheme = (themeCard: ThemeCard) => {
        navigate(ROUTES.themeEdit(themeCard.getId()), { state: { theme: themeCard.getContent() } });
    };

    const toggleSelect = (themeCard: ThemeCard) => {
        const id = themeCard.getId();
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    /** Déplacement d'un ou plusieurs thèmes — partagé entre le drag & drop (un seul id) et le mode sélection (plusieurs). */
    const moveThemesToFolder = useCallback(async (ids: number[], target: number | "none" | "") => {
        if (ids.length === 0) return;
        await makeRequest("/theme/folder", "PUT", {
            theme_ids: ids,
            folder_id: target === "" || target === "none" ? null : target,
        });
        setSelectedIds(new Set());
        loadThemes();
    }, [loadThemes]);

    const themeCards = themes.map((theme: any) =>
        new ThemeCard(
            theme,
            selectionMode ? toggleSelect : buttonPressedTheme,
            Number(auth?.user?.id),
            selectionMode && selectedIds.has(theme.theme_id),
            selectionMode ? undefined : ROUTES.themeEdit(theme.theme_id),
            true
        )
    );

    if (!auth?.user) {
        return (
            <div>
                <div className="PleaseLogin">
                    <h1>Veuillez-vous inscrire pour voir vos thèmes</h1>
                    <Button className="linkLogin" onClick={() => navigate(ROUTES.login)}>Page de connection !</Button>
                </div>
            </div>
        );
    }

    return (
        <div>
            <div className="profilBlock">
                <p className="libraryHint">Glissez une carte sur un dossier pour l'y ranger.</p>
                <div className="libraryFolderRow">
                    <FolderGrid
                        options={[
                            { value: "", label: "Toutes" },
                            { value: "none", label: "Sans dossier" },
                            ...folders.map((f) => ({ value: String(f.folder_id), label: f.name })),
                        ]}
                        active={String(folderId)}
                        onSelect={(v) => setFolderId(v === "" || v === "none" ? v : Number(v))}
                        onDropItem={(target, id) => moveThemesToFolder([id], target === "none" ? "none" : Number(target))}
                    />
                    <button type="button" className="libraryFolderManageToggle" onClick={() => setShowFolderManager((v) => !v)}>
                        {showFolderManager ? "Fermer la gestion des dossiers" : "Gérer les dossiers"}
                    </button>
                </div>

                {showFolderManager && (
                    <FolderManager folders={folders} onChanged={() => { loadFolders(); loadThemes(); }} kind="theme" />
                )}

                <div className="librarySelectionRow">
                    <Button className="Button outline" onClick={() => { setSelectionMode((v) => !v); setSelectedIds(new Set()); }}>
                        {selectionMode ? "Annuler la sélection" : "Déplacer plusieurs thèmes vers un dossier"}
                    </Button>
                    {selectionMode && (
                        <>
                            <span className="librarySelectionCount">{selectedIds.size} sélectionné(s)</span>
                            <Select size="small" value={moveTarget} onChange={(e) => setMoveTarget(e.target.value as typeof moveTarget)} displayEmpty>
                                <MenuItem value="">Choisir un dossier…</MenuItem>
                                <MenuItem value="none">Sans dossier</MenuItem>
                                {folders.map((f) => (
                                    <MenuItem key={f.folder_id} value={f.folder_id}>{f.name}</MenuItem>
                                ))}
                            </Select>
                            <Button
                                className="Button"
                                disabled={selectedIds.size === 0 || moveTarget === ""}
                                onClick={() => { moveThemesToFolder([...selectedIds], moveTarget); setSelectionMode(false); }}
                            >
                                Déplacer
                            </Button>
                        </>
                    )}
                </div>

                <CardArea
                    title={loading && themes.length === 0 ? "Vos thèmes" : `Vos thèmes (${themes.length})`}
                    emptyText={folderId === "" ? "Vous n'avez pas encore de thème." : "Aucun thème dans ce dossier."}
                    emptyAction="Créer un thème"
                    loading={loading}
                    cards={themeCards}
                    link={ROUTES.themeNew}
                    draggable={false}
                    setUsedCard={() => {}}
                />
            </div>
        </div>
    );
}

export default MyThemes;
