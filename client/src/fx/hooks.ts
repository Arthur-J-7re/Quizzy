import { useEffect, useRef, useSyncExternalStore } from "react";
import { isMuted, subscribeMuted } from "./sound";

export function useMuted() {
    return useSyncExternalStore(subscribeMuted, isMuted, isMuted);
}

/** Vrai si le focus est dans un champ de saisie : les raccourcis à une touche s'effacent alors. */
export function isTypingTarget(target: EventTarget | null) {
    const el = target as HTMLElement | null;
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag === "INPUT") {
        const type = (el as HTMLInputElement).type;
        return !["checkbox", "radio", "button", "submit", "range"].includes(type);
    }
    return el.getAttribute("role") === "combobox";
}

/** Un dialogue MUI (ou autre aria-modal) est ouvert : les raccourcis de page ne doivent pas le traverser. */
export function modalOpen() {
    return Boolean(document.querySelector('.MuiModal-root:not(.MuiModal-hidden), [role="dialog"][aria-modal="true"]'));
}

export interface HotkeyOptions {
    enabled?: boolean;
    /** Autoriser la touche même quand le focus est dans un champ (ex : Échap, Entrée). */
    allowInInputs?: boolean;
    /** Autoriser la touche quand un dialogue/menu est ouvert (ex : « ? » qui ferme l'aide). */
    allowInModal?: boolean;
}

/**
 * Raccourci clavier simple. `keys` : liste de `event.key` acceptés
 * ("Enter", "1", "a", "?"…), comparés sans casse pour les lettres. Les
 * combinaisons Ctrl/Meta/Alt sont ignorées (réservées au navigateur), sauf
 * si la touche les mentionne explicitement ("mod+Enter").
 */
export function useHotkey(keys: string | string[], handler: (e: KeyboardEvent) => void, { enabled = true, allowInInputs = false, allowInModal = false }: HotkeyOptions = {}) {
    const handlerRef = useRef(handler);
    handlerRef.current = handler;
    const list = (Array.isArray(keys) ? keys : [keys]).join("|");

    useEffect(() => {
        if (!enabled) return;
        const wanted = list.split("|");
        const onKey = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.repeat) return;
            const mod = e.ctrlKey || e.metaKey;
            const match = wanted.some((k) => {
                if (k.startsWith("mod+")) return mod && e.key.toLowerCase() === k.slice(4).toLowerCase();
                if (mod || e.altKey) return false;
                return e.key.toLowerCase() === k.toLowerCase();
            });
            if (!match) return;
            if (!allowInInputs && isTypingTarget(e.target)) return;
            if (!allowInModal && modalOpen()) return;
            handlerRef.current(e);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [list, enabled, allowInInputs, allowInModal]);
}
