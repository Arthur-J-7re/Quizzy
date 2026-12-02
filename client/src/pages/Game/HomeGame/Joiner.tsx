import { Button, TextField } from "@mui/material";
import { Banner } from "../../../component/Banner/Banner"

import { useNavigate } from "react-router-dom"
import "../../CommonCss.css";
import "../../Home/Home.css"
import { useState } from "react";


import VpnKeyOutlined from "@mui/icons-material/VpnKeyOutlined";
export function Joiner () {
    const navigate = useNavigate();
    const [room_id, setRoom_Id] = useState("")
    return (
    <div className="homeContainer">
        <Banner></Banner>

        <div className="hero-section">
            <h1 className="hero-title">Rejoindre un salon</h1>
            <p className="hero-subtitle">Entre le code partagé par l'hôte pour rejoindre la partie.</p>
        </div>

        <div className="cards-container single-card-container">
            <form
                className="feature-card play-card"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (room_id.trim()) navigate(`/play/room/${room_id.trim()}`);
                }}
            >
                <div className="card-icon"><VpnKeyOutlined fontSize="inherit" /></div>
                <TextField
                    className="roomIdInput"
                    label="Code du salon"
                    value={room_id}
                    onChange={(e) => {setRoom_Id(e.target.value)}}
                    autoFocus
                    autoComplete="off"
                    fullWidth
                />
                <div className="card-actions">
                    <Button
                        variant="contained"
                        className="card-button secondary-button"
                        type="submit"
                        disabled={!room_id.trim()}
                    >
                        Rejoindre le salon
                        <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Entrée</kbd></span>
                    </Button>
                </div>
            </form>
        </div>
    </div>
)
}
