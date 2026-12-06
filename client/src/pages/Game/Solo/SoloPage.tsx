import { useNavigate } from "react-router-dom";
import { Button } from "@mui/material";
import { PlayCrowd } from "../../../component/PlayModes/PlayCrowd";
import { MODE_ART } from "../../../component/GameUI/ModeArt";
import { ROUTES } from "../../../routes";
import "../../CommonCss.css";
import "../../Home/Home.css";
import "../Duo/Duo.css";
import "./Solo.css";

/** Page Solo : entraînement libre ou défis de la communauté. */
export function SoloPage() {
    const navigate = useNavigate();
    const ListArt = MODE_ART.List;
    return (
        <div className="homeContainer">
            <div className="hero-section">
                <h1 className="hero-title">En solo</h1>
                <p className="hero-subtitle">Révise à ton rythme, ou relève les défis de la communauté.</p>
            </div>
            <div className="cards-container duoCards2">
                <div className="feature-card">
                    <PlayCrowd kind="solo" />
                    <h2 className="card-title">Entraînement</h2>
                    <p className="card-description">Des questions au hasard sur les thèmes de ton choix, sans chrono.</p>
                    <div className="card-actions">
                        <Button variant="contained" className="card-button primary-button" onClick={() => navigate(ROUTES.playTraining)}>S'entraîner</Button>
                    </div>
                </div>
                <div className="feature-card" style={{ animationDelay: "120ms" }}>
                    <span className="duoArt">{ListArt && <ListArt />}</span>
                    <h2 className="card-title">Défis</h2>
                    <p className="card-description">Des quizz proposés par les joueurs : jusqu'à 1000 points chacun, au premier essai.</p>
                    <div className="card-actions">
                        <Button variant="contained" className="card-button primary-button" onClick={() => navigate(ROUTES.playChallenges)}>Voir les défis</Button>
                        <Button variant="contained" className="card-button secondary-button" onClick={() => navigate(`${ROUTES.leaderboard}?mode=DEFIS`)}>Classement</Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
