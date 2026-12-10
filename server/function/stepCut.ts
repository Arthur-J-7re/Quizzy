export interface StepCut {
    ordered: { name: string; score: number }[];
    qualified: string[];
    eliminated: string[];
    /** Nombre de qualifiés effectif (après `floor`), égal à la taille du classement sans coupe. */
    cut: number;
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
        // Le rang ne départage que si toutes les entrées du groupe en ont un ; sinon ordre d'entrée, groupe entier ex æquo.
        const ranked = sameRaw && !keepOrder && group.every((e) => typeof e.rank === "number");
        if (ranked) group.sort((a, b) => a.rank! - b.rank!);
        group.forEach((e, k) => {
            entries[i + k] = e;
            keys[i + k] = `${i}:${ranked ? e.rank : ""}`;
        });
        i = j;
    }

    const ordered = entries.map((e) => ({ name: e.name, score: e.adj }));
    const names = ordered.map((e) => e.name);
    // Un réglage absent ou illisible (null, "", "abc", négatif) ne doit pas éliminer tout le monde : pas de coupe.
    const n = outputCount === null || outputCount === "" ? NaN : Number(outputCount);
    if (!Number.isFinite(n) || n < 0 || n >= names.length || names.length === 0) {
        return { ordered, qualified: names, eliminated: [], cut: names.length, tie: null };
    }
    const cut = Math.floor(n);
    let tie: StepCut["tie"] = null;
    if (!keepOrder && cut > 0 && keys[cut - 1] === keys[cut]) {
        const first = keys.indexOf(keys[cut]);
        tie = { tied: names.filter((_, i) => keys[i] === keys[cut]), slots: cut - first };
    }
    return { ordered, qualified: names.slice(0, cut), eliminated: names.slice(cut), cut, tie };
}
