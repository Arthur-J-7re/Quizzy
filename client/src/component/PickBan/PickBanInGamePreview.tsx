import { useMemo, useState } from "react";
import type { Socket } from "socket.io-client";
import { PICKBAN_EVENTS, type PBThemeCell, type PickBanState } from "shared-types";
import PickBanBoard from "./PickBanBoard";
import { ModeTabs } from "../QuizzModeNav/QuizzModeNav";
import "./PickBanImagePreview.css";
import { BodyPortal } from "../../fx/BodyPortal";

export interface PreviewTheme {
    theme_id: number;
    title: string;
    questions: number[];
    img?: string;
}

type Screen = "draft" | "playing";

const ME = "Joueur 1";
const OPPONENT = "Joueur 2";

/**
 * Canal factice : le plateau s'abonne aux événements comme en partie, et
 * reçoit tout de suite l'état fabriqué. Rien n'est envoyé au serveur.
 */
function staticSocket(state: PickBanState): Socket {
    const fake = {
        on(event: string, handler: (payload: unknown) => void) {
            if (event === PICKBAN_EVENTS.state) handler(state);
            return fake;
        },
        off() { return fake; },
        emit() { return fake; },
    };
    return fake as unknown as Socket;
}

/** État du plateau pour un écran figé, à partir des thèmes du quizz en cours d'édition. */
function buildState(screen: Screen, themes: PreviewTheme[], columns: number): PickBanState {
    const cells: PBThemeCell[] = themes.map((t, i) => {
        const base = { theme_id: t.theme_id, title: t.title, img: t.img, questionCount: t.questions.length, played: false };
        if (screen === "draft") return { ...base, status: "available", owner: null };
        // En jeu : thèmes répartis en alternance entre les deux joueurs.
        return { ...base, status: "owned", owner: i % 2 === 0 ? ME : OPPONENT };
    });
    const owned = (name: string) => cells.filter((c) => c.owner === name).map((c) => c.theme_id);
    return {
        phase: screen === "draft" ? "draft" : "playing",
        columns,
        themes: cells,
        players: [
            { name: ME, score: 0, ownedThemeIds: owned(ME) },
            { name: OPPONENT, score: 0, ownedThemeIds: owned(OPPONENT) },
        ],
        currentPlayer: ME,
        draftAction: screen === "draft" ? "pick" : undefined,
    };
}

/**
 * « Voir en jeu » de l'éditeur Pick & Ban : le vrai plateau de jeu, figé sur
 * un écran (draft ou choix du thème), avec les thèmes, images et colonnes du
 * quizz en cours d'édition. Non interactif.
 */
export default function PickBanInGamePreview({
    themes,
    columns,
    onClose,
}: {
    themes: PreviewTheme[];
    columns: number;
    onClose: () => void;
}) {
    const [screen, setScreen] = useState<Screen>("draft");
    const socket = useMemo(() => staticSocket(buildState(screen, themes, columns)), [screen, themes, columns]);

    return (
        <BodyPortal>
        <div className="pbImagePreviewOverlay" onClick={onClose}>
            <div className="pbImagePreviewPanel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Aperçu en jeu">
                <header className="pbImagePreviewHeader">
                    <h2>Aperçu en jeu</h2>
                    <button type="button" className="pbImagePreviewClose" onClick={onClose} aria-label="Fermer">✕</button>
                </header>
                <ModeTabs
                    label="Écran"
                    items={[{ key: "draft", label: "Draft" }, { key: "playing", label: "En jeu" }]}
                    selected={screen}
                    onSelect={setScreen}
                />
                {themes.length === 0 ? (
                    <p className="pbImagePreviewEmpty">Sélectionnez des thèmes pour voir le plateau.</p>
                ) : (
                    // Aperçu figé : on bloque les clics pour ne rien déclencher.
                    <div className="pbInGamePreview" aria-hidden="false" style={{ pointerEvents: "none" }}>
                        <PickBanBoard key={screen} socket={socket} username={ME} />
                    </div>
                )}
            </div>
        </div>
        </BodyPortal>
    );
}
