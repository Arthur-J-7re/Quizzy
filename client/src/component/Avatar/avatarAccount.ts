import { useContext, useEffect } from "react";
import { restrictAvatar, sanitizeAvatar, type AvatarConfig } from "shared-types";
import makeRequest, { getToken } from "../../tools/requestScheme";
import { AuthContext } from "../../context/authentContext";
import { currentAccess, loadAchievements } from "../Achievements/achievementStore";
import { getGuestAvatar, getMyAvatar, setMyAvatar, subscribeMyAvatar, switchAvatarOwner } from "./avatarStore";

/**
 * Avatar enregistré sur le compte (serveur) : il suit le joueur d'un
 * appareil à l'autre. Le store local (avatarStore) reste la source affichée,
 * y compris pour les invités ; ce module le garde aligné avec le serveur
 * quand un compte est connecté.
 */

/** Dernier avatar connu du serveur (JSON), pour ne pas renvoyer ce qu'il a déjà. */
let synced: string | null = null;

/**
 * Une pièce verrouillée ferait refuser l'envoi (400) à chaque tentative : on l'écarte avant.
 * Sans résumé (échec réseau), `null` : juger un compte avec l'accès d'un invité lui ferait perdre ses pièces.
 */
async function allowed(avatar: AvatarConfig): Promise<AvatarConfig | null> {
    if (!currentAccess() && !(await loadAchievements())) return null;
    return restrictAvatar(avatar, currentAccess());
}

/** Enregistre l'avatar sur le compte, puis l'applique localement. */
export async function saveAccountAvatar(avatar: AvatarConfig): Promise<AvatarConfig> {
    const response = await makeRequest("/user/avatar", "PUT", { avatar });
    const saved = sanitizeAvatar(response?.avatar) ?? avatar;
    synced = JSON.stringify(saved);
    setMyAvatar(saved);
    return saved;
}

/**
 * À la connexion : l'avatar du compte l'emporte. Un compte qui n'en a pas
 * encore reprend celui choisi sur ce navigateur (en invité, par exemple).
 */
async function pullAccountAvatar() {
    const response = await makeRequest("/user/avatar");
    const server = sanitizeAvatar(response?.avatar);
    if (server) {
        synced = JSON.stringify(server);
        setMyAvatar(server);
        return;
    }
    const local = getMyAvatar() ?? getGuestAvatar();
    const ok = local && (await allowed(local));
    if (ok) await saveAccountAvatar(ok);
}

const SAVE_DELAY_MS = 800;

/**
 * Monté une fois dans main.tsx (sous AuthProvider). Recharge l'avatar du
 * compte à chaque connexion, et enregistre les changements faits ailleurs
 * (éditeur du salon) après une courte pause : on ne fait pas une requête
 * par clic sur ← →.
 */
export function AvatarAccountSync() {
    const userId = useContext(AuthContext)?.user?.id ?? null;

    useEffect(() => {
        synced = null;
        switchAvatarOwner(userId);
        if (userId === null) return;
        let timer: number | undefined;
        let cancelled = false;
        // Silencieux : l'avatar local reste affiché si le serveur ne répond pas.
        pullAccountAvatar().catch(() => undefined);
        const unsubscribe = subscribeMyAvatar(() => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                const current = getMyAvatar();
                if (cancelled || !current || !getToken() || JSON.stringify(current) === synced) return;
                allowed(current).then((ok) => ok && saveAccountAvatar(ok)).catch(() => undefined);
            }, SAVE_DELAY_MS);
        });
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
            unsubscribe();
        };
    }, [userId]);

    return null;
}
