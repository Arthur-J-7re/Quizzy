import { useContext, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Button } from "@mui/material";
import {
    DUEL_KINDS, DUEL_KIND_LABEL, DUEL_SUGGEST_FRIEND_MS, DUEL_VARIANTS, MATCH_ACTIONS, MATCH_EVENTS, duelEmission,
    type DuelFormat, type DuelKind,
} from "shared-types";
import { useSocket } from "../../../context/socketContext";
import { AuthContext } from "../../../context/authentContext";
import { MODE_ART } from "../../../component/GameUI/ModeArt";
import { Segmented } from "../../../component/CreateRoom/Controls";
import { toast } from "../../../fx/toast";
import { useHotkey } from "../../../fx/hooks";
import { play } from "../../../fx/sound";
import { ROUTES } from "../../../routes";
import "../../../component/CreateRoom/createRoom.css";
import "../../CommonCss.css";
import "./Duo.css";

const ART: Record<DuelKind, string> = { POINTS: "Points", BR: "BR", CHRONO: "Timer" };
const UNIT: Record<DuelKind, string> = { POINTS: "questions", BR: "vies", CHRONO: "secondes chacun" };
const RULE: Record<DuelKind, string> = {
    POINTS: "Le plus de points gagne.",
    BR: "Une erreur = une vie en moins.",
    CHRONO: "Bonne réponse : la main passe.",
};

/** État transmis par le salon quand l'adversaire n'a pas confirmé : la recherche continue côté serveur. */
interface SetupState { format?: DuelFormat; ranked?: boolean; searching?: boolean; message?: string }

