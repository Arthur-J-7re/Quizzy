// Saisie utilisateur → motif littéral : sans ça, une recherche du type "(a+)+$"
// est exécutée comme regex par Mongo (ReDoS) et "." ou "*" matchent tout.
export default function escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
