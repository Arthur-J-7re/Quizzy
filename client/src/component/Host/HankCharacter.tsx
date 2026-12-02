import { memo } from "react";
import "./Hank.css";

/**
 * Hank, l'animateur automatique : un Texan dessiné dans le style des avatars
 * (aplats, trait #1f2937, reflet « jouet »), aux proportions absurdes —
 * minuscule tête, chapeau de 10 gallons huit fois plus large qu'elle et
 * deux fois plus haut que lui, bouc de barbe plus large que sa tête qui
 * lui descend aux genoux, jambes en allumettes et bottes de cow-boy pointues.
 * Un dur : sourcils froncés, jamais de sourire, dent en or, brin de paille.
 *
 * Repère : viewBox 320 × 400 (hauteur = 1,25 × largeur).
 * `talking` anime la bouche ; `mood` : `happy` (yeux plissés, chapeau
 * soulevé), `shocked` (le chapeau saute). Le bouc se balance (CSS).
 */
export type HankMood = "neutral" | "happy" | "shocked";

const INK = "#1f2937";
const SKIN = "#fdba74";
const SKIN_SHADE = "#f59e62";
const HAT = "#a16207";
const HAT_DARK = "#713f12";
const BEARD = "#7c2d12";
const BEARD_DARK = "#431407";
const DENIM = "#1e3a8a";
const BOOT = "#5b2a0e";

