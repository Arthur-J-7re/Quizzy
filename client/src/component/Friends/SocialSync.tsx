import { useContext, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../../context/authentContext";
import { connectSocial, disconnectSocial, setOwnStatus, setSocialNavigator } from "./socialStore";

/** Sans geste (souris, clavier, défilement) pendant ce délai, on passe « absent ». */
const IDLE_MS = 5 * 60_000;

/**
 * Monté une fois dans main.tsx : connecte la bulle d'amis au compte connecté
 * et annonce sa présence (absent quand l'onglet est caché ou inactif).
 */
export function SocialSync() {
    const auth = useContext(AuthContext);
    const userId = auth?.user?.id;
    const navigate = useNavigate();

    useEffect(() => {
        setSocialNavigator((path) => navigate(path));
    }, [navigate]);

    useEffect(() => {
        if (userId === undefined) {
            disconnectSocial();
            return;
        }
        let idleTimer = 0;
        let idle = false;
        const update = () => setOwnStatus(document.visibilityState === "hidden" || idle ? "away" : "online");
        const armIdle = () => {
            window.clearTimeout(idleTimer);
            idleTimer = window.setTimeout(() => { idle = true; update(); }, IDLE_MS);
        };
        let lastActivity = 0;
        const onActivity = () => {
            // Les mousemove arrivent par dizaines : on ne réarme qu'une fois par seconde.
            const now = Date.now();
            if (now - lastActivity < 1000 && !idle) return;
            lastActivity = now;
            if (idle) { idle = false; update(); }
            armIdle();
        };
        update();
        armIdle();
        // update() a déjà fixé le statut annoncé au handshake.
        void connectSocial(userId);
        const events = ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"] as const;
        events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
        document.addEventListener("visibilitychange", update);
        return () => {
            window.clearTimeout(idleTimer);
            events.forEach((e) => window.removeEventListener(e, onActivity));
            document.removeEventListener("visibilitychange", update);
        };
    }, [userId]);

    return null;
}
