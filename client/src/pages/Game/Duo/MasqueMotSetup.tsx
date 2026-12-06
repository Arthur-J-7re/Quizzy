import { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@mui/material";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import {
    DEFAULT_MASQUE_MOT_SETTINGS, MASQUE_MOT_GUESS_OPTIONS, MASQUE_MOT_MASK_OPTIONS, MASQUE_MOT_ROUNDS, masqueMotEmission,
    type MasqueMotSettings,
} from "shared-types";
import { useSocket } from "../../../context/socketContext";
import { AuthContext } from "../../../context/authentContext";
import { Segmented, Stepper } from "../../../component/CreateRoom/CreateRoom";
import { toast } from "../../../fx/toast";
import { play } from "../../../fx/sound";
import { ROUTES } from "../../../routes";
import "../../../component/CreateRoom/createRoom.css";
import "../../CommonCss.css";
import "./Duo.css";

const timeLabel = (ms: number | null) => (ms === null ? "Sans limite" : `${ms / 1000} s`);
const timeOptions = (list: (number | null)[]) => list.map((ms) => ({ value: String(ms), label: timeLabel(ms) }));
const parseTime = (v: string) => (v === "null" ? null : Number(v));

/** Réglages du Masque-mot, puis salon à 2 places à partager avec un ami. */
export function MasqueMotSetup() {
    const navigate = useNavigate();
    const socket = useSocket();
    const auth = useContext(AuthContext);
    const [settings, setSettings] = useState<MasqueMotSettings>(DEFAULT_MASQUE_MOT_SETTINGS);
    const [creating, setCreating] = useState(false);
    const set = (patch: Partial<MasqueMotSettings>) => setSettings((s) => ({ ...s, ...patch }));

    useEffect(() => {
        if (!socket) return;
        const onCreated = (data: { success: boolean; roomId?: string; message?: string }) => {
            setCreating(false);
            if (!data?.success || !data.roomId) {
                toast.error(data?.message ?? "La création du salon a échoué.");
                return;
            }
            play("go");
            navigate(ROUTES.room(data.roomId));
        };
        socket.on("roomCreated", onCreated);
        return () => { socket.off("roomCreated", onCreated); };
    }, [socket, navigate]);

    const create = () => {
        if (!socket || creating) return;
        setCreating(true);
        socket.emit("createRoom", {
            name: "Masque-mot",
            isPrivate: false,
            creator: auth?.user?.Username ?? "",
            password: "",
            withPresentator: false,
            withRef: false,
            numberOfParticipantMax: 2,
            emission: masqueMotEmission(settings),
        });
        // Pas de réponse du serveur (déconnexion) : on ne laisse pas le bouton bloqué.
        window.setTimeout(() => setCreating(false), 5000);
    };

    return (
        <div className="homeContainer duoSetup">
            <div className="hero-section">
                <h1 className="hero-title"><VisibilityOffOutlined fontSize="inherit" /> Masque-mot</h1>
                <p className="hero-subtitle">L'un cache des mots de la question, l'autre devine. Moins il en reste, plus vous marquez.</p>
            </div>

            <div className="duoMmSettings">
                <Stepper label="Manches" hint="les rôles s'inversent à chaque manche" value={settings.rounds}
                    min={MASQUE_MOT_ROUNDS.min} max={MASQUE_MOT_ROUNDS.max} onChange={(rounds) => set({ rounds })} />
                <div className="duoMmRow">
                    <span>Temps pour cacher les mots</span>
                    <Segmented value={String(settings.maskMs)} onChange={(v) => set({ maskMs: parseTime(v) })} options={timeOptions(MASQUE_MOT_MASK_OPTIONS)} />
                </div>
                <div className="duoMmRow">
                    <span>Temps pour répondre</span>
                    <Segmented value={String(settings.guessMs)} onChange={(v) => set({ guessMs: parseTime(v) })} options={timeOptions(MASQUE_MOT_GUESS_OPTIONS)} />
                </div>
                <div className="duoMmRow">
                    <span>Afficher le thème de la question</span>
                    <Segmented value={settings.showTheme ? "oui" : "non"} onChange={(v) => set({ showTheme: v === "oui" })}
                        options={[{ value: "non", label: "Non" }, { value: "oui", label: "Oui" }]} />
                </div>
            </div>

            <div className="duoGo">
                <Button variant="contained" className="primary-button" onClick={create} disabled={creating}>
                    Créer le salon
                </Button>
            </div>
        </div>
    );
}
