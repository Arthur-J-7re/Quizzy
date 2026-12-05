import { useContext, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@mui/material";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import LeaderboardOutlined from "@mui/icons-material/LeaderboardOutlined";
import { DUEL_KINDS, DUEL_KIND_LABEL, type MyDuelRatings } from "shared-types";
import { AuthContext } from "../../../context/authentContext";
import makeRequest from "../../../tools/requestScheme";
import { MODE_ART } from "../../../component/GameUI/ModeArt";
import { ROUTES } from "../../../routes";
import "../../CommonCss.css";
import "../../Home/Home.css";
import "./Duo.css";

/** Page Duo : duels (ami ou inconnu) et Masque-mot (à venir). */
export function DuoPage() {
    const navigate = useNavigate();
    const auth = useContext(AuthContext);
    const [ratings, setRatings] = useState<MyDuelRatings | null>(null);
    const DuelArt = MODE_ART.Duel;

    useEffect(() => {
        if (!auth?.user) return;
        makeRequest("/duel/ratings/me").then(setRatings).catch(() => setRatings(null));
    }, [auth?.user]);

    return (
        <div className="homeContainer">
            <div className="hero-section">
                <h1 className="hero-title">À deux</h1>
                <p className="hero-subtitle">Affronte quelqu'un, ou fais équipe avec un ami.</p>
            </div>

            <div className="cards-container duoCards2">
                <div className="feature-card">
                    <span className="duoArt">{DuelArt && <DuelArt />}</span>
                    <h2 className="card-title">Duel</h2>
                    <p className="card-description">Points, Battle Royale ou Chrono, en un contre un.</p>
                    <div className="card-actions">
                        <Button variant="contained" className="card-button primary-button" onClick={() => navigate(ROUTES.playDuel("hasard"))}>
                            Adversaire au hasard
                        </Button>
                        <Button variant="contained" className="card-button secondary-button" onClick={() => navigate(ROUTES.playDuel("ami"))}>
                            Jouer avec un ami
                        </Button>
                    </div>
                    {ratings && (
                        <p className="duoElo">
                            Mon Elo : {DUEL_KINDS.map((k) => `${DUEL_KIND_LABEL[k]} ${ratings[k].elo}`).join(" · ")}
                        </p>
                    )}
                    <Link className="duoLink" to={ROUTES.leaderboard}><LeaderboardOutlined fontSize="small" /> Classements</Link>
                </div>

                <div className="feature-card duoSoon" style={{ animationDelay: "120ms" }}>
                    <span className="duoPill"><VisibilityOffOutlined /></span>
                    <span className="duoSoonBadge">Bientôt</span>
                    <h2 className="card-title">Masque-mot</h2>
                    <p className="card-description">Fais deviner la réponse avec le moins de mots possible.</p>
                    <div className="card-actions">
                        <Button variant="outlined" className="card-button" disabled>Jouer avec un ami</Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
