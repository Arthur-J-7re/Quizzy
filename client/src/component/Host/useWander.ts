import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "../../fx/celebrate";

export interface Spot {
    x: number;
    y: number;
}

/** Durée d'un déplacement (doit suivre la transition CSS de `.hankHost.walking`). */
export const WALK_MS = 1600;
const WATCH_MS = 1500;
const MARGIN = 8;

/**
 * Tout ce que Hank ne doit jamais masquer : éléments cliquables, plus le
 * bandeau de jeu (chrono) et l'arène des joueurs. Ses propres éléments sont
 * exclus (cf. `.hankHost`).
 */
const OBSTACLES = [
    "button",
    "a[href]",
    "input",
    "select",
    "textarea",
    "label",
    "[role=button]",
    "[role=tab]",
    "[role=option]",
    ".MuiButtonBase-root",
    ".gHud",
    ".gArena",
    ".fxToastItem",
].join(",");

function obstacleRects(): DOMRect[] {
    const out: DOMRect[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    document.querySelectorAll<HTMLElement>(OBSTACLES).forEach((el) => {
        if (el.closest(".hankHost")) return;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) return;
        out.push(r);
    });
    return out;
}

/** Surface recouverte (px²) si Hank se tenait en `spot`, marge de confort incluse. */
function overlapAt(spot: Spot, w: number, h: number, rects: DOMRect[], pad = 10): number {
    let total = 0;
    for (const r of rects) {
        const ix = Math.min(spot.x + w, r.right + pad) - Math.max(spot.x, r.left - pad);
        const iy = Math.min(spot.y + h, r.bottom + pad) - Math.max(spot.y, r.top - pad);
        if (ix > 0 && iy > 0) total += ix * iy;
    }
    return total;
}

/** Points de chute possibles : bords et intérieur de l'écran (bords seulement sur mobile). */
function candidates(w: number, h: number): Spot[] {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxX = Math.max(MARGIN, vw - w - MARGIN);
    const maxY = Math.max(MARGIN, vh - h - MARGIN);
    const xs = vw < 640 ? [MARGIN, maxX] : [MARGIN, maxX * 0.25, maxX * 0.5, maxX * 0.75, maxX];
    const ys = [maxY, maxY * 0.66, maxY * 0.33, MARGIN];
    // Ordre de préférence au placement initial : en bas à gauche d'abord.
    const out: Spot[] = [];
    for (const y of ys) for (const x of xs) out.push({ x: Math.round(x), y: Math.round(y) });
    return out;
}

function pickSpot(w: number, h: number, current: Spot | null, initial: boolean): { spot: Spot; overlap: number } | null {
    const rects = obstacleRects();
    const scored = candidates(w, h).map((spot) => ({ spot, overlap: overlapAt(spot, w, h, rects) }));
    if (!scored.length) return null;
    const free = scored.filter((c) => c.overlap === 0);
    if (free.length) {
        if (initial) return free[0];
        // Ailleurs que là où il est déjà, au hasard : « quand ça lui chante ».
        const elsewhere = free.filter((c) => !current || Math.hypot(c.spot.x - current.x, c.spot.y - current.y) > 60);
        const pool = elsewhere.length ? elsewhere : free;
        return pool[Math.floor(Math.random() * pool.length)];
    }
    // Aucun coin libre : le moins gênant (Hank devient alors transparent et ne capte plus les clics).
    return scored.reduce((best, c) => (c.overlap < best.overlap ? c : best));
}

/**
 * Promène Hank sur l'écran : il change de place toutes les 9 à 22 s, et
 * immédiatement si un bouton (ou le chrono, l'arène…) apparaît sous lui —
 * vérifié toutes les 1,5 s et au redimensionnement. Il ne se pose que là où
 * il ne recouvre rien ; s'il n'y a aucune place libre, `blocking` passe à
 * true (le composant le rend alors transparent et traversable aux clics).
 * En mouvement réduit, il ne flâne pas (mais s'écarte toujours des boutons).
 */
export function useWander(enabled: boolean, w: number, h: number) {
    const [spot, setSpot] = useState<Spot | null>(null);
    const [walking, setWalking] = useState(false);
    const [facingLeft, setFacingLeft] = useState(false);
    const [blocking, setBlocking] = useState(false);
    const spotRef = useRef<Spot | null>(null);

    useEffect(() => {
        if (!enabled) return;
        let wanderTimer: number | undefined;
        let walkTimer: number | undefined;

        const go = (initial: boolean) => {
            const next = pickSpot(w, h, spotRef.current, initial);
            if (!next) return;
            setBlocking(next.overlap > 0);
            const prev = spotRef.current;
            if (prev && prev.x === next.spot.x && prev.y === next.spot.y) return;
            spotRef.current = next.spot;
            if (prev && !initial) {
                if (next.spot.x !== prev.x) setFacingLeft(next.spot.x < prev.x);
                setWalking(true);
                window.clearTimeout(walkTimer);
                walkTimer = window.setTimeout(() => setWalking(false), WALK_MS);
            }
            setSpot(next.spot);
        };

        go(true);
        const schedule = () => {
            wanderTimer = window.setTimeout(() => {
                if (!reducedMotion()) go(false);
                schedule();
            }, 9000 + Math.random() * 13000);
        };
        schedule();

        const watchdog = window.setInterval(() => {
            const current = spotRef.current;
            if (current && overlapAt(current, w, h, obstacleRects()) > 0) go(false);
        }, WATCH_MS);
        const onResize = () => go(false);
        window.addEventListener("resize", onResize);

        return () => {
            window.clearTimeout(wanderTimer);
            window.clearTimeout(walkTimer);
            window.clearInterval(watchdog);
            window.removeEventListener("resize", onResize);
        };
    }, [enabled, w, h]);

    return { spot, walking, facingLeft, blocking };
}
