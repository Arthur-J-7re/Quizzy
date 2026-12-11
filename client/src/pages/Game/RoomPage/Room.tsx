import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate, useParams } from "react-router-dom";
import RoomLink from "../../../tools/RoomLink";
import { useSocket } from "../../../context/socketContext";
import { Button, MenuItem, Select, TextField } from "@mui/material";
import { tryRequest } from "../../../tools/requestScheme";
import QuestionReceiver from "../../../component/GameQuestionAnswer/Mode/QuestionReceiver";
import GridBoard from "../../../component/Grid/GridBoard";
import PickBanBoard from "../../../component/PickBan/PickBanBoard";
import ListBoard from "../../../component/List/ListBoard";
import TimerBoard from "../../../component/Timer/TimerBoard";
import DuelBoard from "../../../component/Duel/DuelBoard";
import NinePointsBoard from "../../../component/NinePoints/NinePointsBoard";
import JokerBoard from "../../../component/Joker/JokerBoard";
import { AVATAR_ACTIONS, MATCH_ACTIONS, MATCH_EVENTS, DUEL_KIND_LABEL, type DuelFormat, type DuelResult, type DuelRoomInfo, RULES_ACTIONS, JOKER_EVENTS, NINE_POINTS_EVENTS, defaultAvatar, type AvatarConfig, type JokerState, type NinePointsQuestionPayload, type NinePointsState } from "shared-types";
import PointsBoard from "../../../component/Points/PointsBoard";
import BrBoard from "../../../component/BR/BrBoard";
import MasqueMotBoard, { MasqueMotEnd } from "../../../component/MasqueMot/MasqueMotBoard";
import PhareOuestBoard from "../../../component/PhareOuest/PhareOuestBoard";
import CinqEtagesBoard from "../../../component/CinqEtages/CinqEtagesBoard";
import ConqueteBoard from "../../../component/Conquete/ConqueteBoard";
import { PhareOuestEnd } from "../../../component/PhareOuest/PhareOuestEnd";
import { EMISSION_TIEBREAK_EVENTS, type TieBreakState, MASQUE_MOT_EVENTS, type MasqueMotFinished, HOST_IDS, PHARE_OUEST_EVENTS, type PhareOuestFinished } from "shared-types";
import "../../Emission/emission.css";
import "./Room.css";
import { RoomLogo } from "./RoomLogo";
import { FriendsBubble } from "../../../component/Friends/FriendsBubble";
import { finalRankingLabel } from "../../../tools/finalRankingLabel";
import { AnimatePresence, motion } from "framer-motion";
import { GameFx } from "../../../fx/GameFx";
import { SoundToggle } from "../../../fx/SoundToggle";
import { useHotkey } from "../../../fx/hooks";
import { play } from "../../../fx/sound";
import FinalRanking from "../../../component/FinalRanking/FinalRanking";
import { GamePlayersProvider, PlayerTag, type GamePlayersValue } from "../../../component/GameUI/gamePlayers";
import { PlayersArena } from "../../../component/GameUI/PlayersArena";
import StepTimeline from "../../../component/GameUI/StepTimeline";
import { BodyPortal } from "../../../fx/BodyPortal";
import { HostRules } from "../../../component/Host/HostRules";
import { pickHostId } from "../../../component/Host/hosts";
import { hasRules } from "../../../component/Host/hostLines";
import { confirmDialog, toast } from "../../../fx/toast";
import { Avatar } from "../../../component/Avatar/Avatar";
import { AvatarEditor } from "../../../component/Avatar/AvatarEditor";
import { setMyAvatar } from "../../../component/Avatar/avatarStore";
import { Dialog } from "@mui/material";
import EditRounded from "@mui/icons-material/EditRounded";
import WorkspacePremiumRounded from "@mui/icons-material/WorkspacePremiumRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import LiveTvRounded from "@mui/icons-material/LiveTvRounded";
import RestartAltRounded from "@mui/icons-material/RestartAltRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import GroupsRounded from "@mui/icons-material/GroupsRounded";
import CampaignRounded from "@mui/icons-material/CampaignRounded";
import GavelRounded from "@mui/icons-material/GavelRounded";

import { ROUTES } from "../../../routes";
import { LobbyTeams, TeamSetupBar } from "../../../component/Teams/LobbyTeams";
import { TeamDraftProvider } from "../../../component/Teams/teamDraft";
import { ROOM_IDLE_ACTIONS, ROOM_IDLE_EVENTS, teamStepError, type LobbyTeams as LobbyTeamsState } from "shared-types";
interface PlayerInfo {
    name: string;
    role: string;
    connected: boolean;
    score: number;
    /** Thèmes assignés à ce joueur, par index d'étape "dynamique". */
    themes: Record<number, { theme_id: number; title: string }>;
    eliminated: boolean;
    teamId: string | null;
    avatar?: AvatarConfig | null;
}

interface TeamInfo {
    id: string;
    name: string;
    color?: string;
    members: string[];
    score: number;
}

interface ThemeOption {
    theme_id: number;
    title: string;
    questions: number[];
}

