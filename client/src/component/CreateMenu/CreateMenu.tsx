import React, { useState } from "react";
import { Menu, MenuItem, Button } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { useContext } from "react";
import { AuthContext } from "../../context/authentContext";
import "./CreateMenu.css";

import AddRounded from "@mui/icons-material/AddRounded";
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded";
import QuizOutlined from "@mui/icons-material/QuizOutlined";
import LocalOfferOutlined from "@mui/icons-material/LocalOfferOutlined";
import LiveTvOutlined from "@mui/icons-material/LiveTvOutlined";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import { ROUTES } from "../../routes";
const CreateMenu = () => {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);
  const auth = useContext(AuthContext);
  const navigate = useNavigate();

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleNavigate = (path: string) => {
    handleClose();
    navigate(auth?.user ? path : ROUTES.login);
  };

  return (
    <div className="createMenuContainer">
      <Button
        className="bannerButton outline createMenuButton"
        onClick={handleClick}
        startIcon={<AddRounded />}
        endIcon={<ExpandMoreRounded className={`arrow ${open ? 'open' : ''}`} />}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="bannerButtonText">Créer</span>
      </Button>

      <Menu 
        className="createMenu"
        anchorEl={anchorEl} 
        open={open} 
        onClose={handleClose}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'right',
        }}
        transformOrigin={{
          vertical: 'top',
          horizontal: 'right',
        }}
        PaperProps={{
          elevation: 0,
          sx: {
            overflow: 'visible',
            filter: 'drop-shadow(0px 4px 20px rgba(0,0,0,0.12))',
            mt: 1.5,
            borderRadius: '12px',
            minWidth: '220px',
            '& .MuiList-root': {
              padding: '8px',
            },
          },
        }}
      >
        <MenuItem 
          className="createMenuItem" 
          onClick={() => handleNavigate(ROUTES.questionNew)}
        >
          <span className="menuItemIcon"><HelpOutlineRounded fontSize="small" /></span>
          <span className="menuItemText">Créer une Question</span>
        </MenuItem>
        <MenuItem
          className="createMenuItem"
          onClick={() => handleNavigate(ROUTES.quizzNew())}
        >
          <span className="menuItemIcon"><QuizOutlined fontSize="small" /></span>
          <span className="menuItemText">Créer un Quizz</span>
        </MenuItem>
        <MenuItem
          className="createMenuItem" 
          onClick={() => handleNavigate(ROUTES.themeNew)}
        >
          <span className="menuItemIcon"><LocalOfferOutlined fontSize="small" /></span>
          <span className="menuItemText">Créer un Thème</span>
        </MenuItem>
        <MenuItem
          className="createMenuItem"
          onClick={() => handleNavigate(ROUTES.emissionNew)}
        >
          <span className="menuItemIcon"><LiveTvOutlined fontSize="small" /></span>
          <span className="menuItemText">Créer une Émission</span>
        </MenuItem>
      </Menu>
    </div>
  );
};

export default CreateMenu;