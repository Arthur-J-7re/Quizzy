import { useSyncExternalStore } from "react";
import { ACHIEVEMENTS, type AchievementSummary, type PieceAccess, type ReservedKey } from "shared-types";
import makeRequest, { getToken } from "../../tools/requestScheme";
import { toast } from "../../fx/toast";
import { play } from "../../fx/sound";

/**
 * Succès du compte connecté, en store module (comme `socialStore`) : le salon,
 * l'éditeur d'avatar et la future page des succès lisent le même résumé.
 * `summary = null` pour un invité : il n'a que les pièces libres.
 */
let summary: AchievementSummary | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// Chaque chargement porte un numéro : une réponse arrivée après une déconnexion est jetée.
let loadId = 0;

/** `true` si le résumé est à jour : l'appelant ne doit jamais juger un compte sans lui. */
export async function loadAchievements(): Promise<boolean> {
    if (!getToken()) return false;
    const mine = ++loadId;
    try {
        const next = (await makeRequest("/user/achievements")) as AchievementSummary;
        if (mine !== loadId) return false;
        summary = next;
        notify();
        return true;
    } catch {
        return false; // silencieux : les pièces restent verrouillées jusqu'au prochain essai
    }
}

export function resetAchievements() {
    loadId++;
    summary = null;
    queue.length = 0;
    notify();
}

// Retour sur l'onglet : un succès a pu tomber pendant que le socket dormait.
document.addEventListener("visibilitychange", () => {
    // Aussi sans résumé mais avec un token : un premier chargement a pu échouer.
    if (document.visibilityState === "visible" && (summary || getToken())) void loadAchievements();
});

// ---------- Annonce ----------

const GRANT_LABEL: Record<ReservedKey, string> = { crown: "la couronne", founder: "le badge fondateur", brush: "le pinceau", shoes: "les chaussures de course" };

type Unlocked = { id?: string; grant?: ReservedKey };
const CEREMONY_SETTLE_MS = 1500;
let ceremony = false;
const queue: (() => void)[] = [];

/** Pendant la cérémonie du podium, une annonce l'écraserait : on la garde pour la fin. */
export function setCeremonyActive(active: boolean) {
    ceremony = active;
    if (active) return;
    queue.splice(0).forEach((run) => run());
}

/** `achievement:unlocked` : seule source de l'annonce (la notification n'alimente que la cloche). */
export function onUnlocked(data: Unlocked, goToAchievements: () => void) {
    void loadAchievements();
    const label = data.grant
        ? `Tu as reçu ${GRANT_LABEL[data.grant] ?? "une pièce"} !`
        : ACHIEVEMENTS.find((a) => a.id === data.id)?.label;
    if (!label) return;
    const announce = () => {
        play("fanfare");
        toast.success(label, { title: "Succès débloqué !", celebrate: true, action: { label: "Voir", onClick: goToAchievements } });
    };
    // FinalRanking ne se déclare qu'après son montage, alors que l'événement peut le précéder : on tranche un peu plus tard.
    setTimeout(() => {
        if (ceremony) queue.push(announce);
        else announce();
    }, CEREMONY_SETTLE_MS);
}

// ---------- Lecture ----------

export function toAccess(s: AchievementSummary | null): PieceAccess {
    return s ? { unlocked: s.unlocked.map((u) => u.id), grants: s.grants, superadmin: s.superadmin } : null;
}

const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => { listeners.delete(l); };
};
const getSummary = () => summary;

let cachedFor: AchievementSummary | null | undefined;
let cachedAccess: PieceAccess = null;
function getAccess(): PieceAccess {
    if (cachedFor !== summary) { cachedFor = summary; cachedAccess = toAccess(summary); }
    return cachedAccess;
}

/** Accès aux pièces de l'avatar courant (hors React : `getAccess`). */
export const currentAccess = getAccess;

export function useAchievements(): { summary: AchievementSummary | null; access: PieceAccess; reload(): void } {
    const s = useSyncExternalStore(subscribe, getSummary, getSummary);
    const access = useSyncExternalStore(subscribe, getAccess, getAccess);
    return { summary: s, access, reload: () => void loadAchievements() };
}