export default function Room ({roomInfo, Username} : {roomInfo : any, Username : string}){

    const {room_id} = useParams();
    const socket = useSocket();
    const username = Username;

    const [roomName,setRoomName] = useState(roomInfo.name);
    const [players, setPlayers] = useState<Record<string, PlayerInfo>>(roomInfo.player ?? {});
    const [room, setRoom] = useState({room_id:room_id ?? "", name: roomInfo.name, emission: roomInfo.emission, numberOfParticipantMax: roomInfo.numberOfParticipantMax, withPresentator: Boolean(roomInfo.withPresentator), withRef: Boolean(roomInfo.withRef) });
    const [isCreator, setIsCreator] = useState(false);
    // Envoyé par le serveur à l'hôte seul (salon privé) : absent des diffusions, on garde la dernière valeur reçue.
    const [roomPassword, setRoomPassword] = useState<string | undefined>(undefined);
    const [inGame, setInGame] = useState(false)
    const [mode, setMode] = useState<string | null>(roomInfo?.mode ?? null)
    // Un animateur explique les règles (entre le clic sur « Commencer » et le lancement).
    const [rulesActive, setRulesActive] = useState(false);
    const [availableThemes, setAvailableThemes] = useState<ThemeOption[]>([]);
    // Clé = `${stepIndex}:${username}` : une étape dynamique peut avoir besoin
    // d'un thème différent du même joueur qu'une autre étape dynamique.
    const [themeChoice, setThemeChoice] = useState<Record<string, number | "">>({});
    const [lobbyError, setLobbyError] = useState("");
    const [stepProgress, setStepProgress] = useState({ currentStep: 0, totalSteps: 1 });
    const [stepBanner, setStepBanner] = useState<{ ranking: any[]; nextStepIndex: number; nextStepName: string; nextStepMode: string; eliminated?: string[] } | null>(null);
    const [emissionFinished, setEmissionFinished] = useState<{ ranking: any[] } | null>(null);
    // Masque-mot : son propre écran de fin remplace le podium (jeu coopératif à deux).
    const [masqueMotEnd, setMasqueMotEnd] = useState<MasqueMotFinished | { message: string } | null>(null);
    const [phareOuestEnd, setPhareOuestEnd] = useState<PhareOuestFinished | null>(null);
    const [tieBreak, setTieBreak] = useState<TieBreakState | null>(null);
    const [tieChoice, setTieChoice] = useState<string[]>([]);
    // Verrouille Valider et Entrée après l'envoi ; un refus serveur (emission:error) ou un nouvel écran de départage le libère.
    const [tieSent, setTieSent] = useState(false);
    const [bonusMalus, setBonusMalus] = useState<{ ranking: { name: string; score: number }[] } | null>(null);
    const [bonusAdjustments, setBonusAdjustments] = useState<Record<string, number>>({});
    const [teams, setTeams] = useState<TeamInfo[]>(roomInfo.teams ?? []);
    const [lobbyTeams, setLobbyTeams] = useState<LobbyTeamsState>(roomInfo.lobbyTeams ?? { count: 0, assignments: {} });

    const player = useMemo(() => Object.keys(players), [players]);
    // Avatars déjà vus pendant la session : un joueur parti (ou absent d'un
    // infoRoom partiel) garde le sien dans les classements, au lieu de
    // retomber sur l'avatar par défaut alors que l'arène affichait le bon.
    const knownAvatars = useRef<Record<string, AvatarConfig>>({});
    // Équipes déjà vues : une fois dissoutes, le récap d'étape et la frise affichaient leurs ids bruts (« team-3 »).
    const knownTeams = useRef<Record<string, TeamInfo>>({});
    for (const [name, info] of Object.entries(players)) {
        if (info?.avatar) knownAvatars.current[name] = info.avatar;
    }
    // Petit « ding » à chaque arrivée dans le lobby (pas au premier affichage).
    const playerCount = useRef(player.length);
    useEffect(() => {
        if (player.length > playerCount.current) play("join");
        playerCount.current = player.length;
    }, [player.length]);
    // Étapes Grid/Timer "dynamiques" (thème par joueur) du déroulé : chacune a
    // besoin de son propre panneau d'assignation dans le lobby, puisqu'un même
    // joueur peut avoir un thème différent d'une étape dynamique à l'autre.
    const dynamicSteps = useMemo(
        () => (room.emission?.steps ?? [])
            .map((s: any, index: number) => ({ ...s, index }))
            .filter((s: any) => s.dynamicThemeStep),
        [room.emission?.steps]
    );
    // Le créateur du salon devient présentateur : il ne joue pas, juge les
    // réponses Timer, et valide le bonus/malus de fin d'épreuve.
    const isPresentator = isCreator && room.withPresentator;
    // Le créateur du salon devient arbitre : il ne joue pas non plus, et peut
    // corriger le verdict d'une réponse libre pendant la pause qui suit
    // chaque résolution (List/Grid/PickBan/Points/BR — pas Timer).
    const isReferee = isCreator && room.withRef;
    // Un présentateur ne joue aucune étape : lui réclamer un thème (dynamique)
    // bloquait le lancement indéfiniment, puisqu'il n'en reçoit jamais.
    const isPlayerPresentator = (name: string) => players[name]?.role === "creator" && room.withPresentator;
    // En mode équipe, les classements (Timer/Pick&Ban) sont keyed par id
    // d'équipe ("team-1") : sans résolution, les récaps affichaient cet id
    // brut au lieu du nom lisible ("Duo 1").
    const displayName = (name: string) => (teams.find((t) => t.id === name) ?? knownTeams.current[name])?.name ?? name;

    // Une étape LIST peut tourner sur le moteur « 9 points gagnants » (quizz
    // NINE_POINTS, choisi côté serveur) : son premier état suffit à basculer
    // de plateau ; tout nouveau lancement d'étape repart sur ListBoard. Le
    // plateau se monte APRÈS ce premier état (et la 1re question) : on les
    // garde ici pour les lui transmettre, sinon la question 1 est perdue.
    const [ninePointsActive, setNinePointsActive] = useState(false);
    const ninePointsLast = useRef<{ state: NinePointsState | null; question: NinePointsQuestionPayload | null }>({ state: null, question: null });
    useEffect(() => {
        if (!socket) return;
        const onNinePoints = (state: NinePointsState) => {
            ninePointsLast.current.state = state;
            setNinePointsActive(true);
        };
        const onQuestion = (payload: NinePointsQuestionPayload) => {
            ninePointsLast.current.question = payload;
        };
        const onStart = () => {
            ninePointsLast.current = { state: null, question: null };
            setNinePointsActive(false);
        };
        socket.on(NINE_POINTS_EVENTS.state, onNinePoints);
        socket.on(NINE_POINTS_EVENTS.question, onQuestion);
        socket.on("Starting game", onStart);
        return () => {
            socket.off(NINE_POINTS_EVENTS.state, onNinePoints);
            socket.off(NINE_POINTS_EVENTS.question, onQuestion);
            socket.off("Starting game", onStart);
        };
    }, [socket]);

    // Même principe pour « Joker en folie » (quizz JOKER, choisi côté serveur).
    const [jokerActive, setJokerActive] = useState(false);
    const jokerLast = useRef<{ state: JokerState | null }>({ state: null });
    useEffect(() => {
        if (!socket) return;
        const onJoker = (state: JokerState) => {
            jokerLast.current.state = state;
            setJokerActive(true);
        };
        const onStart = () => {
            jokerLast.current = { state: null };
            setJokerActive(false);
        };
        socket.on(JOKER_EVENTS.state, onJoker);
        socket.on("Starting game", onStart);
        return () => {
            socket.off(JOKER_EVENTS.state, onJoker);
            socket.off("Starting game", onStart);
        };
    }, [socket]);

    // Filet générique : une erreur `<mode>:error` reçue après "Starting game"
    // mais avant tout état du moteur veut dire que la partie n'a jamais
    // démarré. Les plateaux, sans état, restaient sinon sur leur écran
    // d'attente pour toujours (l'erreur n'y était pas affichée).
    const [startFailure, setStartFailure] = useState<string | null>(null);
    // Duel au hasard (infoRoom.duel) : lobby « Prêt » sans chef, et résultat (Elo, forfait) en fin de partie.
    const [duel, setDuel] = useState<DuelRoomInfo | null>(null);
    const [duelResult, setDuelResult] = useState<DuelResult | null>(null);
    const navigate = useNavigate();

    // Salon inactif : le serveur prévient tout le salon, puis le ferme une minute plus tard.
    const idleToast = useRef<number | null>(null);
    useEffect(() => {
        if (!socket) return;
        const clear = () => {
            if (idleToast.current !== null) toast.dismiss(idleToast.current);
            idleToast.current = null;
        };
        const onWarning = ({ closesInMs }: { closesInMs: number }) => {
            clear();
            idleToast.current = toast.warning("Personne n'a joué depuis un moment : le salon se ferme dans 1 minute.", {
                title: "Salon inactif",
                duration: closesInMs,
                action: { label: "Je suis là", onClick: () => socket.emit(ROOM_IDLE_ACTIONS.stillHere) },
            });
        };
        const onClosed = () => {
            clear();
            toast.error("Le salon a été fermé faute d'activité.");
            navigate(ROUTES.play);
        };
        socket.on(ROOM_IDLE_EVENTS.warning, onWarning);
        socket.on(ROOM_IDLE_EVENTS.cleared, clear);
        socket.on(ROOM_IDLE_EVENTS.closed, onClosed);
        return () => {
            socket.off(ROOM_IDLE_EVENTS.warning, onWarning);
            socket.off(ROOM_IDLE_EVENTS.cleared, clear);
            socket.off(ROOM_IDLE_EVENTS.closed, onClosed);
        };
    }, [socket, navigate]);
    const engineAlive = useRef(false);
    useEffect(() => {
        if (!socket) return;
        const onAny = (event: string, payload?: { message?: string }) => {
            if (event === "Starting game") {
                engineAlive.current = false;
                setStartFailure(null);
            } else if (/:(state|memorize|question|draft|turn)$/.test(event)) {
                engineAlive.current = true;
                setStartFailure(null);
            } else if (event.endsWith(":error") && event !== "emission:error" && !engineAlive.current) {
                setStartFailure(payload?.message || "Le serveur a refusé de lancer la partie.");
            }
        };
        socket.onAny(onAny);
        return () => {
            socket.offAny(onAny);
        };
    }, [socket]);

    // Le serveur envoie l'état et la 1re question ~5 ms après « Starting game »,
    // sans attendre personne : le plateau, monté au rendu qui suit
    // `setInGame(true)`, branchait ses écouteurs trop tard et restait pour
    // toujours sur « La partie va commencer ». On garde donc les événements
    // reçus entre-temps, et on les rejoue une fois le plateau monté, aux seuls
    // écouteurs apparus depuis leur réception (GameFx, l'arène… les ont déjà eus).
    const pendingGameEvents = useRef<{ event: string; args: unknown[]; known: Set<unknown> }[] | null>(null);
    useEffect(() => {
        if (!socket) return;
        let expire: number | undefined;
        const onAny = (event: string, ...args: unknown[]) => {
            if (event === "Starting game") {
                pendingGameEvents.current = [];
                // Filet : si aucun plateau ne vient (inGame déjà vrai…), on n'accumule pas sans fin.
                window.clearTimeout(expire);
                expire = window.setTimeout(() => { pendingGameEvents.current = null; }, 5000);
                return;
            }
            // onAny passe avant les écouteurs : `known` = ceux qui vont recevoir l'événement.
            pendingGameEvents.current?.push({ event, args, known: new Set(socket.listeners(event)) });
        };
        socket.onAny(onAny);
        return () => {
            socket.offAny(onAny);
            window.clearTimeout(expire);
        };
    }, [socket]);
    // Les effets des enfants (le plateau et ses socket.on) passent avant celui-ci.
    useEffect(() => {
        const pending = pendingGameEvents.current;
        if (!inGame || !socket || !pending) return;
        pendingGameEvents.current = null;
        for (const { event, args, known } of pending) {
            for (const listener of socket.listeners(event)) {
                if (!known.has(listener)) listener(...args);
            }
        }
    }, [inGame, socket]);

    useEffect(() => {
        if (socket){
            socket.emit("infoRoom", room_id)
        }
        if (socket){
            socket.on("infoRoom", (data) => {
                setRoomName(data.name);
                setPlayers(data.player ?? {});
                // "ownerOfRoom" peut partir avant que ce composant n'écoute : le rôle fait foi.
                if (data.player?.[username]?.role === "creator") setIsCreator(true);
                if (data.password) setRoomPassword(data.password);
                setRoom({room_id:data.room_id, name:data.name, emission: data.emission, numberOfParticipantMax: data.numberOfParticipantMax, withPresentator: Boolean(data.withPresentator), withRef: Boolean(data.withRef)});
                setMode(data.mode ?? null);
                setStepProgress({ currentStep: data.currentStep ?? 0, totalSteps: data.totalSteps ?? 1 });
                setTeams(data.teams ?? []);
                for (const t of (data.teams ?? []) as TeamInfo[]) knownTeams.current[t.id] = t;
                setLobbyTeams(data.lobbyTeams ?? { count: 0, assignments: {} });
                setDuel(data.duel ?? null);
                if (data.started) setInGame(true);
            })
            socket.on("ownerOfRoom", () => {
                setIsCreator(true);
            })
            socket.on("aPlayerHasJoined", () => {
                // La liste des joueurs se met déjà à jour via "infoRoom",
                // rediffusé par le serveur à chaque arrivée : plus besoin
                // d'une alerte bloquante ici.
            })
            socket.on("Starting game", () => {
                setInGame(true);
                setStepBanner(null);
                // Revanche lancée pendant que ce joueur regardait encore le classement final.
                setEmissionFinished(null);
                setDuelResult(null);
            })
            socket.on("emission:error", ({ message }: { message: string }) => {
                toast.error(message);
                setTieSent(false);
                setLobbyError(message);
                setTimeout(() => setLobbyError(""), 5000);
            })
            // Une étape vient de se terminer : retour au lobby en attendant
            // que le MJ lance la suivante (le score cumulé est déjà à jour
            // côté serveur, infoRoom le reflète juste après).
            socket.on("emission:stepFinished", (data) => {
                setInGame(false);
                setStepBanner(data);
                setBonusMalus(null);
                setTieBreak(null);
            })
            socket.on(MASQUE_MOT_EVENTS.finished, (data: MasqueMotFinished) => setMasqueMotEnd(data));
            socket.on(MASQUE_MOT_EVENTS.aborted, (data: { message: string }) => setMasqueMotEnd(data));
            socket.on(PHARE_OUEST_EVENTS.finished, (data: PhareOuestFinished) => setPhareOuestEnd(data));
            socket.on("emission:finished", (data) => {
                setInGame(false);
                setEmissionFinished(data);
                setBonusMalus(null);
                setTieBreak(null);
            })
            // Ex æquo à cheval sur la coupe : le présentateur départage (renvoyé aussi à la reconnexion).
            socket.on(EMISSION_TIEBREAK_EVENTS.tieBreak, (data: TieBreakState) => {
                setInGame(false);
                setTieChoice([]);
                setTieSent(false);
                setBonusMalus(null);
                setTieBreak(data);
            })
            // Épreuve terminée, présentateur actif : écran bonus/malus avant
            // de passer à la suite (cf. emission:stepFinished/finished, émis
            // une fois qu'il valide via emission:confirmBonusMalus).
            socket.on("emission:bonusMalus", (data) => {
                setInGame(false);
                setBonusAdjustments({});
                setTieBreak(null);
                setBonusMalus(data);
            })
        }
    },[socket])

    // Duel au hasard. Retirés au démontage : ces écouteurs naviguent, ils ne
    // doivent pas survivre à la page (le socket est partagé par tout /jouer).
    useEffect(() => {
        if (!socket) return;
        const onResult = (data: DuelResult) => setDuelResult(data);
        // Lobby abandonné (pas prêt à temps, adversaire parti) : retour à la page Duo.
        const onExpired = ({ message }: { message: string }) => {
            toast.info(message);
            navigate(ROUTES.playDuo);
        };
        // Prêt, mais l'adversaire ne l'était pas : le serveur nous a remis en tête de file.
        const onSearching = (data: { format: DuelFormat; ranked: boolean; message?: string }) => {
            navigate(ROUTES.playDuel("hasard"), { state: { searching: true, format: data.format, ranked: data.ranked, message: data.message } });
        };
        socket.on(MATCH_EVENTS.result, onResult);
        socket.on(MATCH_EVENTS.expired, onExpired);
        socket.on(MATCH_EVENTS.searching, onSearching);
        return () => {
            socket.off(MATCH_EVENTS.result, onResult);
            socket.off(MATCH_EVENTS.expired, onExpired);
            socket.off(MATCH_EVENTS.searching, onSearching);
        };
    }, [socket, navigate]);

    // Le MJ a besoin de la liste de ses thèmes disponibles pour les distribuer.
    useEffect(() => {
        if (!isCreator || dynamicSteps.length === 0) return;
        const load = async () => {
            const themes = await tryRequest<ThemeOption[]>("/theme/available-themes", "GET", {}, []);
            setAvailableThemes((themes ?? []).filter((t) => t.questions.length > 0));
        };
        load();
    }, [isCreator, dynamicSteps.length]);

    // Édition de son avatar depuis le lobby : mémorisé localement et diffusé au salon.
    const [editingAvatar, setEditingAvatar] = useState(false);
    const changeMyAvatar = (next: AvatarConfig) => {
        setMyAvatar(next);
        socket?.emit(AVATAR_ACTIONS.set, { avatar: next });
    };

    // Hôte : Entrée lance la partie depuis le lobby. Déclaré avant tout return
    // anticipé (règle des hooks) ; la vérification « peut-on lancer » se fait
    // au moment de l'appui via la ref, renseignée plus bas.
    const tryStartRef = useRef<() => void>(() => {});
    useHotkey("Enter", (e) => {
        // Entrée maintenue depuis le classement final : pas de relance involontaire.
        if (e.repeat) return;
        e.preventDefault();
        tryStartRef.current();
    }, { enabled: isCreator && !inGame && !bonusMalus && !tieBreak && !emissionFinished });

    // Départage : Entrée valide (le handler lit tieBreak/tieChoice via la ref, comme tryStartRef).
    const confirmTieRef = useRef<() => void>(() => {});
    useHotkey("Enter", (e) => {
        if (e.repeat) return;
        e.preventDefault();
        confirmTieRef.current();
        // Le focus est dans la case qu'on vient de cocher : sans ça, Entrée était ignorée.
    }, { enabled: isPresentator && !!tieBreak, allowInInputs: true });

    // Duel au hasard : compte à rebours du « Prêt », et Entrée pour se déclarer prêt.
    const [duelNow, setDuelNow] = useState(Date.now());
    useEffect(() => {
        if (!duel?.readyEndsAt) return;
        const id = window.setInterval(() => setDuelNow(Date.now()), 500);
        return () => window.clearInterval(id);
    }, [duel?.readyEndsAt]);
    const iAmReady = Boolean(duel?.ready.includes(username));
    const sendReady = () => {
        if (!socket || iAmReady || !duel?.readyEndsAt) return;
        play("submit");
        socket.emit(MATCH_ACTIONS.ready);
    };
    useHotkey("Enter", (e) => {
        if (e.repeat) return;
        e.preventDefault();
        sendReady();
    }, { enabled: Boolean(duel) && !iAmReady && !inGame && !emissionFinished });

    if (!room_id){
        return (<div className="roomMissingPage">Cette page n'existe pas</div>)
    }


    const startGame = () => {
        if (socket){
            socket.emit("startGame")
        }
    }

    // « Commencer » : un animateur tiré au hasard explique d'abord les règles
    // du mode à tout le salon (relayé par le serveur), puis le chef lance la
    // partie à la fin de l'explication — ou tout de suite s'il la passe
    // (re-clic, Entrée, Espace).
    const requestStart = () => {
        if (!socket) return;
        if (rulesActive || !hasRules(mode)) startGame();
        // Phare Ouest : c'est Hank, le Texan, qui l'explique tant qu'il fait partie des animateurs.
        else socket.emit(RULES_ACTIONS.start, { host: mode === "PHAREOUEST" && (HOST_IDS as readonly string[]).includes("hank") ? "hank" : pickHostId() });
    }

    const assignTheme = (stepIndex: number, target: string) => {
        const key = `${stepIndex}:${target}`;
        const theme_id = themeChoice[key];
        if (!socket || theme_id === "" || theme_id === undefined) return;
        socket.emit("emission:assignPlayerTheme", { username: target, stepIndex, theme_id });
    }

    const confirmBonusMalus = () => {
        if (!socket) return;
        socket.emit("emission:confirmBonusMalus", { adjustments: bonusAdjustments });
    }

    // Filet de rattrapage manuel : le présentateur peut remettre les scores à
    // zéro même quand ce n'était pas prévu par l'option resetPoint de l'étape.
    const resetScores = async () => {
        if (!socket) return;
        if (!(await confirmDialog({ title: "Remettre tous les scores à zéro ?", message: "Les points de tous les joueurs repartent de 0.", confirmLabel: "Réinitialiser", danger: true }))) return;
        socket.emit("emission:resetScores");
    }

    const hostName = player.find((name) => players[name]?.role === "creator");

    const roleLabel = (name: string) => {
        if (players[name]?.role !== "creator") return null;
        if (room.withPresentator) return { icon: <CampaignRounded fontSize="inherit" />, text: "Présentateur" };
        if (room.withRef) return { icon: <GavelRounded fontSize="inherit" />, text: "Arbitre" };
        return { icon: <WorkspacePremiumRounded fontSize="inherit" />, text: "Hôte" };
    };

    const renderDuelVersus = () => {
        if (!duel) return null;
        const [a, b] = player;
        const card = (name: string | undefined) => {
            if (!name) return (
                <div className="roomDuelCard free">
                    <span className="roomFreeAvatar">?</span>
                    <span className="roomPlayerCardName">En attente de l'adversaire…</span>
                </div>
            );
            const ready = duel.ready.includes(name);
            return (
                <div className={`roomDuelCard${name === username ? " me" : ""}${ready ? " ready" : ""}`}>
                    <Avatar config={players[name]?.avatar ?? null} name={name} size={88} bounce={ready} />
                    <span className="roomPlayerCardName">{name}{name === username ? " (toi)" : ""}</span>
                    {duel.ranked && <span className="roomDuelElo">{duel.elo[name] !== undefined ? `Elo ${duel.elo[name]}` : ""}</span>}
                    <span className={`roomDuelReady${ready ? " ok" : ""}`}>{ready ? "✓ Prêt" : "En attente…"}</span>
                </div>
            );
        };
        return (
            <div className="roomDuelVs">
                {card(a)}
                <span className="roomDuelVsMark" aria-hidden>VS</span>
                {card(b)}
            </div>
        );
    }

    const renderDuelFoot = () => {
        if (!duel) return null;
        const left = duel.readyEndsAt ? Math.max(0, Math.ceil((duel.readyEndsAt - duelNow) / 1000)) : null;
        const bothReady = duel.ready.length >= 2;
        return (
            <>
                <Button className={`roomStartButton${!iAmReady ? " fxPulse" : ""}`} disabled={iAmReady || left === null} onClick={sendReady} data-sfx="off">
                    <PlayArrowRounded /> {iAmReady ? "Prêt !" : "Je suis prêt"}
                    {!iAmReady && left !== null && <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Entrée</kbd></span>}
                </Button>
                <p className="roomWaiting">
                    {bothReady ? "C'est parti !" : `La partie démarre quand vous êtes prêts tous les deux${left !== null ? ` · ${left} s` : ""}`}
                </p>
            </>
        );
    }

    const renderPlayerList = () => {
        const max = room.numberOfParticipantMax || 0;
        const freeSlots = Math.max(0, Math.min(max - player.length, 4));
        return (
            <div className="roomPlayers">
                <AnimatePresence initial={false}>
                {player.map((name : string) => {
                    const info = players[name];
                    const connected = info?.connected ?? true;
                    const isMe = name === username;
                    const role = roleLabel(name);
                    return (
                        <motion.div
                            layout
                            key={name}
                            className={`roomPlayerCard${isMe ? " me" : ""}${connected ? "" : " disconnected"}`}
                            initial={{ opacity: 0, scale: 0.4, y: 24 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.4 }}
                            transition={{ type: "spring", stiffness: 460, damping: 22 }}
                        >
                            <Avatar
                                config={info?.avatar}
                                name={name}
                                size={76}
                                bounce={connected}
                                ring={isMe ? "var(--primary)" : undefined}
                                badge={role ? <span className="roomRoleBadge" title={role.text}>{role.icon}</span> : undefined}
                            />
                            <span className="roomPlayerCardName" title={name}>{name}</span>
                            <span className="roomPlayerCardTags">
                                {isMe && <span className="roomTag me">Toi</span>}
                                {role && <span className="roomTag">{role.text}</span>}
                                {!connected && <span className="roomTag off">Hors ligne</span>}
                            </span>
                            {isMe && (
                                <button
                                    type="button"
                                    className="roomEditAvatar"
                                    onClick={() => setEditingAvatar(true)}
                                    aria-label="Modifier mon avatar"
                                    title="Modifier mon avatar"
                                >
                                    <EditRounded fontSize="inherit" />
                                </button>
                            )}
                        </motion.div>
                    )
                })}
                </AnimatePresence>
                {Array.from({ length: freeSlots }, (_, i) => (
                    <div key={`free-${i}`} className="roomPlayerCard free" aria-hidden>
                        <span className="roomFreeAvatar">?</span>
                        <span className="roomPlayerCardName">Place libre</span>
                    </div>
                ))}
            </div>
        )
    }

    // Une paire (étape dynamique, joueur actif) manque un thème : bloque le
    // lancement dès le lobby initial, pas seulement juste avant cette étape.
    const missingTheme = dynamicSteps.flatMap((s: any) =>
        player
            .filter((name) => !players[name]?.eliminated && !isPlayerPresentator(name) && !players[name]?.themes?.[s.index])
            .map((name) => `${name} (étape ${s.index + 1})`)
    );
    // Miroir du refus serveur (Thread.aloneError) : en prod, un salon se joue à plusieurs.
    const alone = import.meta.env.PROD && player.length < 2;
    const canStart = missingTheme.length === 0 && !alone;
    tryStartRef.current = () => {
        if (canStart) requestStart();
        else play("wrong");
    };

    const renderThemeAssignment = () => {
        if (dynamicSteps.length === 0) return null;
        return (
            <>
                {dynamicSteps.map((step: any) => (
                    <div key={step.index} className="emissionLobbyThemes">
                        <h3>Thèmes — étape {step.index + 1} ({step.name || (step.mode === "GRID" ? "Grid" : "Timer")})</h3>
                        {player.filter((name) => !isPlayerPresentator(name)).map((name) => {
                            const info = players[name];
                            const assigned = info?.themes?.[step.index];
                            if (assigned) {
                                return (
                                    <div key={name} className="emissionLobbyThemeRow">
                                        <span className="emissionLobbyPlayerName">{name}</span>
                                        <span className="emissionThemeAssigned">{assigned.title}</span>
                                    </div>
                                );
                            }
                            if (!isCreator) {
                                return (
                                    <div key={name} className="emissionLobbyThemeRow">
                                        <span className="emissionLobbyPlayerName">{name}</span>
                                        <span className="emissionThemeMissing">en attente d'un thème du MJ…</span>
                                    </div>
                                );
                            }
                            const key = `${step.index}:${name}`;
                            return (
                                <div key={name} className="emissionLobbyThemeRow">
                                    <span className="emissionLobbyPlayerName">{name}</span>
                                    <Select
                                        size="small"
                                        value={themeChoice[key] ?? ""}
                                        displayEmpty
                                        onChange={(e) => setThemeChoice((prev) => ({ ...prev, [key]: e.target.value as number }))}
                                    >
                                        <MenuItem value="" disabled>Choisir un thème</MenuItem>
                                        {availableThemes.map((t) => (
                                            <MenuItem key={t.theme_id} value={t.theme_id}>{t.title}</MenuItem>
                                        ))}
                                    </Select>
                                    <Button size="small" onClick={() => assignTheme(step.index, name)}>Assigner</Button>
                                </div>
                            );
                        })}
                    </div>
                ))}
            </>
        );
    }

    const renderTeams = () => {
        if (teams.length === 0) return null;
        return (
            <div className="emissionLobbyThemes">
                <h3>Équipes</h3>
                {teams.map((t) => (
                    <div key={t.id} className="emissionLobbyThemeRow">
                        <span className="emissionLobbyPlayerName">
                            {t.name}{t.members.includes(username) ? " (vous)" : ""}
                        </span>
                        <span className={t.members.includes(username) ? "emissionThemeAssigned" : ""}>
                            {t.members.join(" & ")}
                        </span>
                    </div>
                ))}
            </div>
        );
    }

    const confirmTieBreak = () => {
        if (!socket || !tieBreak || tieSent || tieChoice.length !== tieBreak.slots) return;
        setTieSent(true);
        socket.emit(EMISSION_TIEBREAK_EVENTS.resolveTie, { qualified: tieChoice });
    }
    confirmTieRef.current = confirmTieBreak;
    const renderTieBreak = () => {
        if (!tieBreak) return null;
        const toggle = (name: string) => setTieChoice((prev) =>
            prev.includes(name) ? prev.filter((n) => n !== name) : prev.length < tieBreak.slots ? [...prev, name] : prev);
        return (
            <div className="emissionLobbyThemes">
                <h3>Départage des ex æquo</h3>
                {isPresentator ? (
                    <p className="emissionHint">
                        Choisis {tieBreak.slots} joueur{tieBreak.slots > 1 ? "s" : ""} parmi les ex æquo ({tieChoice.length}/{tieBreak.slots}).
                    </p>
                ) : (
                    <p className="emissionThemeMissing">Le présentateur départage les ex æquo…</p>
                )}
                {tieBreak.ranking.map((r, i) => (
                    <div key={r.name}>
                        {/* label : un clic n'importe où sur la ligne coche le joueur, pas seulement la petite case. */}
                        <label className={`emissionLobbyThemeRow${tieBreak.tied.includes(r.name) ? " emissionTieRow" : ""}`}>
                            {isPresentator && tieBreak.tied.includes(r.name) && (
                                <input
                                    type="checkbox"
                                    aria-label={`Qualifier ${displayName(r.name)}`}
                                    checked={tieChoice.includes(r.name)}
                                    onChange={() => toggle(r.name)}
                                />
                            )}
                            <PlayerTag name={r.name} you={r.name === myActor} />
                            <span>{r.score} pts</span>
                        </label>
                        {i + 1 === tieBreak.cut && i + 1 < tieBreak.ranking.length && (
                            <p className="emissionHint">↑ qualifiés · éliminés ↓</p>
                        )}
                    </div>
                ))}
                {isPresentator && (
                    <Button disabled={tieSent || tieChoice.length !== tieBreak.slots} onClick={confirmTieBreak}>Valider</Button>
                )}
            </div>
        );
    }

    const renderBonusMalus = () => {
        if (!bonusMalus) return null;
        return (
            <div className="emissionLobbyThemes">
                <h3>Bonus/malus de fin d'épreuve</h3>
                {isPresentator ? (
                    <p className="emissionHint">
                        Ajustez le score de chacun pour cette épreuve avant de valider (réponses
                        mal jugées, imprévus...).
                    </p>
                ) : (
                    <p className="emissionThemeMissing">Le présentateur ajuste les scores…</p>
                )}
                {[...bonusMalus.ranking].sort((a, b) => b.score - a.score).map((r) => (
                    <div key={r.name} className="emissionLobbyThemeRow">
                        <span className="emissionLobbyPlayerName">{displayName(r.name)}</span>
                        <span>{r.score} pts sur cette épreuve</span>
                        {isPresentator ? (
                            <TextField
                                size="small"
                                type="number"
                                label="Bonus/malus"
                                value={bonusAdjustments[r.name] ?? 0}
                                onChange={(e) => setBonusAdjustments((prev) => ({ ...prev, [r.name]: parseInt(e.target.value) || 0 }))}
                            />
                        ) : (
                            Boolean(bonusAdjustments[r.name]) && (
                                <span>{bonusAdjustments[r.name] > 0 ? "+" : ""}{bonusAdjustments[r.name]}</span>
                            )
                        )}
                    </div>
                ))}
                {isPresentator && (
                    <Button onClick={() => confirmBonusMalus()}>Valider et continuer</Button>
                )}
            </div>
        );
    }

    const renderStepBanner = () => {
        const timeline = (finishedIndex: number, still: boolean) => (
            <StepTimeline
                key={finishedIndex}
                steps={room.emission?.steps ?? []}
                finishedIndex={finishedIndex}
                ranking={stepBanner?.ranking ?? []}
                eliminated={stepBanner?.eliminated ?? []}
                me={isPresentator ? null : myActor}
                playerCount={teams.length > 0
                    ? teams.filter((t) => t.members.some((m) => !players[m]?.eliminated)).length
                    : player.filter((name) => !players[name]?.eliminated && !isPlayerPresentator(name)).length}
                countsTeams={teams.length > 0}
                knockedOut={Boolean(players[username]?.eliminated)}
                still={still}
            />
        );
        // Page rechargée entre deux étapes : l'événement de fin est passé, on montre la frise figée sans récap.
        if (!stepBanner) {
            const { currentStep, totalSteps } = stepProgress;
            return currentStep > 0 && currentStep < totalSteps
                ? <section className="roomStepRecap">{timeline(currentStep - 1, true)}</section>
                : null;
        }
        return (
            <section className="roomStepRecap">
                {timeline(stepBanner.nextStepIndex - 1, false)}
                <ol className="roomStepRanking fxStagger">
                    {[...stepBanner.ranking].sort((a, b) => b.score - a.score).map((r: { name: string; score: number }, i: number) => (
                        <li key={r.name} className={r.name === username || r.name === myTeamId ? "me" : ""} style={{ "--i": i } as CSSProperties}>
                            <span className={`gScoreRank r${i + 1}`}>{i + 1}</span>
                            <PlayerTag name={r.name} size={34} you={r.name === username || r.name === myTeamId} />
                            <strong>{r.score > 0 ? "+" : ""}{r.score} pts</strong>
                        </li>
                    ))}
                </ol>
                {isCreator && <p className="roomStepHint">Lance l’étape suivante quand tout le monde est prêt ({stepBanner.nextStepMode}).</p>}
            </section>
        );
    }

    const duelBadge = (result: DuelResult, name: string) => {
        const elo = result.elo[name];
        if (!elo) return null;
        const delta = elo.after - elo.before;
        return <span className={`roomEloDelta${delta > 0 ? " up" : delta < 0 ? " down" : ""}`}>{delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : "±0"} Elo</span>;
    }

    const renderFinalRanking = () => {
        if (!emissionFinished) return null;
        // Salon Conquête à une étape : le score est un nombre de cases, pas des points d'émission.
        const steps = room.emission?.steps ?? [];
        const soleConquete = steps.length === 1 && steps[0]?.mode === "CONQUETE";
        if (masqueMotEnd) return <MasqueMotEnd data={masqueMotEnd} onContinue={() => { setEmissionFinished(null); setMasqueMotEnd(null); }} />;
        if (phareOuestEnd) return <PhareOuestEnd data={phareOuestEnd} me={username} onContinue={() => { setEmissionFinished(null); setPhareOuestEnd(null); }} />;
        return (
            <FinalRanking
                title={duel ? "Duel terminé !" : soleConquete ? "Partie terminée !" : "Émission terminée !"}
                ranking={emissionFinished.ranking}
                currentUsername={teams.find((t) => t.members.includes(username))?.id ?? username}
                getDisplayName={displayName}
                renderScore={soleConquete ? (r) => `${r.score} case${r.score > 1 ? "s" : ""}` : (r) => finalRankingLabel(r, emissionFinished.ranking)}
                renderBadge={duelResult ? (r) => duelBadge(duelResult, r.name) : undefined}
                subtitle={duelResult?.forfeit ? "Victoire par abandon" : undefined}
                // Chacun revient au salon quand il veut ; le chef peut y relancer
                // l'émission depuis le début (le serveur la remet à zéro).
                onContinue={() => setEmissionFinished(null)}
            />
        );
    }

    const renderPage = () => {
        if (emissionFinished) return (
            <div className="roomPage">
                <RoomLogo confirmLeave />
                <div className="roomContent">{renderFinalRanking()}</div>
            </div>
        );
        if (tieBreak) return (
            <div className="roomPage">
                <RoomLogo confirmLeave />
                <div className="roomContent">{renderTieBreak()}</div>
            </div>
        );
        if (bonusMalus) return (
            <div className="roomPage">
                <RoomLogo confirmLeave />
                <div className="roomContent">{renderBonusMalus()}</div>
            </div>
        );
        const me = players[username];
        // Équipes proposées au chef seulement si chaque étape se joue en équipes.
        const teamsAllowed = ((room.emission?.steps ?? []) as Parameters<typeof teamStepError>[0][]).every((s) => !teamStepError(s ?? { mode: "" }));
        return (
        <div className="roomPage roomLobby">
            <RoomLogo confirmLeave />
            {/* Le header (et sa bulle d'amis) est masqué dans le salon : on la remet ici pour inviter. */}
            <FriendsBubble roomId={room_id} inRoom={player} className="roomFriends" />
            <div className="roomContent">
                <header className="roomHero">
                    <span className="roomHeroKicker">{duel ? `Duel ${duel.ranked ? "classé" : "libre"} · ${DUEL_KIND_LABEL[duel.format.kind]} ${duel.format.variant}` : room.emission?.title || "Salon de jeu"}</span>
                    <h1>{roomName}</h1>
                    <div className="roomHeroChips">
                        <span className="roomChip"><GroupsRounded fontSize="inherit" /> {player.length} / {room.numberOfParticipantMax} joueurs</span>
                        {stepProgress.totalSteps > 1 && (
                            <span className="roomChip accent">
                                Étape {stepProgress.currentStep >= stepProgress.totalSteps ? 1 : stepProgress.currentStep + 1} / {stepProgress.totalSteps}
                            </span>
                        )}
                        {roomPassword && <span className="roomChip"><LockRounded fontSize="inherit" /> Privé</span>}
                        {room.withPresentator && <span className="roomChip"><CampaignRounded fontSize="inherit" /> Présentateur</span>}
                        {room.withRef && <span className="roomChip"><GavelRounded fontSize="inherit" /> Arbitre</span>}
                    </div>
                    {isPresentator && (
                        <div className="roomPresentatorTools">
                            <a
                                className="roomToolButton"
                                href={`${window.location.origin}${ROUTES.roomScreen(room_id)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <LiveTvRounded fontSize="small" /> Ouvrir le grand écran
                            </a>
                            <button type="button" className="roomToolButton danger" onClick={() => resetScores()}>
                                <RestartAltRounded fontSize="small" /> Remettre les scores à zéro
                            </button>
                        </div>
                    )}
                </header>

                {renderStepBanner()}

                <div className="roomLobbyGrid">
                    <div className="roomLobbyMain">
                        <section className="roomStage">
                            <div className="roomStageHead">
                                <h2>
                                    Joueurs <motion.span key={player.length} className="roomPlayerCount" initial={{ scale: 1.6 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 14 }}>{player.length}</motion.span>
                                </h2>
                            </div>
                            {socket && isCreator && !duel && teamsAllowed && <TeamSetupBar lobby={lobbyTeams} socket={socket} locked={Boolean(stepBanner)} />}
                            {duel ? renderDuelVersus() : socket && lobbyTeams.count > 0 ? (
                                <LobbyTeams
                                    lobby={lobbyTeams}
                                    players={players}
                                    me={username}
                                    canJoin={!isPresentator}
                                    socket={socket}
                                    locked={Boolean(stepBanner)}
                                />
                            ) : renderPlayerList()}
                            <div className="roomStageFoot">
                                {duel ? renderDuelFoot() : isCreator ? (
                                    <>
                                        <Button className={`roomStartButton${canStart ? " fxPulse" : ""}`} disabled={!canStart} onClick={()=>requestStart()} data-sfx="off">
                                            <PlayArrowRounded /> {stepBanner ? "Lancer l'étape suivante" : "Lancer la partie"}
                                            {canStart && <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Entrée</kbd></span>}
                                        </Button>
                                        {lobbyError && <div className="emissionStartHint">{lobbyError}</div>}
                                        {alone && (
                                            <div className="emissionStartHint">
                                                Il faut au moins 2 joueurs : invite des amis avec le lien du salon.
                                            </div>
                                        )}
                                        {missingTheme.length > 0 && (
                                            <div className="emissionStartHint">
                                                Il manque un thème pour : {missingTheme.join(", ")}
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <p className="roomWaiting">
                                        En attente que <strong>{hostName ?? "l'hôte"}</strong> lance la partie
                                        <span className="roomWaitingDots" aria-hidden><i /><i /><i /></span>
                                    </p>
                                )}
                            </div>
                        </section>
                        {renderTeams()}
                        {renderThemeAssignment()}
                    </div>
                    {/* Duel au hasard : salon réservé aux deux joueurs, rien à partager. */}
                    {!duel && (
                        <aside className="roomLobbySide">
                            <RoomLink roomId={room_id} password={roomPassword} />
                        </aside>
                    )}
                </div>
            </div>

            <Dialog open={editingAvatar} onClose={() => setEditingAvatar(false)} maxWidth="sm" fullWidth PaperProps={{ className: "roomAvatarDialog" }}>
                <div className="roomAvatarDialogBody">
                    <h2>Ton avatar</h2>
                    <AvatarEditor value={me?.avatar ?? defaultAvatar(username)} onChange={changeMyAvatar} name={username} />
                    <Button className="Button" onClick={() => setEditingAvatar(false)}>C'est tout bon !</Button>
                </div>
            </Dialog>
        </div> )
    }
    const myTeamId = teams.find((t) => t.members.includes(username))?.id ?? null;
    // Salon en équipes : les plateaux voient l'équipe comme un joueur (Timer et
    // Pick & Ban gardent le pseudo, ils gèrent leurs équipes eux-mêmes).
    const teamRoom = lobbyTeams.count > 0;
    const myActor = teamRoom ? myTeamId ?? username : username;
    // Toujours 1er enfant du GamePlayersProvider, dans le lobby comme en jeu :
    // React le conserve d'un écran à l'autre (sinon GameFx et HostRules étaient
    // démontés à chaque « Starting game » / fin d'étape, minuteurs perdus).
    const fxLayer = (
        <>
            <GameFx socket={socket} aliases={[username, myTeamId]} />
            <BodyPortal><SoundToggle className="fxFloatingSound" /></BodyPortal>
            {/* Un animateur explique les règles avant la partie (il n'apparaît pas pendant le jeu). */}
            <HostRules socket={socket} mode={mode} isHost={isCreator || Boolean(duel)}
                onLaunch={duel ? () => socket?.emit(MATCH_ACTIONS.rulesDone) : startGame} onActiveChange={setRulesActive} />
        </>
    );
    const gamePlayers: GamePlayersValue = {
        avatars: { ...knownAvatars.current, ...Object.fromEntries(player.map((name) => [name, players[name]?.avatar ?? knownAvatars.current[name] ?? null])) },
        displayName,
        // Classements par équipe (ids « team-1 ») : avatars des membres empilés.
        teams: [...teams, ...Object.values(knownTeams.current).filter((k) => !teams.some((t) => t.id === k.id))]
            .map((t) => ({ id: t.id, members: t.members, color: t.color })),
    };
    if (roomName){
        if (!inGame){
            return <GamePlayersProvider value={gamePlayers}>{fxLayer}{renderPage()}</GamePlayersProvider>;
        }
        if (startFailure) {
            return (
                <GamePlayersProvider value={gamePlayers}>
                    {fxLayer}
                    <div className="roomPage">
                    <RoomLogo confirmLeave />
                    <div className="roomStartFailure" role="alert">
                        <span className="roomStartFailureIcon" aria-hidden>!</span>
                        <h2>La partie n'a pas pu démarrer</h2>
                        <p>{startFailure}</p>
                        {isCreator && <p className="roomStartFailureHint">Corrige l'émission ou le quizz, puis relance depuis le salon.</p>}
                        <Button className="Button" onClick={() => { setStartFailure(null); setInGame(false); }}>
                            Retour au salon
                        </Button>
                    </div>
                    </div>
                </GamePlayersProvider>
            );
        }
        // Le présentateur et l'arbitre (créateur) ne jouent pas : pas d'avatar dans l'arène.
        const arenaPlayers = player.filter(
            (name) => !players[name]?.eliminated && !(players[name]?.role === "creator" && (room.withPresentator || room.withRef))
        );
        return (
            <GamePlayersProvider value={gamePlayers}>
            {fxLayer}
            <TeamDraftProvider socket={teamRoom && myTeamId ? socket : null}>
            <div className="roomInGame">
                <PlayersArena socket={socket} players={arenaPlayers} aliases={[username, myTeamId]} teams={teams} />
                {mode === "GRID" && socket ? (
                    <GridBoard socket={socket} username={myActor} isReferee={isReferee} />
                ) : mode === "PICKANDBAN" && socket ? (
                    <PickBanBoard
                        socket={socket}
                        username={username}
                        myTeamId={teams.find((t) => t.members.includes(username))?.id ?? null}
                        teams={teams}
                        isReferee={isReferee}
                    />
                ) : (mode === "LIST" || mode === "JOKER") && jokerActive && socket ? (
                    <JokerBoard socket={socket} username={myActor} buffered={jokerLast} />
                ) : mode === "LIST" && ninePointsActive && socket ? (
                    <NinePointsBoard
                        socket={socket}
                        username={username}
                        isPresentator={isPresentator}
                        withPresentator={room.withPresentator}
                        buffered={ninePointsLast}
                    />
                ) : mode === "LIST" && socket ? (
                    <ListBoard socket={socket} username={myActor} isPresentator={isPresentator} withPresentator={room.withPresentator} isReferee={isReferee} />
                ) : mode === "TIMER" && socket ? (
                    <TimerBoard socket={socket} username={username} isPresentator={isPresentator} withPresentator={room.withPresentator} />
                ) : mode === "DUEL" && socket ? (
                    <DuelBoard socket={socket} username={username} isPresentator={isPresentator} withPresentator={room.withPresentator} />
                ) : mode === "POINTS" && socket ? (
                    <PointsBoard socket={socket} username={myActor} isPresentator={isPresentator} withPresentator={room.withPresentator} isReferee={isReferee} />
                ) : mode === "MASQUEMOT" && socket ? (
                    <MasqueMotBoard socket={socket} username={username} />
                ) : mode === "PHAREOUEST" && socket ? (
                    <PhareOuestBoard socket={socket} username={username} />
                ) : mode === "CINQETAGES" && socket ? (
                    <CinqEtagesBoard socket={socket} username={myActor} isReferee={isReferee} />
                ) : mode === "CONQUETE" && socket ? (
                    <ConqueteBoard socket={socket} username={myActor} isReferee={isReferee} />
                ) : mode === "BR" && socket ? (
                    <BrBoard socket={socket} username={username} isPresentator={isPresentator} withPresentator={room.withPresentator} isReferee={isReferee} />
                ) : (
                    <QuestionReceiver socket={socket} room_id={room_id} username={username}/>
                )}
            </div>
            </TeamDraftProvider>
            </GamePlayersProvider>
        )
    } else {
        return (<div className="roomMissingPage">Il n'y a pas de salon avec cette id</div>)
    }

}
