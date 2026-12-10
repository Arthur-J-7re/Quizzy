import { useState, useEffect, useContext, useRef } from "react";
import { useParams } from "react-router-dom";
import { useSocket } from "../../../context/socketContext";
import { AuthContext } from "../../../context/authentContext";
import { Button, TextField } from "@mui/material";
import LoginRounded from "@mui/icons-material/LoginRounded";
import { defaultAvatar } from "shared-types";
import { Avatar } from "../../../component/Avatar/Avatar";
import { AvatarEditor } from "../../../component/Avatar/AvatarEditor";
import { getMyAvatar, setMyAvatar, useMyAvatar } from "../../../component/Avatar/avatarStore";
import Room from "./Room";
//import { Clock } from "../../../component/Clock/Clock";
import { UsernameContext } from "../../../context/usernameContext";
import "./Room.css";
import { RoomLogo } from "./RoomLogo";
import { roomTokenKey, roomUsernameKey } from "../../../tools/roomStorage";
import { toast } from "../../../fx/toast";
import { useHotkey } from "../../../fx/hooks";



export default function RoomHub (){
    const {room_id} = useParams();
    const socket = useSocket();
    const auth = useContext(AuthContext);
    const uncontext = useContext(UsernameContext);
    const initialName = auth?.user
        ? auth.user.Username
        : (room_id ? localStorage.getItem(roomUsernameKey(room_id)) ?? "" : "");
    const [name, setName] = useState(initialName);
    // Figé au montage : sert uniquement à savoir si CE pseudo est déjà
    // enregistré dans le salon pour tenter une reconnexion automatique. Ne
    // doit pas suivre les frappes du joueur dans le champ "Choisissez votre
    // nom", sinon taper le pseudo de quelqu'un d'autre déclencherait une
    // tentative de reconnexion avant même d'avoir cliqué sur "Rejoindre".
    const [savedName] = useState(initialName);
    const [inGame, setInGame] = useState(false);
    const triedAutoConnect = useRef(false);
    const [password, setPassword] = useState("");
    const [roomName,setRoomName] = useState("");
    const [roomPrivate, setRoomPrivate] = useState(false);
    const [roomInfo, setRoomInfo] = useState<any>();
    // Distingue "pas encore connecté" de "salon inexistant" : sans ça, une
    // connexion socket qui échoue (CORS, tunnel down, réseau) affiche le même
    // message trompeur "Il n'y a pas de salon avec cette id".
    const [connected, setConnected] = useState(socket?.connected ?? false);
    const [connectError, setConnectError] = useState<string | null>(null);

    useEffect(() => {
        if (!socket) return;
        // Le socket peut s'être connecté avant que cet écouteur existe : sans ça, la page
        // restait sur « Connexion au serveur… » jusqu'au rechargement.
        if (socket.connected) setConnected(true);
        socket.emit("infoRoom", room_id)
        const onConnect = () => {
            setConnected(true);
            setConnectError(null);
        };
        const onDisconnect = () => setConnected(false);
        const onConnectError = (err: Error) => {
            console.error("socket connect_error :", err.message);
            setConnectError(err.message);
        };
        const onInfoRoom = (data: { name: string; isPrivate: boolean }) => {
            console.log("infoRoom : ", data);
            setRoomInfo(data);
            setRoomName(data.name);
            setRoomPrivate(data.isPrivate);
        };
        const onConnexion = (data: { success: boolean; resumeToken?: string; message?: string }) => {
            if (data.success){
                if (room_id && data.resumeToken){
                    localStorage.setItem(roomTokenKey(room_id), data.resumeToken);
                }
                console.log("on set le ingame");
                setInGame(true)
            } else {
                toast.error(data.message ?? "Connexion au salon impossible.")
            }
        };
        socket.on("connect", onConnect);
        socket.on("disconnect", onDisconnect);
        socket.on("connect_error", onConnectError);
        socket.on("infoRoom", onInfoRoom);
        socket.on("connexion", onConnexion);
        return () => {
            // Le socket survit à la page (partagé par tout /jouer) : on retire
            // nos écouteurs et on sort du salon côté serveur, sinon on restait
            // abonné à sa partie en allant ailleurs.
            socket.off("connect", onConnect);
            socket.off("disconnect", onDisconnect);
            socket.off("connect_error", onConnectError);
            socket.off("infoRoom", onInfoRoom);
            socket.off("connexion", onConnexion);
            socket.emit("leaveRoom");
        };
    },[socket]);

    useEffect(()=>{
        // Une seule tentative : le serveur ignore en silence une reprise sans
        // preuve valable, et inGame passe à true via "connexion" si elle réussit.
        if (!roomInfo || !savedName || !room_id || triedAutoConnect.current) return;
        const resumeToken = localStorage.getItem(roomTokenKey(room_id));
        if (!resumeToken && !auth?.user) return;
        triedAutoConnect.current = true;
        socket?.emit("autoConnect", ({username : savedName, room_id, resumeToken}))
    },[roomInfo])

    console.log("roomHub montée");

    const myAvatar = useMyAvatar();
    const joinRef = useRef<() => void>(() => {});

    // Entrée = « C'est parti ! » partout sur la page. Le submit natif du
    // formulaire ne part que si le focus est dans un champ : un compte
    // connecté (pas de champ pseudo) ou un clic dans l'éditeur d'avatar
    // laissait la touche sans effet, ou recliquait le dernier bouton touché.
    useHotkey(
        "Enter",
        // Ignoré dans un champ : le formulaire s'en charge déjà (pas de double envoi).
        (e) => {
            e.preventDefault();
            joinRef.current();
        },
        { enabled: connected && Boolean(roomName) && !inGame },
    );

    const joinRoom = () => {
        if (!name.trim()) {
            toast.warning("Choisis un pseudo pour entrer dans le salon.");
            return;
        }
        if (!auth?.user && room_id && name){
            localStorage.setItem(roomUsernameKey(room_id), name);
        }
        if (socket){
            socket.emit("tryConnect", ({
                room_id: room_id,
                player : name.trim(),
                password: password,
                // null = avatar par défaut dérivé du pseudo (identique chez tout le monde).
                avatar: getMyAvatar(),
                resumeToken: room_id ? localStorage.getItem(roomTokenKey(room_id)) : null,
            }))
        }
    }
    joinRef.current = joinRoom;
    useEffect(()=>{
        if (uncontext){
            uncontext.setName(name);
        }
    },[name])

    if (!room_id){
        return (<div className="roomMissingPage">Cette page n'existe pas</div>)
    }

    if (connectError){
        return (<div className="roomMissingPage">Erreur de connexion au serveur : {connectError}</div>)
    }

    if (socket && connected){
        if (roomName){
            if (!inGame) {
                return (
                    <div className="roomPage roomJoinPage">
                        <RoomLogo />
                        <form
                            className="roomJoinCard"
                            onSubmit={(e) => {
                                e.preventDefault();
                                joinRoom();
                            }}
                        >
                            <header className="roomJoinHeader">
                                <span className="roomJoinKicker">{roomInfo?.isCreator ? "Ton salon est prêt" : "Tu es invité·e dans"}</span>
                                <h1>{roomName}</h1>
                            </header>
                            <div className="roomJoinBody">
                                <section className="roomJoinAvatar">
                                    <h2>Ton avatar</h2>
                                    <AvatarEditor
                                        value={myAvatar ?? defaultAvatar(name)}
                                        onChange={setMyAvatar}
                                        name={name}
                                        compact
                                    />
                                </section>
                                <section className="roomJoinForm">
                                    <div className="roomJoinIdentity">
                                        <Avatar config={myAvatar} name={name} size={56} bounce />
                                        <div>
                                            <span className="roomJoinIdentityLabel">Tu joues en tant que</span>
                                            <strong>{name.trim() || "…"}</strong>
                                        </div>
                                    </div>
                                    {auth?.user ? (
                                        <p className="roomJoinName">Pseudo de ton compte : <strong>{auth.user?.Username}</strong></p>
                                    ) : (
                                        <TextField
                                            type="text"
                                            label="Ton pseudo"
                                            value={name}
                                            autoFocus
                                            autoComplete="off"
                                            inputProps={{ maxLength: 30 }}
                                            onChange={(e) => setName(e.target.value)}
                                        />
                                    )}
                                    {roomPrivate && !roomInfo?.isCreator && !roomInfo?.isInvited && (
                                        <TextField
                                            type="password"
                                            label="Mot de passe du salon"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                        />
                                    )}
                                    <Button type="submit" className="roomJoinButton fxPulse" disabled={!name.trim()} data-sfx="off">
                                        <LoginRounded fontSize="small" /> C'est parti !
                                        <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Entrée</kbd></span>
                                    </Button>
                                </section>
                            </div>
                        </form>
                    </div>
                )
            } else {
                return (<Room roomInfo={roomInfo} Username={name}></Room>)
            }
        } else {
            return (<div className="roomMissingPage">Il n'y a pas de salon avec cette id</div>)
        }
    } else {
        return (<div className="roomMissingPage">Connexion au serveur…</div>)
    }

}