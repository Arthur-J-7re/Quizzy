import makeRequest from "./requestScheme";
import { toast } from "../fx/toast";

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/**
 * Envoie en validation des questions privées (sélection, ou celles d'un quizz / thème / émission),
 * puis annonce le résultat. Le serveur ignore les questions qui ne sont pas à soi ou pas privées.
 */
export async function sendForReview(url: string, body?: object): Promise<{ sent: number; skipped: number }> {
    const result: { sent: number; skipped: number } = await makeRequest(url, "POST", body);
    if (result.sent === 0) {
        toast.info("Aucune question privée à envoyer en validation.");
    } else {
        const ignored = result.skipped > 0 ? ` · ${plural(result.skipped, "ignorée")}` : "";
        toast.success(`${plural(result.sent, "question")} ${result.sent > 1 ? "envoyées" : "envoyée"} en validation${ignored}`);
    }
    return result;
}
