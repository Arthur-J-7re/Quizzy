import Button from '@mui/material/Button';
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useContext, useEffect, useState } from "react";
import { AuthContext } from "../../context/authentContext";
import logo from "../../assets/Image/logo/logoV1.png"
import './Banner.css'
import ProfileMenu from '../ProfilMenu/ProfilMenu';
import CreateMenu from '../CreateMenu/CreateMenu';
import NotificationBell from '../NotificationBell/NotificationBell';
import { FriendsBubble } from '../Friends/FriendsBubble';
import { SoundToggle } from '../../fx/SoundToggle';
import SportsEsportsRounded from "@mui/icons-material/SportsEsportsRounded";
import CollectionsBookmarkRounded from "@mui/icons-material/CollectionsBookmarkRounded";
import LoginRounded from "@mui/icons-material/LoginRounded";

import { ROUTES } from "../../routes";
/** Écrans de jeu en plein écran : pas de bandeau (le salon a son propre bouton son). */
const HIDDEN_ON = [ROUTES.room(""), ROUTES.roomScreen("")];

/**
 * En-tête unique du site, monté une fois dans main.tsx (et non plus par
 * chaque page) : collé en haut, ombre qui s'accentue dès qu'on défile, mêmes
 * dimensions pour tous ses boutons.
 */
export function Banner () {
    const auth = useContext(AuthContext);
    const navigate = useNavigate();
    const location = useLocation();
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 4);
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    if (HIDDEN_ON.some((prefix) => location.pathname.startsWith(prefix))) return null;
    const connected = Boolean(auth?.user);

    return (
        <header className={`bannerContainer${scrolled ? " scrolled" : ""}`}>
            <div className="bannerInner">
                <div className='logoSection' onClick={() => navigate("/")} role="link" tabIndex={0}
                    onKeyDown={(e) => { if (e.key === "Enter") navigate("/"); }} aria-label="Accueil Quizzy">
                    <img className='logoBanner' src={logo} alt="Quizzy" />
                </div>
                <nav className="bannerNav" aria-label="Navigation principale">
                    <NavLink to={ROUTES.play} className={({ isActive }) => `bannerLink${isActive ? " active" : ""}`}>
                        <SportsEsportsRounded fontSize="small" /> <span>Jouer</span>
                    </NavLink>
                    {connected && (
                        <NavLink to="/profil" className={({ isActive }) => `bannerLink${isActive ? " active" : ""}`}>
                            <CollectionsBookmarkRounded fontSize="small" /> <span>Mes créations</span>
                        </NavLink>
                    )}
                </nav>
                <div className='menuButtonContainer'>
                    <SoundToggle className="bannerIconButton" />
                    {connected && <NotificationBell />}
                    <CreateMenu/>
                    {connected ? (
                        <>
                            <ProfileMenu />
                            {/* Tout à droite : le panneau, aligné sur le bouton, s'ouvre contre le bord droit. */}
                            <FriendsBubble />
                        </>
                    ) : (
                        <Button
                            className="bannerButton primary"
                            onClick={() => navigate(ROUTES.login)}
                            startIcon={<LoginRounded />}
                        >
                            <span className="bannerButtonText">Se connecter</span>
                        </Button>
                    )}
                </div>
            </div>
        </header>
    )
}
