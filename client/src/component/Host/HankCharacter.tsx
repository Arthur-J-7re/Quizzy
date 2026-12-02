import { memo } from "react";
import "./Hank.css";

/**
 * Hank, l'animateur automatique : un Texan caricatural dessiné dans le même
 * style que les avatars des joueurs (aplats, trait #1f2937, reflet « jouet »).
 * Chapeau de cow-boy comiquement démesuré (4 fois sa tête), gros bouc de
 * barbe — moustache soudée à une barbe qui encadre la bouche et pend très
 * bas —, sourcils froncés, jamais de sourire, nez anguleux, brin de paille
 * et dent en or.
 *
 * Repère : viewBox 240 × 300 (le chapeau occupe toute la largeur).
 * Purement visuel : `talking` anime la bouche, `mood` change le regard
 * (`happy` : yeux plissés et chapeau soulevé, `shocked` : le chapeau saute).
 * Le bouc se balance en permanence (CSS, désactivé en mouvement réduit).
 */
export type HankMood = "neutral" | "happy" | "shocked";

const INK = "#1f2937";
const SKIN = "#fdba74";
const SKIN_SHADE = "#f59e62";
const HAT = "#a16207";
const HAT_DARK = "#713f12";
const BEARD = "#7c2d12";
const BEARD_DARK = "#431407";

export const HankCharacter = memo(function HankCharacter({
    size = 200,
    talking = false,
    mood = "neutral",
    className,
}: {
    /** Largeur rendue en px (hauteur = 1,25 × largeur). */
    size?: number;
    talking?: boolean;
    mood?: HankMood;
    className?: string;
}) {
    return (
        <svg
            className={`hank hank-${mood}${talking ? " talking" : ""}${className ? " " + className : ""}`}
            viewBox="0 0 240 300"
            width={size}
            height={size * 1.25}
            role="img"
            aria-label="Hank, l'animateur"
        >
            {/* Ombre au sol */}
            <ellipse cx="120" cy="294" rx="70" ry="6" fill="#000" opacity="0.12" />

            {/* Tête-corps : la créature, comme les avatars */}
            <circle cx="120" cy="170" r="62" fill={SKIN} />
            <ellipse cx="70" cy="176" rx="5" ry="11" fill="#fff" opacity="0.3" transform="rotate(20 70 176)" />

            {/* Gros bouc de barbe : moustache soudée à la barbe qui encadre la bouche et pend jusqu'au sol */}
            <g className="hankBeard">
                <path
                    d="M80 178 C90 164 108 166 120 173 C132 166 150 164 160 178 C170 194 168 214 160 228
                       C152 246 146 266 132 282 C126 290 120 296 112 298 C114 288 108 282 102 272
                       C92 256 84 240 80 226 C72 210 70 192 80 178 Z"
                    fill={BEARD}
                />
                {/* Mèches */}
                <g stroke={BEARD_DARK} strokeWidth="3" fill="none" strokeLinecap="round">
                    <path d="M96 214 C100 236 106 254 112 270" />
                    <path d="M120 218 C122 240 122 260 118 284" />
                    <path d="M144 214 C140 236 134 254 128 270" />
                    <path d="M86 196 C88 206 90 214 94 222" />
                    <path d="M154 196 C152 206 150 214 146 222" />
                </g>
                {/* Pointe recourbée, comme un bouc de bouc */}
                <path d="M112 298 C104 296 100 288 106 284" stroke={BEARD_DARK} strokeWidth="3" fill="none" strokeLinecap="round" />
            </g>

            {/* Sourcils de dur à cuire : épais, droits, froncés vers le nez */}
            <g className="hankBrows" fill={BEARD}>
                <path d="M82 135 L115 144 L113 152 L83 144 Z" />
                <path d="M127 144 L160 133 L160 142 L129 152 Z" />
            </g>

            {/* Yeux selon l'humeur */}
            {mood === "shocked" ? (
                <g>
                    <circle cx="100" cy="156" r="9" fill="#fff" />
                    <circle cx="142" cy="154" r="9" fill="#fff" />
                    <circle cx="100" cy="156" r="4" fill={INK} />
                    <circle cx="142" cy="154" r="4" fill={INK} />
                </g>
            ) : mood === "happy" ? (
                // Content, mais à sa façon : il plisse les yeux, l'air satisfait.
                <g stroke={INK} strokeWidth="4.5" strokeLinecap="round" fill="none">
                    <path d="M92 157 Q100 154 108 157" />
                    <path d="M134 155 Q142 152 150 155" />
                </g>
            ) : (
                <g fill={INK}>
                    <circle cx="100" cy="156" r="5" />
                    <circle cx="142" cy="154" r="5" />
                    <circle cx="101.6" cy="154.4" r="1.5" fill="#fff" />
                    <circle cx="143.6" cy="152.4" r="1.5" fill="#fff" />
                </g>
            )}

            {/* Nez long et anguleux, qui pique vers le bas */}
            <path d="M117 150 L136 180 Q131 186 118 184 Q112 183 113 178 Z" fill={SKIN_SHADE} />
            <path d="M119 156 L130 174" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.4" />

            {/* Bouche dans la barbe, jamais de sourire : un dur. Fermée, un trait
                serré qui tombe d'un côté ; ouverte, une gueule carrée aux dents serrées. */}
            <g className="hankMouthClosed">
                <path d="M103 201 Q118 198 139 204" stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
                <rect x="124" y="202" width="6" height="6" rx="1.5" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
            </g>
            <g className="hankMouthOpen">
                <path d="M104 197 Q120 194 138 199 L136 214 Q120 217 106 213 Z" fill={INK} />
                <path d="M107 198.5 Q120 196 135 200.5 L135 204 Q120 200.5 107 202 Z" fill="#fff" />
                <rect x="123" y="199" width="6" height="5" rx="1" fill="#facc15" />
            </g>
            {/* Brin de paille au coin de la bouche */}
            <path d="M139 203 L176 190" stroke="#fde68a" strokeWidth="4" strokeLinecap="round" />
            <path d="M170 192 L180 184 M171 193 L182 191" stroke="#eab308" strokeWidth="2" strokeLinecap="round" />

            {/* Chapeau de cow-boy comiquement démesuré, sans étoile */}
            <g className="hankHat">
                {/* Dessous du bord, relevé aux extrémités */}
                <path
                    d="M0 98 C14 124 60 134 120 134 C180 134 226 124 240 98 C228 116 186 124 120 124 C54 124 12 116 0 98 Z"
                    fill={HAT_DARK}
                />
                <path
                    d="M2 96 C18 118 62 126 120 126 C178 126 222 118 238 96 C226 110 182 116 120 116 C58 116 14 110 2 96 Z"
                    fill={HAT}
                />
                {/* Calotte très haute, pincée au sommet */}
                <path d="M66 120 C60 80 64 32 84 6 C96 14 108 18 120 12 C132 18 144 14 156 6 C176 32 180 80 174 120 Z" fill={HAT} />
                <path d="M84 6 C96 14 108 18 120 12 C132 18 144 14 156 6 C148 26 136 32 120 30 C104 32 92 26 84 6 Z" fill={HAT_DARK} opacity="0.5" />
                <ellipse cx="86" cy="60" rx="6" ry="24" fill="#fff" opacity="0.16" />
                {/* Bandeau uni */}
                <path d="M65 100 C90 107 150 107 175 100 L175 117 C150 124 90 124 65 117 Z" fill={HAT_DARK} />
                <path d="M65 103 C90 110 150 110 175 103" stroke="#fff" strokeWidth="1.5" opacity="0.15" fill="none" />
            </g>
        </svg>
    );
});
