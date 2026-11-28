import type { ReactNode } from "react";
import { Button } from "@mui/material";
import "./AutoFill.css";

/**
 * Zone « Thèmes sélectionnés » des éditeurs par thèmes (Grid, Pick & Ban,
 * Timer, 4 à la suite) : liste ordonnée sous la liste des thèmes disponibles,
 * avec monter / descendre / retirer et un rendu propre à l'éditeur par thème
 * (image du Pick & Ban, thème mystère du 4 à la suite).
 */
export default function SelectedThemesArea<T extends { theme_id: number; title: string; questions: number[] }>({
    themes,
    onChange,
    renderExtra,
}: {
    themes: T[];
    onChange: (next: T[]) => void;
    renderExtra?: (theme: T, index: number) => ReactNode;
}) {
    const move = (from: number, to: number) => {
        if (to < 0 || to >= themes.length) return;
        const next = [...themes];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        onChange(next);
    };

    if (themes.length === 0) return <p className="filler">Aucun thème sélectionné pour l'instant.</p>;

    return (
        <ol className="selectedThemesArea">
            {themes.map((theme, i) => (
                <li key={theme.theme_id} className="selectedThemeRow">
                    <span className="selectedThemeTitle">
                        {i + 1}. {theme.title} <em>({theme.questions.length} q.)</em>
                    </span>
                    <Button size="small" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Monter">↑</Button>
                    <Button size="small" disabled={i === themes.length - 1} onClick={() => move(i, i + 1)} aria-label="Descendre">↓</Button>
                    <Button size="small" onClick={() => onChange(themes.filter((t) => t.theme_id !== theme.theme_id))}>Retirer</Button>
                    {renderExtra && <div style={{ width: "100%" }}>{renderExtra(theme, i)}</div>}
                </li>
            ))}
        </ol>
    );
}