export const HankCharacter = memo(function HankCharacter({
    size = 230,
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
            viewBox="0 0 320 400"
            width={size}
            height={size * 1.25}
            role="img"
            aria-label="Hank, l'animateur"
        >
            {/* Ombre au sol */}
            <ellipse cx="160" cy="394" rx="86" ry="6" fill="#000" opacity="0.12" />

            {/* Jambes en allumettes et bottes pointues (derrière la barbe) */}
            <g className="hankLegs">
                <rect x="129" y="296" width="8" height="70" rx="4" fill={DENIM} />
                <rect x="183" y="296" width="8" height="70" rx="4" fill={DENIM} />
                <path d="M122 362 L144 362 L144 392 L100 392 Q92 391 99 384 L122 381 Z" fill={BOOT} />
                <path d="M176 362 L198 362 L198 381 L221 384 Q228 391 220 392 L176 392 Z" fill={BOOT} />
                <rect x="136" y="386" width="8" height="7" fill={BEARD_DARK} />
                <rect x="176" y="386" width="8" height="7" fill={BEARD_DARK} />
                <path d="M126 370 L140 370 M180 370 L194 370" stroke="#fff" strokeWidth="2" opacity="0.3" />
            </g>

            {/* Minuscule tête-corps, comme les avatars */}
            <circle cx="160" cy="226" r="40" fill={SKIN} />
            <ellipse cx="126" cy="240" rx="3" ry="8" fill="#fff" opacity="0.3" transform="rotate(20 126 240)" />

            {/* Bouc de barbe géant : moustache soudée à une barbe plus large que la tête, jusqu'au sol */}
            <g className="hankBeard">
                <path
                    d="M116 244 C128 232 146 234 160 240 C174 234 192 232 204 244 C226 258 230 288 220 308
                       C210 326 188 336 166 342 C160 344 156 342 154 340 C130 334 108 324 100 308
                       C90 288 94 258 116 244 Z"
                    fill={BEARD}
                />
                <g stroke={BEARD_DARK} strokeWidth="3" fill="none" strokeLinecap="round">
                    <path d="M124 280 C128 300 136 318 148 332" />
                    <path d="M160 282 C161 300 161 318 158 336" />
                    <path d="M196 280 C192 300 184 318 172 332" />
                    <path d="M108 286 C110 298 114 306 120 314" />
                    <path d="M212 286 C210 298 206 306 200 314" />
                </g>
                <path d="M156 340 C146 344 142 336 148 331" stroke={BEARD_DARK} strokeWidth="3" fill="none" strokeLinecap="round" />
            </g>

            {/* Sourcils de dur à cuire : épais, droits, froncés vers le nez */}
            <g className="hankBrows" fill={BEARD}>
                <path d="M126 207 L157 215 L155 223 L127 215 Z" />
                <path d="M165 215 L196 205 L196 213 L167 223 Z" />
            </g>

            {/* Yeux selon l'humeur */}
            {mood === "shocked" ? (
                <g>
                    <circle cx="144" cy="228" r="7.5" fill="#fff" />
                    <circle cx="178" cy="226" r="7.5" fill="#fff" />
                    <circle cx="144" cy="228" r="3.2" fill={INK} />
                    <circle cx="178" cy="226" r="3.2" fill={INK} />
                </g>
            ) : mood === "happy" ? (
                // Content, mais à sa façon : il plisse les yeux.
                <g stroke={INK} strokeWidth="4" strokeLinecap="round" fill="none">
                    <path d="M137 229 Q144 226 151 229" />
                    <path d="M171 227 Q178 224 185 227" />
                </g>
            ) : (
                <g fill={INK}>
                    <circle cx="144" cy="228" r="4" />
                    <circle cx="178" cy="226" r="4" />
                    <circle cx="145.3" cy="226.7" r="1.2" fill="#fff" />
                    <circle cx="179.3" cy="224.7" r="1.2" fill="#fff" />
                </g>
            )}

            {/* Nez long et anguleux */}
            <path d="M157 220 L177 249 Q171 255 158 252 Q152 251 153 247 Z" fill={SKIN_SHADE} />
            <path d="M159 226 L170 243" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.4" />

            {/* Bouche dans la barbe, jamais de sourire : trait serré / gueule carrée aux dents serrées */}
            <g className="hankMouthClosed">
                <path d="M141 258 Q156 255 178 261" stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
                <rect x="161" y="259" width="6" height="6" rx="1.5" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
            </g>
            <g className="hankMouthOpen">
                <path d="M142 254 Q158 251 177 256 L175 271 Q158 274 144 270 Z" fill={INK} />
                <path d="M145 255.5 Q158 253 174 257.5 L174 261 Q158 257.5 145 259 Z" fill="#fff" />
                <rect x="160" y="256" width="6" height="5" rx="1" fill="#facc15" />
            </g>
            {/* Brin de paille */}
            <path d="M178 260 L216 246" stroke="#fde68a" strokeWidth="4" strokeLinecap="round" />
            <path d="M210 248 L220 240 M211 249 L222 247" stroke="#eab308" strokeWidth="2" strokeLinecap="round" />

            {/* Chapeau de 10 gallons, absurde : bord sur toute la largeur, calotte interminable */}
            <g className="hankHat">
                <path
                    d="M0 160 C20 196 80 212 160 212 C240 212 300 196 320 160 C304 186 246 198 160 198 C74 198 16 186 0 160 Z"
                    fill={HAT_DARK}
                />
                <path
                    d="M2 157 C24 190 84 202 160 202 C236 202 296 190 318 157 C300 180 244 190 160 190 C76 190 20 180 2 157 Z"
                    fill={HAT}
                />
                <path d="M112 194 C106 140 108 60 126 6 C138 14 150 18 160 12 C170 18 182 14 194 6 C212 60 214 140 208 194 Z" fill={HAT} />
                <path d="M126 6 C138 14 150 18 160 12 C170 18 182 14 194 6 C186 30 174 36 160 34 C146 36 134 30 126 6 Z" fill={HAT_DARK} opacity="0.5" />
                <ellipse cx="128" cy="96" rx="6" ry="40" fill="#fff" opacity="0.16" />
                <path d="M111 168 C130 175 190 175 209 168 L209 190 C190 197 130 197 111 190 Z" fill={HAT_DARK} />
                <path d="M111 171 C130 178 190 178 209 171" stroke="#fff" strokeWidth="1.5" opacity="0.15" fill="none" />
            </g>
        </svg>
    );
});
