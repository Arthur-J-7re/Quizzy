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
