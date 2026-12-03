import { useState, useEffect } from "react";
import QRCode from "react-qr-code";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import QrCode2Rounded from "@mui/icons-material/QrCode2Rounded";
import KeyRounded from "@mui/icons-material/KeyRounded";
import ShareRounded from "@mui/icons-material/ShareRounded";
import { toast } from "../fx/toast";
import "../pages/Game/RoomPage/Room.css";

import { ROUTES } from "../routes";
/** Carte « Inviter » du salon : code, lien copiable, QR code et mot de passe éventuel. */
export default function RoomLink({ roomId, password }: { roomId: string; password?: string }) {
    const [showQr, setShowQr] = useState(false);
    // Par défaut on part de l'origine courante (fonctionne déjà si on est nous-même
    // sur l'IP locale ou l'URL ngrok). On l'affine ensuite via /connection-url, utile
    // quand l'hôte crée le salon depuis son propre localhost et doit quand même
    // partager un lien joignable par des joueurs distants (tunnel ngrok, LAN).
    const [origin, setOrigin] = useState(window.location.origin);

    useEffect(() => {
        fetch("/local-api/connection-url")
            .then((res) => res.json())
            .then((data: { url?: string }) => {
                if (data.url) setOrigin(data.url);
            })
            .catch(() => {
                // /connection-url indisponible (proxy/serveur non lancé) : on garde l'origine courante
            });
    }, []);

    const link = `${origin}${ROUTES.room(roomId)}`;

    const copy = async (text: string, what: string) => {
        try {
            await navigator.clipboard.writeText(text);
            toast.success(`${what} copié !`);
        } catch {
            toast.error("Copie impossible : sélectionnez le texte à la main.");
        }
    };

    const share = async () => {
        if (navigator.share) {
            try {
                await navigator.share({ title: "Rejoins mon salon Quizzy !", url: link });
            } catch {
                /* partage annulé */
            }
        } else {
            void copy(link, "Lien");
        }
    };

    return (
        <div className="roomLinkCard">
            <h3>Invite tes amis</h3>
            <button type="button" className="roomLinkCode" onClick={() => copy(roomId, "Code")} title="Copier le code">
                <span className="roomLinkCodeLabel">Code du salon</span>
                <span className="roomLinkCodeValue">{roomId}</span>
            </button>
            <div className="roomLinkActions">
                <button type="button" className="roomLinkAction primary" onClick={() => copy(link, "Lien")}>
                    <ContentCopyRounded fontSize="small" /> Copier le lien
                </button>
                {typeof navigator.share === "function" && (
                    <button type="button" className="roomLinkAction" onClick={() => share()} aria-label="Partager">
                        <ShareRounded fontSize="small" />
                    </button>
                )}
                <button
                    type="button"
                    className={`roomLinkAction${showQr ? " active" : ""}`}
                    onClick={() => setShowQr((v) => !v)}
                    aria-label={showQr ? "Cacher le QR code" : "Afficher le QR code"}
                    aria-pressed={showQr}
                >
                    <QrCode2Rounded fontSize="small" />
                </button>
            </div>
            {showQr && (
                <div className="roomLinkQrBox">
                    <QRCode title="Lien du salon" value={link} size={168} />
                </div>
            )}
            {password && (
                <button type="button" className="roomLinkPassword" onClick={() => copy(password, "Mot de passe")} title="Copier le mot de passe">
                    <KeyRounded fontSize="small" />
                    <span>Mot de passe</span>
                    <strong>{password}</strong>
                </button>
            )}
        </div>
    );
}
