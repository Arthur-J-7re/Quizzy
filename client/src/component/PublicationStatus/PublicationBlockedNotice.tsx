import { useState } from "react";
import { Button } from "@mui/material";
import SendRounded from "@mui/icons-material/SendRounded";
import { sendForReview } from "../../tools/sendForReview";
import "./PublicationBlockedNotice.css";

/**
 * Message affiché sous le switch privé/public quand la publication demandée
 * par le créateur est bloquée par la cascade (cf. ROADMAP.md, Phase 3) :
 * une ou plusieurs questions référencées, même indirectement, ne sont pas
 * encore approuvées par un admin. Avec `sendUrl`, propose d'envoyer d'un coup
 * en validation les questions privées du créateur.
 */
export default function PublicationBlockedNotice({
    blockedCount,
    entityLabel,
    sendUrl,
}: {
    blockedCount: number;
    entityLabel: string;
    sendUrl?: string;
}) {
    const [state, setState] = useState<"idle" | "sending" | "sent" | "none">("idle");
    if (blockedCount <= 0) return null;

    const send = async () => {
        if (!sendUrl) return;
        setState("sending");
        try {
            const { sent } = await sendForReview(sendUrl);
            // Le compteur ne bouge pas : une question en validation bloque toujours jusqu'à l'approbation.
            setState(sent > 0 ? "sent" : "none");
        } catch {
            setState("idle");
        }
    };

    return (
        <div className="publicationBlockedNotice">
            <p>
                Ce {entityLabel} restera privé tant que {blockedCount} question{blockedCount > 1 ? "s" : ""} référencée{blockedCount > 1 ? "s" : ""} ne {blockedCount > 1 ? "seront" : "sera"} pas approuvée{blockedCount > 1 ? "s" : ""}.
            </p>
            {sendUrl && (state === "sent" || state === "none" ? (
                <p className="publicationBlockedSent">
                    {state === "sent"
                        ? "Questions envoyées, en attente de validation."
                        : "Rien à envoyer : vos questions sont déjà en validation, ou refusées et à corriger une par une."}
                </p>
            ) : (
                <Button className="Button outline" size="small" startIcon={<SendRounded />} disabled={state === "sending"} onClick={() => void send()}>
                    Envoyer mes questions privées en validation
                </Button>
            ))}
        </div>
    );
}
