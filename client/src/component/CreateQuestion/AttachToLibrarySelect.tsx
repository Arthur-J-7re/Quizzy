import { useEffect, useState } from "react";
import { FormControl, InputLabel, MenuItem, Select, type SelectChangeEvent } from "@mui/material";
import { tryRequest } from "../../tools/requestScheme";
import "./CreateQuestionCss.css";

interface NamedEntity {
    title: string;
}

/**
 * Uniquement les thèmes/quizz lists du créateur (rattacher exige d'en être
 * propriétaire, cf. `themeManager.attachQuestion`/`quizzManager.attachQuestionToLists`
 * côté serveur, qui filtrent par `creator`) — même portée que le picker "mes
 * questions" de QuestionPicker.
 */
export default function AttachToLibrarySelect({
    themeIds,
    setThemeIds,
    quizzListIds,
    setQuizzListIds,
    folderId,
    setFolderId,
}: {
    themeIds: number[];
    setThemeIds: (ids: number[]) => void;
    quizzListIds: number[];
    setQuizzListIds: (ids: number[]) => void;
    folderId: number | "";
    setFolderId: (id: number | "") => void;
}) {
    const [myThemes, setMyThemes] = useState<(NamedEntity & { theme_id: number })[]>([]);
    const [myLists, setMyLists] = useState<(NamedEntity & { quizz_id: number })[]>([]);
    const [myFolders, setMyFolders] = useState<{ folder_id: number; name: string }[]>([]);

    useEffect(() => {
        tryRequest<(NamedEntity & { theme_id: number })[]>("/theme/", "GET", {}, [])
            .then((themes) => setMyThemes(themes ?? []));
        tryRequest<(NamedEntity & { quizz_id: number; mode: string })[]>("/quizz/", "GET", {}, [])
            .then((quizzes) => setMyLists((quizzes ?? []).filter((q) => q.mode === "LIST")));
        tryRequest<{ folder_id: number; name: string }[]>("/folder", "GET", {}, [])
            .then((folders) => setMyFolders(folders ?? []));
    }, []);

    const titleOf = <T extends NamedEntity>(options: T[], id: number, idOf: (opt: T) => number) =>
        options.find((opt) => idOf(opt) === id)?.title ?? `#${id}`;

    const handleThemesChange = (e: SelectChangeEvent<number[]>) => {
        const value = e.target.value;
        setThemeIds(typeof value === "string" ? [] : value);
    };

    const handleListsChange = (e: SelectChangeEvent<number[]>) => {
        const value = e.target.value;
        setQuizzListIds(typeof value === "string" ? [] : value);
    };

    return (
        <div className="attachSelectRow">
            <FormControl size="small" className="attachSelect">
                <InputLabel id="attach-themes-label" shrink>Ajouter à des thèmes</InputLabel>
                <Select<number[]>
                    labelId="attach-themes-label"
                    displayEmpty
                    multiple
                    value={themeIds}
                    onChange={handleThemesChange}
                    renderValue={(selected) =>
                        selected.length === 0 ? "Aucun" : selected.map((id) => titleOf(myThemes, id, (t) => t.theme_id)).join(", ")
                    }
                >
                    {myThemes.length === 0 && <MenuItem disabled value="">Aucun thème disponible</MenuItem>}
                    {myThemes.map((t) => (
                        <MenuItem key={t.theme_id} value={t.theme_id}>{t.title}</MenuItem>
                    ))}
                </Select>
            </FormControl>
            <FormControl size="small" className="attachSelect">
                <InputLabel id="attach-lists-label" shrink>Ajouter à des quizz Liste</InputLabel>
                <Select<number[]>
                    labelId="attach-lists-label"
                    displayEmpty
                    multiple
                    value={quizzListIds}
                    onChange={handleListsChange}
                    renderValue={(selected) =>
                        selected.length === 0 ? "Aucune" : selected.map((id) => titleOf(myLists, id, (q) => q.quizz_id)).join(", ")
                    }
                >
                    {myLists.length === 0 && <MenuItem disabled value="">Aucune quizz list disponible</MenuItem>}
                    {myLists.map((q) => (
                        <MenuItem key={q.quizz_id} value={q.quizz_id}>{q.title}</MenuItem>
                    ))}
                </Select>
            </FormControl>
            <FormControl size="small" className="attachSelect">
                <InputLabel id="attach-folder-label" shrink>Ranger dans un dossier</InputLabel>
                <Select<number | "">
                    labelId="attach-folder-label"
                    displayEmpty
                    value={folderId}
                    onChange={(e) => setFolderId(e.target.value === "" ? "" : Number(e.target.value))}
                >
                    <MenuItem value="">Sans dossier</MenuItem>
                    {myFolders.map((f) => (
                        <MenuItem key={f.folder_id} value={f.folder_id}>{f.name}</MenuItem>
                    ))}
                </Select>
            </FormControl>
        </div>
    );
}
