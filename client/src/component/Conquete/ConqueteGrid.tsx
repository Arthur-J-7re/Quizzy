import type { CSSProperties } from "react";
import type { ConqueteCell } from "shared-types";
import { useGamePlayers } from "../GameUI/gamePlayers";
import { isFree, ownerSwatch } from "./conqueteCells";

/** Décalage de l'éclaboussure entre la case choisie et ses voisines. */
const SPLASH_STEP_MS = 80;

/**
 * Grille carrée de Conquête. Les cases libres sont des boutons pendant le tour
 * du joueur ; `splash` anime une bonne réponse (case choisie d'abord, puis ses
 * voisines), `shake` une mauvaise.
 */
export function ConqueteGrid({
    size,
    cells,
    colors,
    current,
    selectable,
    focus,
    selected,
    onCell,
    onFocusCell,
    splash,
    shake,
}: {
    size: number;
    cells: ConqueteCell[];
    colors: Record<string, number>;
    current: number | null;
    selectable: boolean;
    focus?: number | null;
    selected?: number | null;
    onCell?: (cell: number) => void;
    /** Focus clavier (Tab) : la case focalisée devient celle que choisit Entrée. */
    onFocusCell?: (cell: number) => void;
    splash?: { cell: number; painted: number[] } | null;
    shake?: number | null;
}) {
    const { displayName } = useGamePlayers();
    return (
        <div className="cqGrid" style={{ "--cq-size": size } as CSSProperties} role="group" aria-label={`Grille de ${size} × ${size}`}>
            {cells.map((cell, i) => {
                const free = isFree(cell);
                const splashing = splash?.painted.includes(i);
                const classes = [
                    "cqCell",
                    free ? "free" : cell.gray ? "gray" : "owned",
                    i === current ? "current" : "",
                    selectable && free && i === focus ? "focus" : "",
                    i === selected ? "selected" : "",
                    splashing ? "splash" : "",
                    i === shake ? "shake" : "",
                ].filter(Boolean).join(" ");
                const style: CSSProperties = {
                    ...(cell.owner ? ownerSwatch(colors, cell.owner) : null),
                    ...(splashing ? { animationDelay: `${i === splash?.cell ? 0 : SPLASH_STEP_MS}ms` } : null),
                };
                return (
                    <button
                        key={i}
                        type="button"
                        data-sfx="off"
                        className={classes}
                        style={style}
                        disabled={!selectable || !free}
                        onClick={() => onCell?.(i)}
                        onFocus={() => onFocusCell?.(i)}
                        title={cell.hint ?? undefined}
                        aria-label={cell.hint ?? (cell.owner ? `Case de ${displayName(cell.owner)}` : cell.gray ? "Case grise" : "Case")}
                    >
                        {free && cell.hint && <span className="cqHint">{cell.hint}</span>}
                    </button>
                );
            })}
        </div>
    );
}
