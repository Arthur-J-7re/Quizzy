import type { Socket } from "socket.io-client";
import { CONQUETE_EVENTS, type ConqueteResult, CINQ_ETAGES_EVENTS, MASQUE_MOT_EVENTS, PHARE_OUEST_EVENTS, type CinqEtagesResult, type MasqueMotResult, type PhareOuestResult } from "shared-types";
import {
    BR_EVENTS,
    DUEL_EVENTS,
    GRID_EVENTS,
    JOKER_EVENTS,
    LIST_EVENTS,
    NINE_POINTS_EVENTS,
    PICKBAN_EVENTS,
    POINTS_EVENTS,
    TIMER_EVENTS,
    type BrQuestionResult,
    type DuelAnswerResult,
    type GridCellResult,
    type JokerRevealPayload,
    type ListQuestionResult,
    type NinePointsRevealPayload,
    type NinePointsState,
    type PickBanQuestionResult,
    type PointsQuestionResult,
    type TimerAnswerResult,
} from "shared-types";

export type Verdict = "correct" | "wrong" | "late" | "eliminated" | "survived";

/** Résultat d'un joueur (ou d'une équipe, en duo) sur la question qui vient d'être résolue. */
export interface Outcome {
    player: string;
    verdict: Verdict;
    points?: number;
    detail?: string;
    /** Tours rapides (Timer) : retour plus court et plus discret. */
    compact?: boolean;
}

export const isGood = (v: Verdict) => v === "correct" || v === "survived";

type AnswerLike = { player: string; correct: boolean; given: unknown; pointsEarned?: number };

/** Phare Ouest : touché = raté (−1 vie), point gardé = bonne réponse, protégé ou tireur indemne = survie. */
const fromPhareOuest = (r: PhareOuestResult): Outcome[] =>
    r.answers.map(({ player, given, correct }) => {
        const lost = r.events.find((e) => e.type === "lifeLost" && e.player === player);
        if (lost?.type === "lifeLost") return lost.eliminated ? { player, verdict: "eliminated" } : { player, verdict: "wrong", detail: "-1 vie" };
        if (!correct) return { player, verdict: given === null || given === undefined || given === "" ? "late" : "wrong" };
        const kept = r.events.some((e) => e.type === "point" && e.player === player && e.kept);
        return kept ? { player, verdict: "correct", points: 1 } : { player, verdict: "survived" };
    });

const fromAnswers = (answers: AnswerLike[]): Outcome[] =>
    answers.map((a) => {
        const empty = a.given === null || a.given === undefined || a.given === "";
        return { player: a.player, verdict: a.correct ? "correct" : empty ? "late" : "wrong", points: a.pointsEarned };
    });

/**
 * Traduit les événements de résultat de TOUS les modes en une liste commune
 * d'`Outcome` (un par joueur concerné). Partagé par `GameFx` (retour du
 * joueur courant) et l'arène des joueurs (retour sur les autres) : un nouveau
 * mode de jeu n'a qu'à ajouter son événement ici.
 *
 * Renvoie la fonction de désabonnement.
 */
export function onOutcomes(socket: Socket, handler: (outcomes: Outcome[]) => void): () => void {
    // 9 points : une mauvaise réponse n'arrive que via l'état (`lastWrong`),
    // rediffusé plusieurs fois : on ne la signale qu'une fois.
    let lastWrongKey: string | null = null;

    const emit = (list: Outcome[]) => {
        if (list.length) handler(list);
    };

    const bindings: [string, (payload: never) => void][] = [
        [LIST_EVENTS.result, (r: ListQuestionResult) => emit(fromAnswers(r.answers))],
        [POINTS_EVENTS.result, (r: PointsQuestionResult) => emit(fromAnswers(r.answers))],
        // Masque-mot : on gagne ou on perd à deux, même verdict pour l'émetteur et le devineur.
        [MASQUE_MOT_EVENTS.result, (r: MasqueMotResult) => emit(fromAnswers([r.emitter, r.guesser].map((player) => ({ player, correct: r.correct, given: r.given, pointsEarned: r.points }))))],
        [PHARE_OUEST_EVENTS.result, (r: PhareOuestResult) => emit(fromPhareOuest(r))],
        [CINQ_ETAGES_EVENTS.result, (r: CinqEtagesResult) =>
            emit([r.correct
                ? { player: r.player, verdict: "correct", points: r.points }
                : { player: r.player, verdict: r.given === null ? "late" : "wrong", detail: r.points < 0 ? `${r.points} pts` : undefined }])],
        [CONQUETE_EVENTS.result, (r: ConqueteResult) =>
            emit([r.correct
                ? { player: r.player, verdict: "correct", points: r.painted.length }
                : { player: r.player, verdict: r.given === null ? "late" : "wrong" }])],
        [BR_EVENTS.result, (r: BrQuestionResult) =>
            emit(r.answers.map((a) => r.eliminated.includes(a.player)
                ? { player: a.player, verdict: "eliminated" as const }
                : a.correct
                    ? { player: a.player, verdict: "survived" as const }
                    : { player: a.player, verdict: "wrong" as const, detail: a.livesLost ? `-${a.livesLost} vie${a.livesLost > 1 ? "s" : ""}` : undefined }
            ))],
        [GRID_EVENTS.result, (r: GridCellResult) =>
            emit([{ player: r.player, verdict: r.correct ? "correct" : "wrong", points: r.pointsEarned }])],
        [PICKBAN_EVENTS.result, (r: PickBanQuestionResult) =>
            emit([{ player: r.player, verdict: r.correct ? "correct" : "wrong", points: r.pointsEarned }])],
        [TIMER_EVENTS.result, (r: TimerAnswerResult) =>
            emit([{ player: r.player, verdict: r.correct ? "correct" : "wrong", points: r.pointsEarned, compact: true }])],
        [DUEL_EVENTS.result, (r: DuelAnswerResult) =>
            emit([{ player: r.player, verdict: r.correct ? "correct" : "wrong", points: r.points }])],
        [NINE_POINTS_EVENTS.reveal, (r: NinePointsRevealPayload) =>
            emit(r.winner ? [{ player: r.winner, verdict: "correct", points: r.points }] : [])],
        [NINE_POINTS_EVENTS.state, (s: NinePointsState) => {
            const key = s.lastWrong ? `${s.index}:${s.lastWrong.player}` : null;
            const fresh = key && key !== lastWrongKey;
            lastWrongKey = key;
            if (fresh && s.lastWrong) emit([{ player: s.lastWrong.player, verdict: "wrong" }]);
        }],
        [JOKER_EVENTS.reveal, (r: JokerRevealPayload) =>
            emit(r.results.map((x) => ({
                player: x.name,
                verdict: x.raw > 0 || x.total > 0 ? "correct" : "wrong",
                points: x.total,
                detail: x.stolenBy ? `Volé par ${x.stolenBy}` : x.stoleFrom ? `Volé à ${x.stoleFrom}` : undefined,
            })))],
    ];

    bindings.forEach(([ev, fn]) => socket.on(ev, fn as (...args: unknown[]) => void));
    return () => bindings.forEach(([ev, fn]) => socket.off(ev, fn as (...args: unknown[]) => void));
}
