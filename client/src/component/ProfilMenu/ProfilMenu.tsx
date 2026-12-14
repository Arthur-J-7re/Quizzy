import React, { useState } from "react";
import { Menu, MenuItem, Button, Divider } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { useContext } from "react";
import { AuthContext } from "../../context/authentContext";
import "./ProfilMenu.css";

import { Avatar } from "../Avatar/Avatar";
import { useMyAvatar } from "../Avatar/avatarStore";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import CollectionsBookmarkOutlined from "@mui/icons-material/CollectionsBookmarkOutlined";
import EmojiEventsOutlined from "@mui/icons-material/EmojiEventsOutlined";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import AdminPanelSettingsOutlined from "@mui/icons-material/AdminPanelSettingsOutlined";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import { ROUTES } from "../../routes";

const ROLE_LABEL: Record<string, string> = { admin: "Admin", superadmin: "Super admin" };

const ProfileMenu = () => {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);
  const auth = useContext(AuthContext);
  const navigate = useNavigate();
  const myAvatar = useMyAvatar();
  const username: string = auth?.user?.Username ?? "";
  const role = auth?.user?.role ?? "";
  const isAdmin = role === "admin" || role === "superadmin";

  // Ouvrir le menu
  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setAnchorEl(event.currentTarget);
  };

  // Fermer le menu
  const handleClose = () => {
    setAnchorEl(null);
  };

  // Le header reste monté d'une page à l'autre : sans fermeture explicite,
  // le menu restait ouvert par-dessus la page d'arrivée.
  const go = (path: string) => {
    handleClose();
    navigate(path);
  };

  return (
    <div className="profilContainer">
      {/* Même recette que CreateMenu (variant + flèche) : les deux boutons de
          la Banner ouvrent un menu déroulant, ils doivent se comporter et se
          voir pareil. */}
      <Button
        className="bannerButton outline profilButton"
        onClick={handleClick}
        startIcon={<Avatar config={myAvatar} name={username} size={28} />}
        endIcon={<ExpandMoreRounded className={`arrow ${open ? 'open' : ''}`} />}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Mon profil"
      >
        <span className="bannerButtonText">{username || "Profil"}</span>
      </Button>

      {/* Menu déroulant : en-tête (qui est connecté), puis les entrées avec
          la même pastille d'icône que le menu « Créer ». */}
      <Menu
        className="profilMenu"
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        PaperProps={{
          elevation: 0,
          sx: {
            overflow: 'visible',
            filter: 'drop-shadow(0px 4px 20px rgba(0,0,0,0.12))',
            mt: 1.5,
            borderRadius: '12px',
            minWidth: '240px',
            '& .MuiList-root': {
              padding: '8px',
            },
          },
        }}
      >
        <div className="profilMenuHeader">
          <Avatar config={myAvatar} name={username} size={40} />
          <div className="profilMenuWho">
            <strong>{username}</strong>
            <span>{ROLE_LABEL[role] ?? "Joueur"}</span>
          </div>
        </div>
        <MenuItem className="profilMenuItem" onClick={() => go(ROUTES.profile)}>
          <span className="profilMenuIcon"><CollectionsBookmarkOutlined fontSize="small" /></span>
          Mes créations
        </MenuItem>
        <MenuItem className="profilMenuItem" onClick={() => go(ROUTES.achievements)}>
          <span className="profilMenuIcon"><EmojiEventsOutlined fontSize="small" /></span>
          Mes succès
        </MenuItem>
        <MenuItem className="profilMenuItem" onClick={() => go(ROUTES.accountEdit)}>
          <span className="profilMenuIcon"><SettingsOutlined fontSize="small" /></span>
          Paramètres du compte
        </MenuItem>
        {/* Une seule entrée : l'espace admin a ses propres onglets (vue d'ensemble, modération, admins). */}
        {isAdmin && (
          <MenuItem className="profilMenuItem" onClick={() => go(role === "superadmin" ? ROUTES.adminDashboard : ROUTES.adminModeration)}>
            <span className="profilMenuIcon"><AdminPanelSettingsOutlined fontSize="small" /></span>
            Espace admin
          </MenuItem>
        )}
        <Divider className="profilMenuDivider" />
        <MenuItem
          className="profilMenuItem danger"
          onClick={() => {
            handleClose();
            navigate("/");
            auth?.logout();
          }}
        >
          <span className="profilMenuIcon"><LogoutRounded fontSize="small" /></span>
          Déconnexion
        </MenuItem>
      </Menu>
    </div>
  );
};

export default ProfileMenu;
