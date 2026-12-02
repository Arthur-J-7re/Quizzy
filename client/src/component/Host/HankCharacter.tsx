import { memo } from "react";
import "./Hank.css";

/**
 * Hank, l'animateur automatique : un Texan caricatural dessiné dans le même
 * style que les avatars des joueurs (aplats, trait #1f2937, reflet « jouet »,
 * joues roses) — chapeau de cow-boy démesuré, bouc tressé énorme et ridicule,
 * nez rougi par le soleil, brin de paille au coin de la bouche.
 *
 * Purement visuel : `talking` anime la bouche, `mood` change le regard
 * (`happy` soulève aussi le chapeau, `shocked` écarquille les yeux).
 * Le bouc se balance en permanence (CSS, désactivé en mouvement réduit).
 */
export type HankMood = "neutral" | "happy" | "shocked";

const INK = "#1f2937";
const SKIN = "#fdba74";
const HAT = "#a16207";
const HAT_DARK = "#713f12";
const BEARD = "#7c2d12";
const BEARD_DARK = "#431407";

export const HankCharacter = memo(function HankCharacter({
    size = 120,
    talking = false,
    mood = "neutral",
    className,
}: {
    size?: number;
    talking?: boolean;
    mood?: HankMood;
    className?: string;
}) {
    return (
        <svg
            className={`hank hank-${mood}${talking ? " talking" : ""}${className ? " " + className : ""}`}
            viewBox="0 0 160 200"
            width={size}
            height={size * 1.25}
            role="img"
            aria-label="Hank, l'animateur"
        >
            {/* Ombre au sol */}
            <ellipse cx="80" cy="194" rx="44" ry="5" fill="#000" opacity="0.12" />

            {/* Corps-tête : la créature, comme les avatars */}
            <circle cx="80" cy="110" r="46" fill={SKIN} />
            <ellipse cx="60" cy="86" rx="11" ry="6" fill="#fff" opacity="0.3" transform="rotate(-25 60 86)" />
            {/* Coup de soleil sur les joues */}
            <circle cx="52" cy="122" r="8" fill="#ef4444" opacity="0.28" />
            <circle cx="108" cy="122" r="8" fill="#ef4444" opacity="0.28" />

            {/* Bouc énorme, tressé, qui pend sous le menton et se balance */}
            <g className="hankBeard">
                <path
                    d="M66 138 C64 150 72 152 70 162 C68 172 76 174 74 184 C73 190 78 196 80 198 C82 196 87 190 86 184 C84 174 92 172 90 162 C88 152 96 150 94 138 Z"
                    fill={BEARD}
                />
                <path d="M68 150 Q80 157 92 150 M70 166 Q80 172 90 166 M73 180 Q80 185 87 180" stroke={BEARD_DARK} strokeWidth="2.5" fill="none" strokeLinecap="round" />
                {/* Ruban rouge au bout de la tresse */}
                <path d="M74 190 L69 196 L76 195 Z M86 190 L91 196 L84 195 Z" fill="#dc2626" />
                <circle cx="80" cy="191" r="3" fill="#dc2626" />
            </g>

            {/* Sourcils broussailleux (le droit, plus haut, se moque de vous) */}
            <g className="hankBrows" fill={BEARD}>
                <path d="M50 92 Q60 82 72 90 L70 95 Q61 89 52 97 Z" />
                <path d="M88 87 Q100 78 111 88 L108 93 Q100 86 90 92 Z" />
            </g>

            {/* Yeux selon l'humeur */}
            {mood === "shocked" ? (
                <g>
                    <circle cx="62" cy="104" r="8" fill="#fff" />
                    <circle cx="98" cy="104" r="8" fill="#fff" />
                    <circle cx="62" cy="104" r="3.5" fill={INK} />
                    <circle cx="98" cy="104" r="3.5" fill={INK} />
                </g>
            ) : mood === "happy" ? (
                <g stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none">
                    <path d="M56 105 Q62 98 68 105" />
                    <path d="M92 105 Q98 98 104 105" />
                </g>
            ) : (
                <g fill={INK}>
                    <circle cx="62" cy="104" r="4.5" />
                    <circle cx="98" cy="104" r="4.5" />
                    <circle cx="63.5" cy="102.5" r="1.3" fill="#fff" />
                    <circle cx="99.5" cy="102.5" r="1.3" fill="#fff" />
                </g>
            )}

            {/* Gros nez rougi */}
            <ellipse cx="80" cy="116" rx="9" ry="7.5" fill="#f87171" />
            <ellipse cx="77" cy="113.5" rx="3" ry="2" fill="#fff" opacity="0.45" />

            {/* Bouche : fermée (sourire en coin + dent en or) / ouverte quand il parle */}
            <g className="hankMouthClosed">
                <path d="M64 128 Q80 140 96 127" stroke={INK} strokeWidth="3.5" fill="none" strokeLinecap="round" />
                <rect x="82" y="129.5" width="5" height="5" rx="1" fill="#facc15" stroke="#ca8a04" strokeWidth="0.8" />
            </g>
            <g className="hankMouthOpen">
                <path d="M64 127 Q80 146 96 126 Q80 131 64 127 Z" fill={INK} />
                <path d="M71 134 Q80 141 89 133 Q80 136 71 134 Z" fill="#f472b6" />
                <rect x="82" y="128" width="5" height="4.5" rx="1" fill="#facc15" />
            </g>
            {/* Brin de paille au coin de la bouche */}
            <path d="M96 127 L118 118" stroke="#fde68a" strokeWidth="3" strokeLinecap="round" />
            <path d="M114 119.5 L121 114 M115 120 L122 119" stroke="#eab308" strokeWidth="1.6" strokeLinecap="round" />

            {/* Chapeau de cow-boy démesuré (plus large que lui) */}
            <g className="hankHat">
                {/* Bord relevé aux extrémités */}
                <path
                    d="M2 70 C10 82 40 86 80 86 C120 86 150 82 158 70 C152 78 120 76 80 76 C40 76 8 78 2 70 Z"
                    fill={HAT_DARK}
                />
                <path
                    d="M4 68 C14 78 44 80 80 80 C116 80 146 78 156 68 C150 74 118 72 80 72 C42 72 10 74 4 68 Z"
                    fill={HAT}
                />
                {/* Calotte avec le creux du dessus */}
                <path d="M42 74 C40 50 44 24 56 14 C64 20 72 24 80 20 C88 24 96 20 104 14 C116 24 120 50 118 74 Z" fill={HAT} />
                <path d="M56 14 C64 20 72 24 80 20 C88 24 96 20 104 14 C98 26 90 30 80 28 C70 30 62 26 56 14 Z" fill={HAT_DARK} opacity="0.55" />
                <ellipse cx="62" cy="40" rx="5" ry="12" fill="#fff" opacity="0.18" />
                {/* Bandeau et étoile de shérif */}
                <path d="M42 62 C60 66 100 66 118 62 L118 72 C100 76 60 76 42 72 Z" fill={HAT_DARK} />
                <polygon
                    points="80,58 83,64.5 90,65 85,69.5 86.5,76 80,72.5 73.5,76 75,69.5 70,65 77,64.5"
                    fill="#facc15"
                    stroke="#ca8a04"
                    strokeWidth="1"
                    strokeLinejoin="round"
                />
            </g>
        </svg>
    );
});
