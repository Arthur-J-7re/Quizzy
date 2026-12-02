import { IconButton, Tooltip } from "@mui/material";
import VolumeUpRounded from "@mui/icons-material/VolumeUpRounded";
import VolumeOffRounded from "@mui/icons-material/VolumeOffRounded";
import { toggleMuted } from "./sound";
import { useMuted } from "./hooks";

/** Bouton couper/rétablir le son (raccourci global : M). */
export function SoundToggle({ className }: { className?: string }) {
    const muted = useMuted();
    return (
        <Tooltip title={muted ? "Activer le son (M)" : "Couper le son (M)"}>
            <IconButton
                className={`fxSoundToggle${muted ? " muted" : ""}${className ? " " + className : ""}`}
                onClick={() => toggleMuted()}
                aria-label={muted ? "Activer le son" : "Couper le son"}
                aria-pressed={muted}
                size="small"
            >
                {muted ? <VolumeOffRounded fontSize="small" /> : <VolumeUpRounded fontSize="small" />}
            </IconButton>
        </Tooltip>
    );
}
