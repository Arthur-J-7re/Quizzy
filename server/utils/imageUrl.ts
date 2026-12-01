import { HttpError } from "./errorHandler";

const MAX_URL_LENGTH = 2048;
// Image collée (base64) : ~65 Ko d'image (le corps JSON est de toute façon limité à 100 Ko par express.json).
const MAX_DATA_LENGTH = 90_000;
const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;

const isSafeImage = (url: unknown): boolean => {
    if (typeof url !== "string") return false;
    if (url.startsWith("data:")) return url.length <= MAX_DATA_LENGTH && DATA_IMAGE.test(url);
    if (url.length > MAX_URL_LENGTH) return false;
    try {
        const { protocol } = new URL(url);
        return protocol === "https:" || protocol === "http:";
    } catch {
        return false;
    }
};

/**
 * Image de thème : vide, une URL http(s) ou une image collée (png/jpeg/gif/webp)
 * de taille bornée. Sans ça, un créateur pouvait stocker n'importe quel schéma
 * (javascript:, SVG, data: de plusieurs Mo...) ensuite diffusé à tous les joueurs.
 */
export function assertSafeImageUrls(body: any): void {
    const urls = [body?.img, ...(Array.isArray(body?.themes) ? body.themes.map((t: any) => t?.img) : [])];
    for (const url of urls) {
        if (url === undefined || url === null || url === "") continue;
        if (!isSafeImage(url)) {
            throw new HttpError(400, "L'image d'un thème doit être une adresse http(s) ou une image collée (png, jpeg, gif, webp) de moins de 65 Ko.");
        }
    }
}
