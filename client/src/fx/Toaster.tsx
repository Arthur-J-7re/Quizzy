import { useEffect, useRef, useSyncExternalStore } from "react";
import { BodyPortal } from "./BodyPortal";
import { Button, Dialog } from "@mui/material";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import ErrorRounded from "@mui/icons-material/ErrorRounded";
import InfoRounded from "@mui/icons-material/InfoRounded";
import WarningRounded from "@mui/icons-material/WarningRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DeleteForeverRounded from "@mui/icons-material/DeleteForeverRounded";
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded";
import { ApiError } from "../tools/requestScheme";
import {
    dismissToast,
    getConfirm,
    getToasts,
    resolveConfirm,
    subscribeConfirm,
    subscribeToasts,
    toast,
    type ToastKind,
} from "./toast";
import "./toast.css";

const ICONS: Record<ToastKind, typeof InfoRounded> = {
    success: CheckCircleRounded,
    error: ErrorRounded,
    info: InfoRounded,
    warning: WarningRounded,
};

/**
 * Pile des toasts (bas de l'écran). La barre de progression pilote la
 * fermeture (fin de son animation CSS) : survoler un toast la met en pause,
 * donc le message reste tant qu'on le lit.
 *
 * Filet global : une ApiError rejetée sans être attrapée (appel API dont
 * l'échec n'était pas géré) devient un toast d'erreur au lieu d'un échec
 * silencieux.
 */
export function Toaster() {
    const items = useSyncExternalStore(subscribeToasts, getToasts, getToasts);

    useEffect(() => {
        const onRejection = (e: PromiseRejectionEvent) => {
            if (e.reason instanceof ApiError) {
                e.preventDefault();
                toast.error(e.reason.message);
            }
        };
        window.addEventListener("unhandledrejection", onRejection);
        return () => window.removeEventListener("unhandledrejection", onRejection);
    }, []);

    return (
        <BodyPortal>
        <div className="fxToaster" aria-live="polite" aria-relevant="additions">
            {items.map((t) => {
                const Icon = ICONS[t.kind];
                return (
                    <div
                        key={t.id}
                        className={`fxToastItem fxToastItem-${t.kind}${t.leaving ? " leaving" : ""}`}
                        role={t.kind === "error" ? "alert" : "status"}
                        onClick={() => dismissToast(t.id)}
                        data-sfx="off"
                    >
                        <span key={`b${t.bump}`} className={`fxToastBody${t.bump ? " bumped" : ""}`}>
                            <span className="fxToastItemIcon"><Icon fontSize="inherit" /></span>
                            <span className="fxToastItemText">
                                {t.title && <strong>{t.title}</strong>}
                                <span>{t.message}</span>
                            </span>
                            {t.action && (
                                <button
                                    type="button"
                                    className="fxToastAction"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        t.action?.onClick();
                                        dismissToast(t.id);
                                    }}
                                >
                                    {t.action.label}
                                </button>
                            )}
                            <span className="fxToastClose" aria-label="Fermer"><CloseRounded fontSize="inherit" /></span>
                        </span>
                        <span
                            key={`p${t.bump}`}
                            className="fxToastProgress"
                            style={{ animationDuration: `${t.duration}ms` }}
                            onAnimationEnd={() => dismissToast(t.id)}
                        />
                    </div>
                );
            })}
        </div>
        </BodyPortal>
    );
}

/** Dialogue de confirmation animé, piloté par confirmDialog(). */
export function ConfirmHost() {
    const req = useSyncExternalStore(subscribeConfirm, getConfirm, getConfirm);
    const open = Boolean(req);
    // Garde le contenu affiché pendant l'animation de fermeture du dialogue.
    const last = useRef(req);
    if (req) last.current = req;
    const shown = req ?? last.current;

    const answer = (ok: boolean) => req && resolveConfirm(req.id, ok);

    return (
        <Dialog
            open={open}
            onClose={() => answer(false)}
            maxWidth="xs"
            fullWidth
            PaperProps={{ className: "fxConfirmPaper" }}
        >
            {shown && (
                <div className="fxConfirm">
                    <span className={`fxConfirmIcon${shown.danger ? " danger" : ""}`}>
                        {shown.danger ? <DeleteForeverRounded fontSize="inherit" /> : <HelpOutlineRounded fontSize="inherit" />}
                    </span>
                    <h2 className="fxConfirmTitle">{shown.title}</h2>
                    {shown.message && <p className="fxConfirmMessage">{shown.message}</p>}
                    <div className="fxConfirmActions">
                        <Button className="Button outline" onClick={() => answer(false)} autoFocus={shown.danger}>
                            {shown.cancelLabel ?? "Annuler"}
                        </Button>
                        <Button
                            className={`Button${shown.danger ? " destructive" : ""}`}
                            onClick={() => answer(true)}
                            autoFocus={!shown.danger}
                        >
                            {shown.confirmLabel ?? (shown.danger ? "Supprimer" : "Confirmer")}
                        </Button>
                    </div>
                </div>
            )}
        </Dialog>
    );
}
