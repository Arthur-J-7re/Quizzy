import { Button } from "@mui/material";
import { useNavigate } from "react-router-dom";
import "../../CommonCss.css";
import "../../Home/Home.css";
import "../Duo/Duo.css";
import { ROUTES } from "../../../routes";
import { PlayCrowd } from "../../../component/PlayModes/PlayCrowd";

/** Page Jouer : seul, à deux ou à plusieurs. */
export function GameHome () {
    const navigate = useNavigate();

    return (
    <div className="homeContainer">
        <div className="hero-section">
            <h1 className="hero-title">Prêt à jouer ?</h1>
            <p className="hero-subtitle">Seul, à deux ou à plusieurs.</p>
        </div>

        <div className="cards-container duoCards3">
            <div className="feature-card duoSoon">
                <PlayCrowd kind="solo" />
                <span className="duoSoonBadge">Bientôt</span>
                <h2 className="card-title">Solo</h2>
                <p className="card-description">Entraînement et défis de la communauté.</p>
                <div className="card-actions">
                    <Button variant="outlined" className="card-button" disabled>Jouer seul</Button>
                </div>
            </div>

            <div className="feature-card" style={{ animationDelay: "120ms" }}>
                <PlayCrowd kind="duo" />
                <h2 className="card-title">Duo</h2>
                <p className="card-description">Duels et Masque-mot, à deux.</p>
                <div className="card-actions">
                    <Button variant="contained" className="card-button primary-button" onClick={() => navigate(ROUTES.playDuo)}>
                        Jouer à deux
                    </Button>
                </div>
            </div>

            <div className="feature-card" style={{ animationDelay: "240ms" }}>
                <PlayCrowd kind="multi" />
                <h2 className="card-title">Multi</h2>
                <p className="card-description">Les salons : crée-en un ou rejoins tes amis.</p>
                <div className="card-actions">
                    <Button variant="contained" className="card-button primary-button" onClick={() => navigate(ROUTES.roomCreate)}>
                        Créer un salon
                        <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">G</kbd><kbd className="fxKbd">S</kbd></span>
                    </Button>
                    <Button variant="contained" className="card-button secondary-button" onClick={() => navigate(ROUTES.roomJoin)}>
                        Rejoindre avec un code
                        <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">G</kbd><kbd className="fxKbd">J</kbd></span>
                    </Button>
                </div>
            </div>
        </div>
    </div>
    )
}
