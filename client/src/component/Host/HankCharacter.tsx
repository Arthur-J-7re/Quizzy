import { memo } from "react";
import { svgHtml } from "../svgAsset";
import corpsSvg from "./svg/corps.svg?raw";
import barbeSvg from "./svg/barbe.svg?raw";
import sourcilsSvg from "./svg/sourcils.svg?raw";
import yeuxNeutreSvg from "./svg/yeux-neutre.svg?raw";
import yeuxContentSvg from "./svg/yeux-content.svg?raw";
import yeuxChoqueSvg from "./svg/yeux-choque.svg?raw";
import nezSvg from "./svg/nez.svg?raw";
import boucheFermeeSvg from "./svg/bouche-fermee.svg?raw";
import boucheOuverteSvg from "./svg/bouche-ouverte.svg?raw";
import pailleSvg from "./svg/paille.svg?raw";
import chapeauSvg from "./svg/chapeau.svg?raw";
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

// Un fichier par partie (cf. svg/LISEZMOI.md), assemblées en calques ici.
const BODY = svgHtml(corpsSvg);
const BEARD = svgHtml(barbeSvg);
const BROWS = svgHtml(sourcilsSvg);
const EYES: Record<HankMood, { __html: string }> = {
    neutral: svgHtml(yeuxNeutreSvg),
    happy: svgHtml(yeuxContentSvg),
    shocked: svgHtml(yeuxChoqueSvg),
};
const NOSE = svgHtml(nezSvg);
const MOUTH_CLOSED = svgHtml(boucheFermeeSvg);
const MOUTH_OPEN = svgHtml(boucheOuverteSvg);
const STRAW = svgHtml(pailleSvg);
const HAT = svgHtml(chapeauSvg);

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
            {/* Ombre, jambes en allumettes, bottes et minuscule tête (derrière la barbe) */}
            <g dangerouslySetInnerHTML={BODY} />
            {/* Les classes portent les animations de Hank.css : bouc qui se balance, chapeau qui se soulève… */}
            <g className="hankBeard" dangerouslySetInnerHTML={BEARD} />
            <g className="hankBrows" dangerouslySetInnerHTML={BROWS} />
            <g dangerouslySetInnerHTML={EYES[mood]} />
            <g dangerouslySetInnerHTML={NOSE} />
            <g className="hankMouthClosed" dangerouslySetInnerHTML={MOUTH_CLOSED} />
            <g className="hankMouthOpen" dangerouslySetInnerHTML={MOUTH_OPEN} />
            <g dangerouslySetInnerHTML={STRAW} />
            <g className="hankHat" dangerouslySetInnerHTML={HAT} />
        </svg>
    );
});