const clock = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Choix d'un duel, puis recherche d'un adversaire (`hasard`) ou création du salon (`ami`). */
export function DuelSetup() {
    const { opponent } = useParams();
    const random = opponent === "hasard";
    const navigate = useNavigate();
    const socket = useSocket();
    const auth = useContext(AuthContext);
    const state = (useLocation().state ?? {}) as SetupState;

    const [kind, setKind] = useState<DuelKind>(state.format?.kind ?? "POINTS");
    const [variants, setVariants] = useState<Record<DuelKind, number>>({
        POINTS: 20, BR: 3, CHRONO: 90,
        ...(state.format ? { [state.format.kind]: state.format.variant } : {}),
    });
    const [ranked, setRanked] = useState(state.ranked ?? Boolean(auth?.user));
    const [searchingSince, setSearchingSince] = useState<number | null>(state.searching ? Date.now() : null);
    const [now, setNow] = useState(Date.now());
    const [creating, setCreating] = useState(false);
    const format: DuelFormat = { kind, variant: variants[kind] };
    const searchingRef = useRef(false);
    searchingRef.current = searchingSince !== null;

    useEffect(() => {
        if (state.message) toast.info(state.message);
    }, [state.message]);

    useEffect(() => {
        if (!socket) return;
        const onSearching = (data: { since: number }) => setSearchingSince((s) => s ?? data.since);
        const onMatched = (data: { roomId: string }) => {
            play("go");
            setSearchingSince(null);
            navigate(ROUTES.room(data.roomId));
        };
        const onError = (data: { message: string }) => {
            setSearchingSince(null);
            toast.error(data.message);
        };
        const onCreated = (data: { success: boolean; roomId?: string; message?: string }) => {
            setCreating(false);
            if (!data?.success || !data.roomId) {
                toast.error(data?.message ?? "La création du duel a échoué.");
                return;
            }
            play("go");
            navigate(ROUTES.room(data.roomId));
        };
        socket.on(MATCH_EVENTS.searching, onSearching);
        socket.on(MATCH_EVENTS.matched, onMatched);
        socket.on(MATCH_EVENTS.searchError, onError);
        socket.on("roomCreated", onCreated);
        return () => {
            socket.off(MATCH_EVENTS.searching, onSearching);
            socket.off(MATCH_EVENTS.matched, onMatched);
            socket.off(MATCH_EVENTS.searchError, onError);
            socket.off("roomCreated", onCreated);
            // Page quittée en pleine recherche : on sort de la file.
            if (searchingRef.current) socket.emit(MATCH_ACTIONS.cancel);
        };
    }, [socket, navigate]);

    useEffect(() => {
        if (searchingSince === null) return;
        const id = window.setInterval(() => setNow(Date.now()), 500);
        return () => window.clearInterval(id);
    }, [searchingSince]);

    const search = () => {
        if (!socket) return;
        socket.emit(MATCH_ACTIONS.search, { format, ranked: ranked && Boolean(auth?.user) });
        setSearchingSince(Date.now());
        setNow(Date.now());
    };

    const cancel = () => {
        socket?.emit(MATCH_ACTIONS.cancel);
        setSearchingSince(null);
    };

    const createFriendDuel = () => {
        if (!socket || creating) return;
        setCreating(true);
        socket.emit("createRoom", {
            name: `Duel · ${DUEL_KIND_LABEL[kind]} ${format.variant}`,
            isPrivate: false,
            creator: auth?.user?.Username ?? "",
            password: "",
            withPresentator: false,
            withRef: false,
            numberOfParticipantMax: 2,
            emission: duelEmission(format),
            // Rien ne compte pour les succès dans un duel entre amis.
            friendDuel: true,
        });
        // Pas de réponse du serveur (déconnexion) : on ne laisse pas le bouton bloqué.
        window.setTimeout(() => setCreating(false), 5000);
    };

    useHotkey("Escape", () => cancel(), { enabled: searchingSince !== null });

    if (searchingSince !== null) {
        const waited = now - searchingSince;
        return (
            <div className="homeContainer duoSetup">
                <div className="duoWait">
                    <div className="duoSpinner" aria-hidden />
                    <h1 className="duoWaitTitle">Recherche d'un adversaire…</h1>
                    <p className="duoWaitInfo">{DUEL_KIND_LABEL[kind]} · {format.variant} {UNIT[kind]} · {ranked && auth?.user ? "classé" : "libre"} · {clock(waited)}</p>
                    <Button variant="outlined" onClick={cancel}>Annuler <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Échap</kbd></span></Button>
                    {waited >= DUEL_SUGGEST_FRIEND_MS && (
                        <p className="duoWaitHint">
                            Personne pour l'instant ? <Link to={ROUTES.playDuel("ami")} state={{ format }}>Invite plutôt un ami</Link>
                        </p>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="homeContainer duoSetup">
            <div className="hero-section">
                <h1 className="hero-title">Quel duel ?</h1>
                <p className="hero-subtitle">
                    {random ? "Tu affronteras un joueur qui a choisi exactement le même." : "Crée le duel, puis envoie le code à ton ami."}
                </p>
            </div>

            <div className="duoKinds" role="radiogroup">
                {DUEL_KINDS.map((k) => {
                    const Art = MODE_ART[ART[k]];
                    return (
                        <div key={k} role="radio" aria-checked={kind === k} tabIndex={0}
                            className={`duoKind${kind === k ? " active" : ""}`}
                            onClick={() => setKind(k)}
                            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setKind(k); }}>
                            <span className="duoArt">{Art && <Art />}</span>
                            <h2>{DUEL_KIND_LABEL[k]}</h2>
                            <p>{RULE[k]}</p>
                            <Segmented
                                value={String(variants[k])}
                                onChange={(v) => { setKind(k); setVariants((prev) => ({ ...prev, [k]: Number(v) })); }}
                                options={DUEL_VARIANTS[k].map((v) => ({ value: String(v), label: String(v) }))}
                            />
                            <span className="duoUnit">{UNIT[k]}</span>
                        </div>
                    );
                })}
            </div>

            <div className="duoGo">
                {random && (auth?.user ? (
                    <Segmented
                        value={ranked ? "classé" : "libre"}
                        onChange={(v) => setRanked(v === "classé")}
                        options={[{ value: "classé", label: "Classé (Elo)" }, { value: "libre", label: "Libre" }]}
                    />
                ) : (
                    <p className="duoWaitHint">Partie libre. <Link to={ROUTES.login}>Connecte-toi</Link> pour jouer en classé.</p>
                ))}
                {random ? (
                    <Button variant="contained" className="primary-button" onClick={search}>
                        Chercher un adversaire · {DUEL_KIND_LABEL[kind]} {format.variant}
                    </Button>
                ) : (
                    <Button variant="contained" className="primary-button" onClick={createFriendDuel} disabled={creating}>
                        Créer le duel · {DUEL_KIND_LABEL[kind]} {format.variant}
                    </Button>
                )}
            </div>
        </div>
    );
}
