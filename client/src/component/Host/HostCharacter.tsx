import { memo, useId, type CSSProperties } from "react";
import type { HostId } from "shared-types";
import { HOSTS, HOST_PARTS, type HostDef, type HostMood } from "./hosts";
import "./Host.css";

export type { HostMood };

// Ce qu'affiche un animateur en image au-dessus de lui, faute de visage à animer.
const IMAGE_MARK: Record<HostMood, string | null> = { neutral: null, happy: "!", shocked: "?!" };

/**
 * Un animateur, assemblé à partir de ses fichiers `.svg` (cf. hosts.ts) :
 * même style que les avatars (aplats, trait #1f2937, reflet « jouet »),
 * proportions absurdes. `talking` anime la bouche ; `mood` : `happy` (yeux
 * plissés, chapeau/monocle/lunettes soulevés), `shocked` (ils sautent).
 * Un animateur en image (`def.image`) s'étire de haut en bas quand il parle,
 * et l'humeur s'affiche en « ! » / « ?! » au-dessus de lui.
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
            {def.image ? (
                <HostImage def={def} mood={mood} />
            ) : (
                def.layers
                    .filter((layer) => !layer.mood || layer.mood === mood)
                    .map((layer) => (
                        <g
                            key={layer.part}
                            className={layer.anim ? `host-${layer.anim}` : undefined}
                            style={layer.origin ? ({ transformOrigin: layer.origin } as CSSProperties) : undefined}
                            dangerouslySetInnerHTML={parts[layer.part]}
                        />
                    ))
            )}
        </svg>
    );
});

function HostImage({ def, mood }: { def: HostDef; mood: HostMood }) {
    const { src, width, height } = def.image!;
    // Coins arrondis par un clipPath : son id doit être unique, l'animateur
    // peut être affiché plusieurs fois sur la même page (paramètres, admin).
    const clipId = `hostclip${useId().replace(/:/g, "")}`;
    const mark = IMAGE_MARK[mood];
    const radius = width * 0.05;
    return (
        <>
            {/* Étiré par le bas : les pieds restent posés. */}
            <g className="host-squash" style={{ transformOrigin: `${width / 2}px ${height}px` }}>
                <clipPath id={clipId}>
                    <rect width={width} height={height} rx={radius} />
                </clipPath>
                <image href={src} width={width} height={height} clipPath={`url(#${clipId})`} preserveAspectRatio="xMidYMid slice" />
                <rect width={width} height={height} rx={radius} fill="none" stroke="#1f2937" strokeWidth={width * 0.012} />
            </g>
            {mark && (
                // `key` : l'apparition rejoue l'animation à chaque changement d'humeur.
                <text
                    key={mark}
                    className="host-mark"
                    x={width / 2}
                    y={-24}
                    textAnchor="middle"
                    fontSize={width * 0.26}
                    fill={def.color}
                    style={{ transformOrigin: `${width / 2}px -24px` }}
                >
                    {mark}
                </text>
            )}
        </>
    );
}
