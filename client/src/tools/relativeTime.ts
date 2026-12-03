const relative = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60],
];

/** « il y a 5 minutes », « hier », « à l'instant » (dates des créations et des notifications). */
export function ago(date: string | Date): string {
    const diff = (new Date(date).getTime() - Date.now()) / 1000;
    for (const [unit, sec] of STEPS) if (Math.abs(diff) >= sec) return relative.format(Math.round(diff / sec), unit);
    return "à l'instant";
}
