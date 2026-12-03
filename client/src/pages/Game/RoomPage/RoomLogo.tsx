import type { MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import logo from "../../../assets/Image/logo/logoV1.png";
import { confirmDialog } from "../../../fx/toast";

/**
 * Logo en haut à gauche des écrans de salon, où le header du site est masqué
 * (plein écran) : retour à l'accueil. Une fois dans le salon, on confirme
 * d'abord : un clic par erreur ferait quitter le salon.
 */
export function RoomLogo({ confirmLeave = false }: { confirmLeave?: boolean }) {
    const navigate = useNavigate();
    const goHome = async (e: MouseEvent) => {
        // Ctrl/Cmd-clic ou clic molette : nouvel onglet, sans quitter le salon.
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        if (confirmLeave && !(await confirmDialog({
            title: "Quitter le salon ?",
            message: "Tu retournes à l'accueil. Tu pourras revenir dans le salon avec son lien.",
            confirmLabel: "Quitter",
        }))) return;
        navigate("/");
    };
    return (
        <a href="/" className="roomLogo" onClick={goHome} aria-label="Accueil Quizzy" data-sfx="off">
            <img src={logo} alt="Quizzy" />
        </a>
    );
}
