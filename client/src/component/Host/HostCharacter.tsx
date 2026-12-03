import { memo, type CSSProperties } from "react";
import type { HostId } from "shared-types";
import { HOSTS, HOST_PARTS, type HostMood } from "./hosts";
import "./Host.css";

export type { HostMood };

/**
 * Un animateur, assemblé à partir de ses fichiers `.svg` (cf. hosts.ts) :
 * même style que les avatars (aplats, trait #1f2937, reflet « jouet »),
 * proportions absurdes. `talking` anime la bouche ; `mood` : `happy` (yeux
 * plissés, chapeau/monocle/lunettes soulevés), `shocked` (ils sautent).
 * Taille donnée par la hauteur : chaque animateur a son propre viewBox.
 */
export const HostCharacter = memo(function HostCharacter({
    host,
    height = 360,
    talking = false,
    mood = "neutral",
    className,
}: {
    host: HostId;
    /** Hauteur rendue en px ; la largeur suit le viewBox. */
    height?: number;
    talking?: boolean;
    mood?: HostMood;
    className?: string;
}) {
    const def = HOSTS[host];
    const parts = HOST_PARTS[host];
    const [, , vbW, vbH] = def.viewBox.split(/\s+/).map(Number);
    return (
        <svg
            className={`host host-${host} host-${mood}${talking ? " talking" : ""}${className ? " " + className : ""}`}
            viewBox={def.viewBox}
            width={Math.round((height * vbW) / vbH)}
            height={height}
            role="img"
            aria-label={`${def.name}, ${def.title}`}
        >
            {def.layers
                .filter((layer) => !layer.mood || layer.mood === mood)
                .map((layer) => (
                    <g
                        key={layer.part}
                        className={layer.anim ? `host-${layer.anim}` : undefined}
                        style={layer.origin ? ({ transformOrigin: layer.origin } as CSSProperties) : undefined}
                        dangerouslySetInnerHTML={parts[layer.part]}
                    />
                ))}
        </svg>
    );
});
