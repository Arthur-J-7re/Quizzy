import { useMemo, useState } from "react";
import type { Socket } from "socket.io-client";
import { Button } from "@mui/material";
import { GRID_COLORS, GRID_EVENTS, NEUTRAL_COLOR, type GridCell, type GridState } from "shared-types";
import GridBoard from "./GridBoard";
import { ModeTabs } from "../QuizzModeNav/QuizzModeNav";
import "../PickBan/PickBanImagePreview.css";
import { BodyPortal } from "../../fx/BodyPortal";

export interface GridPreviewTheme {
    theme_id: number;
    title: string;
}

type Screen = "memorize" | "playing";

const player = (i: number) => `Joueur ${i + 1}`;

/** Canal factice : le plateau reçoit l'état fabriqué, rien ne part au serveur. */
function staticSocket(state: GridState): Socket {
    const fake = {
        on(event: string, handler: (payload: unknown) => void) {
            if (event === GRID_EVENTS.state) handler(state);
            return fake;
        },
        off() { return fake; },
        emit() { return fake; },
    };
    return fake as unknown as Socket;
}

/** Cases tirées comme côté serveur (GridGame.buildCells) : cellsPerTheme par thème, le reste neutre, puis mélange. */
function shuffledLayout(themes: GridPreviewTheme[], total: number, cellsPerTheme: number): (number | null)[] {
    const cells: (number | null)[] = [];
    themes.forEach((_, i) => {
        for (let c = 0; c < cellsPerTheme && cells.length < total; c++) cells.push(i);
    });
    while (cells.length < total) cells.push(null);
    for (let i = cells.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    return cells;
}

function buildState(screen: Screen, themes: GridPreviewTheme[], layout: (number | null)[], width: number, height: number): GridState {
    const color = (i: number | null) => (i === null ? NEUTRAL_COLOR : GRID_COLORS[i % GRID_COLORS.length]);
    const cells: GridCell[] = layout.map((t, index) => ({
        index,
        taken: false,
        takenBy: null,
        success: null,
        // Couleurs visibles seulement en mémorisation, comme en partie.
        ...(screen === "memorize" ? { themeId: t === null ? null : themes[t].theme_id, color: color(t), themeTitle: t === null ? null : themes[t].title } : {}),
    }));
    return {
        phase: screen,
        width,
        height,
        cells,
        players: themes.map((t, i) => ({ name: player(i), color: color(i), themeTitle: t.title, score: 0, connected: true })),
        currentPlayer: screen === "playing" ? player(0) : null,
    };
}

/**
 * « Voir en jeu » de l'éditeur Grid : le vrai plateau, figé, avec une grille
 * mélangée comme en partie. « Remélanger » tire une autre disposition.
 */
export default function GridInGamePreview({ themes, width, height, cellsPerTheme, onClose }: {
    themes: GridPreviewTheme[];
    width: number;
    height: number;
    cellsPerTheme: number;
    onClose: () => void;
}) {
    const [screen, setScreen] = useState<Screen>("memorize");
    const [seed, setSeed] = useState(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed : nouveau tirage à la demande
    const layout = useMemo(() => shuffledLayout(themes, width * height, cellsPerTheme), [themes, width, height, cellsPerTheme, seed]);
    const socket = useMemo(() => staticSocket(buildState(screen, themes, layout, width, height)), [screen, themes, layout, width, height]);

    return (
        <BodyPortal>
        <div className="pbImagePreviewOverlay" onClick={onClose}>
            <div className="pbImagePreviewPanel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Aperçu en jeu">
                <header className="pbImagePreviewHeader">
                    <h2>Aperçu en jeu</h2>
                    <button type="button" className="pbImagePreviewClose" onClick={onClose} aria-label="Fermer">✕</button>
                </header>
                <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
                    <ModeTabs
                        label="Écran"
                        items={[{ key: "memorize", label: "Mémorisation" }, { key: "playing", label: "En jeu" }]}
                        selected={screen}
                        onSelect={setScreen}
                    />
                    <Button className="Button outline" onClick={() => setSeed((s) => s + 1)}>Remélanger</Button>
                </div>
                {themes.length === 0 ? (
                    <p className="pbImagePreviewEmpty">Sélectionnez des thèmes pour voir le plateau.</p>
                ) : (
                    // Aperçu figé : on bloque les clics pour ne rien déclencher.
                    <div className="pbInGamePreview" style={{ pointerEvents: "none" }}>
                        <GridBoard key={`${screen}-${seed}`} socket={socket} username={player(0)} numbersDelayMs={0} />
                    </div>
                )}
            </div>
        </div>
        </BodyPortal>
    );
}
