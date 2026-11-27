/** « Le 4 à la suite » → « au 4 à la suite », « Les 9 points » → « aux 9 points » ; sinon « à l'étape « X » ». */
const atStep = (name: string) => {
    if (/^le /i.test(name)) return `au ${name.slice(3)}`;
    if (/^les /i.test(name)) return `aux ${name.slice(4)}`;
    if (/^(la |l')/i.test(name)) return `à ${name}`;
    return `à l'étape « ${name} »`;
};

type Entry = { rank: number; score: number; eliminatedAt?: string };

/**
 * Libellé d'une ligne du classement final d'émission (cf. EmissionStepRunner.buildFinalRanking).
 * Émission à élimination : vainqueur / éliminé à telle étape, sans points ; sinon, points cumulés.
 */
export const finalRankingLabel = (r: Entry, ranking: Entry[]) => {
    if (r.eliminatedAt !== undefined) return r.eliminatedAt ? `éliminé ${atStep(r.eliminatedAt)}` : "éliminé";
    if (r.rank === 1 && ranking.some((e) => e.eliminatedAt !== undefined)) return "vainqueur";
    return `${r.score} pts au total`;
};
