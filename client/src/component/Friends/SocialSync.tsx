import { useContext, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../../context/authentContext";
import { connectSocial, disconnectSocial, refreshFriends, setOwnStatus, setSocialNavigator } from "./socialStore";

/**
 * Sans geste (souris, clavier, défilement) pendant ce délai, on passe « absent ».
 * Un onglet caché ne reçoit plus de gestes : il le devient au même délai.
 * Pas d'« absent » immédiat dès que l'onglet est caché : Chrome sous Windows
 * déclare caché une fenêtre simplement recouverte par une autre, et un joueur
 * actif sur un second écran apparaissait absent.
 */
const IDLE_MS = 5 * 60_000;

/**
 * Monté une fois dans main.tsx : connecte la bulle d'amis au compte connecté
 * et annonce sa présence (absent après 5 min d'inactivité).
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
        let lastActivity = 0;
        const armIdle = () => {
            window.clearTimeout(idleTimer);
            idleTimer = window.setTimeout(() => { idle = true; setOwnStatus("away"); }, IDLE_MS);
        };
        const onActivity = () => {
            // Les pointermove arrivent par dizaines : on ne réarme qu'une fois par seconde.
            const now = Date.now();
            if (!idle && now - lastActivity < 1000) return;
            lastActivity = now;
            if (idle) { idle = false; setOwnStatus("online"); }
            armIdle();
        };
        const onVisible = () => {
            if (document.visibilityState !== "visible") return;
            onActivity();
            // Au réveil d'un téléphone, le socket peut être mort sans le savoir encore : on rattrape tout de suite.
            void refreshFriends();
        };
        // Fixe le statut annoncé au handshake (un compte précédent a pu le laisser à « absent »).
        setOwnStatus("online");
        armIdle();
        void connectSocial(userId);
        const events = ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"] as const;
        events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            window.clearTimeout(idleTimer);
            events.forEach((e) => window.removeEventListener(e, onActivity));
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [userId]);

    return null;
}
