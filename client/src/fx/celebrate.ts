import canvasConfetti from "canvas-confetti";

// Sans worker : l'instance par défaut en crée un depuis un blob:, que la CSP de la prod (script-src 'self') bloque sans erreur, et plus rien ne s'affichait.
const confetti = canvasConfetti.create(undefined, { resize: true, useWorker: false });

/**
 * Confettis et vibrations. Tout passe par ici pour respecter une seule fois
 * `prefers-reduced-motion` (canvas-confetti le gère via
 * disableForReducedMotion) et l'absence de navigator.vibrate (iOS, desktop).
 */

const BRAND = ["#22c55e", "#86efac", "#5850e0", "#facc15", "#ffffff"];
const GOLD = ["#eab308", "#facc15", "#fde68a", "#ffffff", "#22c55e"];

const base = { disableForReducedMotion: true, zIndex: 3000 } as const;

export function reducedMotion() {
    return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Petite gerbe depuis un point de l'écran (coordonnées 0-1). */
export function burst(origin: { x: number; y: number } = { x: 0.5, y: 0.6 }, scale = 1) {
    void confetti({
        ...base,
        particleCount: Math.round(60 * scale),
        spread: 70,
        startVelocity: 38,
        origin,
        colors: BRAND,
        scalar: 0.9,
    });
}

/** Gerbe partant d'un élément DOM (case cliquée, carte de réponse…). */
export function burstFrom(el: Element | null, scale = 0.6) {
    if (!el) return burst(undefined, scale);
    const r = el.getBoundingClientRect();
    burst({ x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight }, scale);
}

/** Deux canons latéraux pendant ~1,5 s : podium. */
export function cannons(durationMs = 1500, colors = BRAND) {
    const end = Date.now() + durationMs;
    const frame = () => {
        void confetti({ ...base, particleCount: 4, angle: 60, spread: 55, origin: { x: 0, y: 0.75 }, colors });
        void confetti({ ...base, particleCount: 4, angle: 120, spread: 55, origin: { x: 1, y: 0.75 }, colors });
        if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
}

/** Feu d'artifice doré : victoire. */
export function fireworks(durationMs = 2600) {
    const end = Date.now() + durationMs;
    const interval = window.setInterval(() => {
        if (Date.now() > end) return window.clearInterval(interval);
        void confetti({
            ...base,
            particleCount: 45,
            startVelocity: 30,
            spread: 360,
            ticks: 70,
            gravity: 0.9,
            colors: GOLD,
            origin: { x: 0.15 + Math.random() * 0.7, y: 0.1 + Math.random() * 0.35 },
        });
    }, 280);
    cannons(durationMs * 0.6, GOLD);
}

export function vibrate(pattern: number | number[]) {
    try {
        navigator.vibrate?.(pattern);
    } catch {
        /* non supporté */
    }
}

/** Secousse de l'écran (mauvaise réponse). */
export function shake(target: Element | null = document.getElementById("root")) {
    if (!target || reducedMotion()) return;
    target.classList.remove("fx-shake");
    // Relancer l'animation même si la classe était encore là.
    void (target as HTMLElement).offsetWidth;
    target.classList.add("fx-shake");
    window.setTimeout(() => target.classList.remove("fx-shake"), 450);
}
