import type { AvatarConfig } from "shared-types";
import { AvatarSvg } from "../Avatar/Avatar";
import "./PlayCrowd.css";

type Kind = "solo" | "duo" | "multi";

/** Indices d'AVATAR_COLORS (Avatar.tsx). */
const MENTHE = 0, BONBON = 2, CITRON = 4, LAGON = 5, CERISE = 6;
const c = (color: number, shape: number, eyes: number, mouth: number, accessory = 0): AvatarConfig => ({ color, shape, eyes, mouth, accessory, pattern: 0 });

/** Créatures des avatars posées en groupe : x, y et taille en % de la pastille ; le dernier est devant. */
const CROWDS: Record<Kind, { cfg: AvatarConfig; x: number; y: number; size: number }[]> = {
    solo: [{ cfg: c(MENTHE, 0, 1, 0), x: 10, y: 6, size: 80 }],
    duo: [
        { cfg: c(LAGON, 1, 2, 1), x: 2, y: 10, size: 54 },
        { cfg: c(CERISE, 1, 3, 5), x: 44, y: 10, size: 54 },
    ],
    multi: [
        { cfg: c(LAGON, 0, 0, 0), x: 6, y: 0, size: 36 },
        { cfg: c(MENTHE, 3, 1, 1), x: 32, y: -2, size: 36 },
        { cfg: c(CERISE, 1, 5, 3), x: 58, y: 0, size: 36 },
        // Le nœud (accessoire 6) sur la jaune, décision d'Arthur.
        { cfg: c(CITRON, 2, 2, 2, 6), x: 18, y: 38, size: 38 },
        { cfg: c(BONBON, 0, 3, 5), x: 44, y: 38, size: 38 },
    ],
};

/** Illustration des cartes Solo / Duo / Multi de la page Jouer. */
export function PlayCrowd({ kind }: { kind: Kind }) {
    return (
        <span className={`playCrowd playCrowd-${kind}`} aria-hidden>
            {CROWDS[kind].map(({ cfg, x, y, size }, i) => {
                return (
                    <span key={i} className="playCrowdMember" style={{ left: `${x}%`, top: `${y}%`, width: `${size}%`, height: `${size}%`, zIndex: i }}>
                        <AvatarSvg config={cfg} />
                    </span>
                );
            })}
        </span>
    );
}
