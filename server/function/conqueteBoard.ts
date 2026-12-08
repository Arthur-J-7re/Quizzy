import type { ConqueteCellDef } from "../../shared-types/conquete";
import { shuffle, type CinqEtagesCandidate } from "./cinqEtagesBoard";

type DrawResult = { ok: true; cells: ConqueteCellDef[] } | { ok: false; error: string };

/**
 * Grille générée : `size²` questions distinctes tirées dans les tags candidats.
 * Une question portée par plusieurs tags n'est posée qu'une fois ; son indice
 * est le titre de l'un de ses tags, tiré au hasard.
 */
export async function drawConqueteBoard(
    opts: { size: number },
    deps: { candidates(): Promise<CinqEtagesCandidate[]>; random?: () => number },
): Promise<DrawResult> {
    const random = deps.random ?? Math.random;
    const titles = new Map<number, string[]>();
    for (const tag of await deps.candidates()) {
        for (const q of tag.questions) {
            const list = titles.get(q.question_id) ?? [];
            list.push(tag.title);
            titles.set(q.question_id, list);
        }
    }
    const count = opts.size * opts.size;
    if (titles.size < count) return { ok: false, error: "Pas assez de questions pour cette grille." };
    const cells = shuffle([...titles.keys()], random).slice(0, count).map((question) => {
        const list = titles.get(question)!;
        return { question, hint: list[Math.floor(random() * list.length)] };
    });
    return { ok: true, cells };
}
