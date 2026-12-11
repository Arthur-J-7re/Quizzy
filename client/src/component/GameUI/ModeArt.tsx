import { parseSvg } from "../svgAsset";

/**
 * Illustrations vectorielles des modes de jeu : un fichier `modes/<clé>.svg`
 * par mode (viewBox 64×64), la clé étant celle du mode (`List`, `BR`,
 * `Personalise`…). Pas d'image à charger : le SVG est inclus au build et
 * reste net à toutes les tailles. Nouveau mode = déposer son fichier.
 */

const files = import.meta.glob<string>("./modes/*.svg", { query: "?raw", import: "default", eager: true });

function art(raw: string) {
    const { viewBox, inner } = parseSvg(raw);
    return function ModeArt() {
        return <svg viewBox={viewBox} aria-hidden dangerouslySetInnerHTML={{ __html: inner }} />;
    };
}

export const MODE_ART: Record<string, () => JSX.Element> = Object.fromEntries(
    Object.entries(files).map(([path, raw]) => [path.split("/").pop()!.replace(/\.svg$/, ""), art(raw)]),
);

/** Mode d'étape côté serveur → clé d'illustration (9 points et Face à face sont des étapes LIST marquées). */
export const MODE_ART_KEY: Record<string, string> = {
    LIST: "List",
    POINTS: "Points",
    BR: "BR",
    GRID: "Grid",
    PICKANDBAN: "PickBan",
    TIMER: "Timer",
    DUEL: "Duel",
    JOKER: "Joker",
    PHAREOUEST: "PhareOuest",
    CINQETAGES: "CinqEtages",
    CONQUETE: "Conquete",
};

export function stepArtKey(step: { mode: string; ninePointsStep?: boolean }): string | undefined {
    return step.ninePointsStep ? "NinePoints" : MODE_ART_KEY[step.mode];
}
