import { play } from "./sound";
import { burst } from "./celebrate";

/**
 * Notifications globales (toasts) et dialogues de confirmation, appelables
 * depuis n'importe où (composant, helper, callback socket) sans état local :
 *
 *   toast.success("Quizz créé !", { celebrate: true });
 *   toast.error(err.message);
 *   if (await confirmDialog({ title: "Supprimer ?", danger: true })) …
 *
 * L'affichage est assuré par <Toaster /> et <ConfirmHost />, montés une fois
 * dans main.tsx. Les toasts survivent aux changements de page : on peut
 * naviguer juste après `toast.success` au lieu d'attendre sa disparition.
 */

export type ToastKind = "success" | "error" | "info" | "warning";

export interface ToastAction {
    label: string;
    onClick: () => void;
}

export interface ToastItem {
    id: number;
    kind: ToastKind;
    message: string;
    title?: string;
    duration: number;
    action?: ToastAction;
    leaving: boolean;
    /** Incrémenté quand le même message est relancé : relance la barre de progression et secoue le toast. */
    bump: number;
}

export interface ToastOptions {
    title?: string;
    /** Durée d'affichage en ms (défaut : 3,5 s, 6 s pour une erreur). */
    duration?: number;
    action?: ToastAction;
    /** Confettis (succès marquant : création, publication). */
    celebrate?: boolean;
    /** Pas de son pour ce toast. */
    silent?: boolean;
}

const MAX_VISIBLE = 4;
const EXIT_MS = 220;

let items: ToastItem[] = [];
let seq = 0;
const listeners = new Set<() => void>();

function emit() {
    listeners.forEach((l) => l());
}

export function subscribeToasts(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function getToasts() {
    return items;
}

export function dismissToast(id: number) {
    if (!items.some((t) => t.id === id && !t.leaving)) return;
    items = items.map((t) => (t.id === id ? { ...t, leaving: true } : t));
    emit();
    window.setTimeout(() => {
        items = items.filter((t) => t.id !== id);
        emit();
    }, EXIT_MS);
}

const SOUND: Record<ToastKind, "notify" | "errorSoft" | "pop"> = {
    success: "notify",
    info: "pop",
    warning: "errorSoft",
    error: "errorSoft",
};

function show(kind: ToastKind, message: string, opts: ToastOptions = {}): number {
    const text = String(message ?? "").trim() || (kind === "error" ? "Une erreur est survenue." : "");
    if (!opts.silent) play(SOUND[kind]);
    if (opts.celebrate) burst({ x: 0.5, y: 0.92 }, 0.8);

    // Même message déjà affiché (double clic sur « Enregistrer »…) : on le
    // relance au lieu d'empiler un doublon.
    const existing = items.find((t) => !t.leaving && t.kind === kind && t.message === text);
    if (existing) {
        items = items.map((t) => (t.id === existing.id ? { ...t, bump: t.bump + 1 } : t));
        emit();
        return existing.id;
    }

    const id = ++seq;
    const item: ToastItem = {
        id,
        kind,
        message: text,
        title: opts.title,
        duration: opts.duration ?? (kind === "error" ? 6000 : 3500),
        action: opts.action,
        leaving: false,
        bump: 0,
    };
    items = [...items, item];
    const visible = items.filter((t) => !t.leaving);
    if (visible.length > MAX_VISIBLE) dismissToast(visible[0].id);
    emit();
    return id;
}

type ToastFn = ((message: string, opts?: ToastOptions) => number) & {
    success: (message: string, opts?: ToastOptions) => number;
    error: (message: string, opts?: ToastOptions) => number;
    info: (message: string, opts?: ToastOptions) => number;
    warning: (message: string, opts?: ToastOptions) => number;
    dismiss: (id: number) => void;
};

export const toast: ToastFn = Object.assign((message: string, opts?: ToastOptions) => show("info", message, opts), {
    success: (message: string, opts?: ToastOptions) => show("success", message, opts),
    error: (message: string, opts?: ToastOptions) => show("error", message, opts),
    info: (message: string, opts?: ToastOptions) => show("info", message, opts),
    warning: (message: string, opts?: ToastOptions) => show("warning", message, opts),
    dismiss: dismissToast,
});

/** Message lisible d'une erreur quelconque (ApiError, Error, chaîne…). */
export function errorMessage(err: unknown, fallback = "Une erreur est survenue.") {
    if (err instanceof Error && err.message) return err.message;
    if (typeof err === "string" && err) return err;
    return fallback;
}

/* ------------------------------------------------------------------ */
/* Dialogue de confirmation                                            */
/* ------------------------------------------------------------------ */

export interface ConfirmOptions {
    title: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    /** Action destructrice : bouton rouge, focus sur « Annuler ». */
    danger?: boolean;
}

export interface ConfirmRequest extends ConfirmOptions {
    id: number;
    resolve: (ok: boolean) => void;
}

let confirmQueue: ConfirmRequest[] = [];
const confirmListeners = new Set<() => void>();

export function subscribeConfirm(listener: () => void) {
    confirmListeners.add(listener);
    return () => {
        confirmListeners.delete(listener);
    };
}

export function getConfirm(): ConfirmRequest | null {
    return confirmQueue[0] ?? null;
}

export function resolveConfirm(id: number, ok: boolean) {
    const req = confirmQueue.find((r) => r.id === id);
    if (!req) return;
    confirmQueue = confirmQueue.filter((r) => r.id !== id);
    confirmListeners.forEach((l) => l());
    req.resolve(ok);
}

/** Remplace window.confirm : renvoie true si l'utilisateur confirme. */
export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
    play("pop");
    return new Promise((resolve) => {
        confirmQueue = [...confirmQueue, { ...opts, id: ++seq, resolve }];
        confirmListeners.forEach((l) => l());
    });
}
