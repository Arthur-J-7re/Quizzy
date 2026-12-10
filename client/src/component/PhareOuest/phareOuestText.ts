import type { PhareOuestEnd } from "shared-types";

export function endTitle(end: PhareOuestEnd, name: (n: string) => string): string {
    if (end.kind === "winners") {
        const names = end.winners.map(name);
        return `Victoire de ${names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names.at(-1)}` : names[0]}`;
    }
    return "Tout le monde a perdu";
}

export function endReason(end: PhareOuestEnd, name: (n: string) => string): string | null {
    if (end.kind === "winners") return null;
    if (end.reason === "allDead") return "Plus personne debout.";
    if (end.reason === "noQuestions") return "Plus de questions.";
    return `${name(end.survivor ?? "")} n'avait que ${end.points ?? 0} point${(end.points ?? 0) > 1 ? "s" : ""}.`;
}
