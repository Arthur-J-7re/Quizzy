export interface StepCut {
    ordered: { name: string; score: number }[];
    qualified: string[];
    eliminated: string[];
    tie: { tied: string[]; slots: number } | null;
}

/**
 * Coupe de fin d'étape et ex æquo à la coupe. Pure : le moteur décide quoi en faire
 * (pause du présentateur, ou tri stable quand il n'y en a pas).
 */
export function computeStepCut(
    ranking: { name: string; score: number; rank?: number }[],
    adjustments: Record<string, number>,
    outputCount: unknown,
    keepOrder: boolean,
): StepCut {
    const entries = ranking.map((e) => ({ ...e, adj: e.score + (adjustments[e.name] ?? 0) }));
    // Tri stable : sans présentateur, le groupe à la coupe est tranché dans cet ordre.
    if (!keepOrder) entries.sort((a, b) => b.adj - a.adj);

    // Sous-groupes d'ex æquo : même score ajusté, puis même rang du moteur si les scores bruts sont égaux.
    const keys: string[] = [];
    for (let i = 0; i < entries.length; ) {
        let j = i;
        while (j < entries.length && entries[j].adj === entries[i].adj) j++;
        const group = entries.slice(i, j);
        const sameRaw = group.every((e) => e.score === group[0].score);
        if (sameRaw && !keepOrder) group.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
        group.forEach((e, k) => {
            entries[i + k] = e;
            keys[i + k] = `${i}:${sameRaw ? (e.rank ?? 0) : ""}`;
        });
        i = j;
    }

    const ordered = entries.map((e) => ({ name: e.name, score: e.adj }));
    const names = ordered.map((e) => e.name);
    const n = outputCount;
    if (typeof n !== "number" || !Number.isFinite(n) || n >= names.length || names.length === 0) {
        return { ordered, qualified: names, eliminated: [], tie: null };
    }
    const cut = Math.max(0, Math.floor(n));
    let tie: StepCut["tie"] = null;
    if (!keepOrder && cut > 0 && keys[cut - 1] === keys[cut]) {
        const first = keys.indexOf(keys[cut]);
        tie = { tied: names.filter((_, i) => keys[i] === keys[cut]), slots: cut - first };
    }
    return { ordered, qualified: names.slice(0, cut), eliminated: names.slice(cut), tie };
}
