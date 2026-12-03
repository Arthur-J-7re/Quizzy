/**
 * Dessins vectoriels rangés en fichiers `.svg` (avatars, animateurs, illustrations
 * des modes), importés en texte brut (`?raw`) et injectés dans le `<svg>` du
 * composant. Chaque fichier reste un SVG autonome, ouvrable et modifiable dans
 * un navigateur ou un éditeur ; le composant ne garde que l'assemblage
 * (ordre des calques, classes animées en CSS, couleurs par variable CSS).
 *
 * Fichiers du dépôt uniquement, inclus au build : jamais de SVG venant d'un
 * utilisateur, d'où l'usage sans risque de `dangerouslySetInnerHTML`.
 */

export interface SvgAsset {
    viewBox: string;
    /** Contenu du fichier sans la balise `<svg>` englobante. */
    inner: string;
}

export function parseSvg(raw: string): SvgAsset {
    const open = raw.match(/<svg\b[^>]*?(\/?)>/);
    if (!open || open.index === undefined) return { viewBox: "0 0 100 100", inner: "" };
    const viewBox = open[0].match(/viewBox="([^"]+)"/)?.[1] ?? "0 0 100 100";
    // `<svg …/>` : fichier vide (ex. accessoire « Aucun »).
    if (open[1]) return { viewBox, inner: "" };
    const start = open.index + open[0].length;
    const end = raw.lastIndexOf("</svg>");
    return { viewBox, inner: end > start ? raw.slice(start, end).trim() : "" };
}

/** Prop `dangerouslySetInnerHTML` d'un fichier `.svg` importé en `?raw`. */
export const svgHtml = (raw: string) => ({ __html: parseSvg(raw).inner });

/**
 * Variantes d'un dossier (résultat d'un `import.meta.glob` en `?raw`), triées
 * par le numéro en tête du nom de fichier : `0-rond.svg`, `1-carre.svg`… Le
 * numéro est l'index stocké dans la donnée (cf. AvatarConfig).
 */
export function numberedSvgs(files: Record<string, string>): { __html: string }[] {
    const num = (path: string) => Number(path.split("/").pop()?.match(/^\d+/)?.[0] ?? NaN);
    return Object.keys(files)
        .filter((path) => Number.isFinite(num(path)))
        .sort((a, b) => num(a) - num(b))
        .map((path) => svgHtml(files[path]));
}
