import { Button } from "@mui/material";
import type { PhareOuestFinished } from "shared-types";
import { useHotkey } from "../../fx/hooks";
import { useGamePlayers } from "../GameUI/gamePlayers";
import { PhareOuestCircle } from "./PhareOuestCircle";
import { endReason, endTitle } from "./phareOuestText";
import "./PhareOuest.css";

/** Fin de Phare Ouest : remplace le podium, qui couronnerait quelqu'un même quand tout le monde a perdu. */
export function PhareOuestEnd({ data, me, onContinue }: { data: PhareOuestFinished; me: string; onContinue: () => void }) {
    const { displayName } = useGamePlayers();
    useHotkey("Enter", onContinue);
    const reason = endReason(data.end, displayName);
    return (
        <div className={`gStage poEnd ${data.end.kind}`}>
            <h2>{endTitle(data.end, displayName)}</h2>
            {reason && <p className="poEndReason">{reason}</p>}
            <PhareOuestCircle players={data.players} me={me} large />
            <Button variant="contained" className="primary-button" onClick={onContinue}>
                Revenir au salon <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Entrée</kbd></span>
            </Button>
        </div>
    );
}
