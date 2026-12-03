import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Rend ses enfants directement dans `document.body`, hors de `#root`.
 *
 * Indispensable pour tout calque en `position: fixed` (arène des joueurs,
 * flash d'écran, toasts, bouton son flottant) : `shake()` anime un
 * `transform` sur `#root`, et un ancêtre transformé devient la référence des
 * éléments fixed — la barre des avatars sautait alors en bas de la page à
 * chaque mauvaise réponse. Le contexte React traverse le portail.
 */
export function BodyPortal({ children }: { children: ReactNode }) {
    if (typeof document === "undefined") return null;
    return createPortal(children, document.body);
}
