// Limiteur à fenêtre fixe, en mémoire : suffisant pour une instance unique.
// shortcut: compteurs perdus au redémarrage et non partagés entre instances, passer à Redis si on scale.
export function createLimiter({ max, windowMs }: { max: number; windowMs: number }) {
    const hits = new Map<string, { count: number; resetAt: number }>();

    const entry = (key: string, now: number) => {
        let e = hits.get(key);
        if (!e || e.resetAt <= now) {
            if (hits.size > 10_000) {
                for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
            }
            e = { count: 0, resetAt: now + windowMs };
            hits.set(key, e);
        }
        return e;
    };

    return {
        /** Vrai tant que la clé n'a pas épuisé son quota dans la fenêtre courante. */
        allowed: (key: string, now = Date.now()) => entry(key, now).count < max,
        hit: (key: string, now = Date.now()) => { entry(key, now).count++; },
    };
}
