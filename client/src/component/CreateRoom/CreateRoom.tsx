import { useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { InputLabel, Select, MenuItem, Button, Switch, FormControl, TextField } from "@mui/material";
import CasinoRounded from "@mui/icons-material/CasinoRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import CampaignRounded from "@mui/icons-material/CampaignRounded";
import GavelRounded from "@mui/icons-material/GavelRounded";
import GroupsRounded from "@mui/icons-material/GroupsRounded";
import RocketLaunchRounded from "@mui/icons-material/RocketLaunchRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import { generateRoomPassword } from "../../tools/roomPassword";
import { useSocket } from "../../context/socketContext";
import { tryRequest } from "../../tools/requestScheme";
import { AuthContext } from "../../context/authentContext";
import { getForcedQuestionTypeOptions } from "../../tools/props/Props";
import TagFilterPicker from "../TagPicker/TagFilterPicker";
import BaremeSelector, { type ScoringMode } from "../Bareme/BaremeSelector";
import AutoEmissionForm, { DEFAULT_AUTO_EMISSION, autoEmissionProblems, type AutoEmissionValue } from "../AutoEmission/AutoEmissionForm";
import { MODE_ART } from "../GameUI/ModeArt";
import { toast } from "../../fx/toast";
import { play } from "../../fx/sound";
import { useHotkey } from "../../fx/hooks";
import "./createRoom.css";
import { Segmented, Stepper } from "./Controls";

import { ROUTES } from "../../routes";
import { DEFAULT_PHARE_OUEST_SETTINGS, PHARE_OUEST_BOUNDS, phareOuestEmission, sanitizePhareOuestSettings } from "shared-types";
import { CONQUETE_BOUNDS, DEFAULT_CONQUETE_SETTINGS, conqueteEmission, sanitizeConqueteSettings, type ConqueteDcc } from "shared-types";
import { CINQ_ETAGES_BOUNDS, DEFAULT_CINQ_ETAGES_SETTINGS, cinqEtagesEmission, sanitizeCinqEtagesSettings, type CinqEtagesDcc } from "shared-types";
interface ModeInfo {
    key: string;
    title: string;
    tagline: string;
    accent: string;
    needsAccount?: boolean;
}

const MODES: ModeInfo[] = [
    { key: "Points", title: "Points", tagline: "Tout le monde répond, chaque bonne réponse rapporte.", accent: "#22c55e" },
    { key: "BR", title: "Battle Royale", tagline: "Une erreur coûte une vie. Le dernier debout gagne.", accent: "#6366f1" },
    { key: "Grid", title: "Grid mémoire", tagline: "Mémorise la grille, vise les cases de ton thème.", accent: "#f97316" },
    { key: "PickBan", title: "Pick & Ban", tagline: "Choisis, bannis, puis défends tes thèmes.", accent: "#ef4444" },
    { key: "Joker", title: "Joker en folie", tagline: "Bloque, vole et double grâce à tes jokers.", accent: "#a855f7" },
    { key: "Auto", title: "Émission auto", tagline: "Un enchaînement d'épreuves généré pour toi.", accent: "#0ea5e9" },
    { key: "Personalise", title: "Mon émission", tagline: "Lance une émission que tu as créée.", accent: "#334155", needsAccount: true },
    { key: "PhareOuest", title: "Phare Ouest", tagline: "Prends le point, tire ou protège-toi. Dernier debout… s'il a 5 points.", accent: "#b45309" },
    { key: "CinqEtages", title: "Cinq Étages", tagline: "Chacun son tour, choisis ta marche : de 1 à 5 points.", accent: "#0ea5e9" },
    { key: "Conquete", title: "Conquête", tagline: "Chacun son tour, colorie une case et ses voisines. La plus grande zone gagne.", accent: "#14b8a6" },
];

const FUN_NAMES = [
    "Les Cerveaux en Folie", "Quiz Party", "Le Grand Défi", "La Ligue des Curieux", "Les Rois du Buzzer",
    "Team Neurones", "Le Salon des Savants", "Les Têtes Chercheuses", "Bataille de Méninges", "Mission Culture G",
    "Les Petits Malins", "Le Club des Curieux", "Les Génies du Dimanche", "Opération Neurones", "La Revanche des Cancres",
];

const randomName = (current?: string) => {
    const pool = FUN_NAMES.filter((n) => n !== current);
    return pool[Math.floor(Math.random() * pool.length)];
};

/** Interrupteur présenté comme une carte (titre, description, icône). */
function OptionToggle({ icon, title, description, checked, onChange, disabled }: {
    icon: ReactNode;
    title: string;
    description: string;
    checked: boolean;
    onChange: () => void;
    disabled?: boolean;
}) {
    return (
        <label className={`crOption${checked ? " on" : ""}${disabled ? " disabled" : ""}`}>
            <span className="crOptionIcon">{icon}</span>
            <span className="crOptionText">
                <strong>{title}</strong>
                <small>{description}</small>
            </span>
            <Switch checked={checked} onChange={onChange} disabled={disabled} />
        </label>
    );
}

function Section({ step, title, children }: { step: number; title: string; children: ReactNode }) {
    return (
        <section className="crSection" style={{ animationDelay: `${step * 80}ms` }}>
            <h2><span className="crStepNum">{step}</span>{title}</h2>
            {children}
        </section>
    );
}

function QuizzSelect({ label, quizz, value, onChange, emptyText, createHref }: {
    label: string;
    quizz: { quizz_id: number | string; title: string }[];
    value: number | string;
    onChange: (v: number | string) => void;
    emptyText: string;
    createHref: string;
}) {
    if (quizz.length === 0) {
        return (
            <p className="crEmpty">
                {emptyText} <a href={createHref}>Créer un quizz</a>
            </p>
        );
    }
    return (
        <FormControl fullWidth>
            <InputLabel>{label}</InputLabel>
            <Select value={value} label={label} onChange={(e) => onChange(e.target.value as number | string)}>
                {quizz.map((q) => (
                    <MenuItem key={q.quizz_id} value={q.quizz_id}>{q.title}</MenuItem>
                ))}
            </Select>
        </FormControl>
    );
}

export default function CreateRoom () {
    const [name, setName] = useState(() => randomName());

    const [withRef, setWithRef] = useState(false);
    // 0 : sans équipes ; sinon 2 à 4, réglable ensuite dans le lobby.
    const [teamCount, setTeamCount] = useState(0);
    const [mode,setMode] = useState("Points");
    const [numberOfLife, setLife] = useState(3)
    const [quizzIdForModePoints, setQuizzIdForModePoints] = useState<number | string>("");
    // Mode Points : soit un quizz List existant (comme avant), soit un tirage
    // dynamique par tag (cf. server/function/getterPlay.ts) — au choix.
    const [pointsQuizzMode, setPointsQuizzMode] = useState<"dynamic" | "existing">("dynamic");
    const [pointsForcedType, setPointsForcedType] = useState("ALL");
    const [pointsScoringMode, setPointsScoringMode] = useState<ScoringMode>("CLASSIC");
    const [pointsCorrectPoints, setPointsCorrectPoints] = useState(1);
    const [pointsWrongPoints, setPointsWrongPoints] = useState(0);
    const [pointsRoundCount, setPointsRoundCount] = useState(10);
    const [pointsWantedTags, setPointsWantedTags] = useState<string[]>([]);
    const [pointsBlockedTags, setPointsBlockedTags] = useState<string[]>([]);
    // Joker en folie : quizz existant ou tirage à la volée (questions publiques, 2/3 à choix - 1/3 libres).
    const [jokerQuizzMode, setJokerQuizzMode] = useState<"dynamic" | "existing">("dynamic");
    const [jokerCount, setJokerCount] = useState(15);
    const [jokerWantedTags, setJokerWantedTags] = useState<string[]>([]);
    const [jokerBlockedTags, setJokerBlockedTags] = useState<string[]>([]);
    const [autoEmission, setAutoEmission] = useState<AutoEmissionValue>(DEFAULT_AUTO_EMISSION);
    const [brForcedType, setBrForcedType] = useState("ALL");
    const [brWantedTags, setBrWantedTags] = useState<string[]>([]);
    const [brBlockedTags, setBrBlockedTags] = useState<string[]>([]);
    const [poLives, setPoLives] = useState(DEFAULT_PHARE_OUEST_SETTINGS.lives);
    const [poTarget, setPoTarget] = useState(DEFAULT_PHARE_OUEST_SETTINGS.target);
    const [poLastStand, setPoLastStand] = useState(DEFAULT_PHARE_OUEST_SETTINGS.lastStandMin);
    const [poAnswerSec, setPoAnswerSec] = useState(DEFAULT_PHARE_OUEST_SETTINGS.answerMs / 1000);
    const [poWantedTags, setPoWantedTags] = useState<string[]>([]);
    const [poBlockedTags, setPoBlockedTags] = useState<string[]>([]);
    const [ceSource, setCeSource] = useState<"random" | "quizz">("random");
    const [ceThemes, setCeThemes] = useState(DEFAULT_CINQ_ETAGES_SETTINGS.themes);
    const [ceAnswerSec, setCeAnswerSec] = useState(DEFAULT_CINQ_ETAGES_SETTINGS.answerMs / 1000);
    const [cePenalty, setCePenalty] = useState(DEFAULT_CINQ_ETAGES_SETTINGS.penalty);
    const [ceDcc, setCeDcc] = useState<CinqEtagesDcc>(DEFAULT_CINQ_ETAGES_SETTINGS.dcc);
    const [ceWantedTags, setCeWantedTags] = useState<string[]>([]);
    const [ceBlockedTags, setCeBlockedTags] = useState<string[]>([]);
    const [cqSource, setCqSource] = useState<"random" | "quizz">("random");
    const [cqSize, setCqSize] = useState(DEFAULT_CONQUETE_SETTINGS.size);
    const [cqAnswerSec, setCqAnswerSec] = useState(DEFAULT_CONQUETE_SETTINGS.answerMs / 1000);
    const [cqDcc, setCqDcc] = useState<ConqueteDcc>(DEFAULT_CONQUETE_SETTINGS.dcc);
    const [cqWantedTags, setCqWantedTags] = useState<string[]>([]);
    const [cqBlockedTags, setCqBlockedTags] = useState<string[]>([]);
    const [withPresentator, setWithPresentator] = useState(false);
    const [numberOfParticipantMax, setNumberOfParticipantMax] = useState(10);
    const [isPrivate, setIsPrivate] = useState(false);
    const [availableQuizz, setAvailableQuizz] = useState<any[]>();
    const [password, setPassword] = useState("");
    const [availableEmissions, setAvailableEmissions] = useState<any[]>([]);
    const [selectedEmissionId, setSelectedEmissionId] = useState<any>("");
    const [creating, setCreating] = useState(false);

    const socket = useSocket();
    const auth = useContext(AuthContext);
    const navigate = useNavigate();
    const connected = Boolean(auth?.user);

    useEffect(() => {
        if (socket){
            socket.on("roomCreated", (data)=>{
                setCreating(false);
                // Le serveur renvoie maintenant success:false quand aucune room
                // n'a pu être créée, au lieu d'un roomId vers un salon fantôme.
                if (!data?.success || !data.roomId){
                    toast.error(data?.message ?? "La création du salon a échoué.");
                    return;
                }
                play("go");
                navigate(ROUTES.room(data.roomId));
            })
        }
        return () => {
            socket?.off("roomCreated");
        };
    }, [socket])

    useEffect(() => {
        const fun = async() => {
            const responseQuizz = await tryRequest<any[]>(
                // Invité : seulement les quizz publics (available-quizz exige un compte).
                auth?.user ? '/quizz/available-quizz' : '/quizz/public-quizz',
                "GET", {}, []
            ) ?? [];
            if (responseQuizz.length > 0){
                setQuizzIdForModePoints(responseQuizz[0].quizz_id)
            }
            setAvailableQuizz(responseQuizz)
        }
        fun();

    }, []);

    useEffect(() => {
        if (!auth?.user) return;
        const fun = async () => {
            const emissions = await tryRequest<any[]>("/emission/available-emissions", "GET", {}, []) ?? [];
            setAvailableEmissions(emissions);
            if (emissions.length > 0) {
                setSelectedEmissionId(emissions[0].emission_id);
            }
        };
        fun();
    }, [auth?.user]);

    const quizzOfMode = (m: string) => availableQuizz?.filter((q: { mode?: string }) => q.mode === m) ?? [];

    // Changer de mode : le quizz présélectionné doit appartenir au nouveau
    // mode (sinon on lançait un Grid avec l'id d'un quizz LIST).
    const chooseMode = (key: string) => {
        if (key === mode) return;
        setMode(key);
        play("select", { pitch: 1 + MODES.findIndex((m) => m.key === key) * 0.05 });
        const wanted = key === "Grid" ? "GRID" : key === "PickBan" ? "PICKANDBAN" : key === "CinqEtages" ? "CINQETAGES" : key === "Conquete" ? "CONQUETE" : key === "Joker" ? "JOKER" : key === "Points" ? "LIST" : null;
        const first = wanted ? quizzOfMode(wanted)[0] : undefined;
        if (first) setQuizzIdForModePoints(first.quizz_id);
    };

    useHotkey(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"], (e) => {
        // 0 = 10ᵉ carte.
        const m = MODES[(Number(e.key) || 10) - 1];
        if (m && (!m.needsAccount || connected)) chooseMode(m.key);
    });

    const createEmission = async (mode : string) => {
        if (mode === "CinqEtages") {
            const settings = sanitizeCinqEtagesSettings({ themes: ceThemes, answerMs: ceAnswerSec * 1000, penalty: cePenalty, dcc: ceDcc });
            return cinqEtagesEmission(settings, ceSource === "quizz"
                ? { quizz: Number(quizzIdForModePoints) }
                : { wanted: ceWantedTags, blocked: ceBlockedTags });
        }
        if (mode === "Conquete") {
            const settings = sanitizeConqueteSettings({ size: cqSize, answerMs: cqAnswerSec * 1000, dcc: cqDcc });
            return conqueteEmission(settings, cqSource === "quizz"
                ? { quizz: Number(quizzIdForModePoints) }
                : { wanted: cqWantedTags, blocked: cqBlockedTags });
        }
        if (mode === "PhareOuest") {
            const settings = sanitizePhareOuestSettings({ lives: poLives, target: poTarget, lastStandMin: poLastStand, answerMs: poAnswerSec * 1000 });
            return phareOuestEmission(settings, { wanted: poWantedTags, blocked: poBlockedTags });
        }
        if (mode === "Auto"){
            return {
                title: "Émission automatique",
                creator: null,
                id : null,
                numberOfStep: autoEmission.steps.length,
                steps: autoEmission.steps,
                // Présence de `auto` = quizz générés au lancement (cf. Thread.preflightError).
                auto: autoEmission.filter,
                options: { hostModeEnabled: autoEmission.hostModeEnabled },
            }
        }
        if (mode === "Points"){
            if (pointsQuizzMode === "existing"){
                // Quizz List existant : on route directement vers le mode LIST,
                // déjà pleinement fonctionnel (même moteur, barème/contrainte déjà
                // portés par le quizz lui-même — rien à ajouter ici).
                return {
                    title: "Partie Points",
                    creator: null,
                    id : null,
                    numberOfStep: 1,
                    steps: [{
                        title: "Points",
                        mode: "LIST",
                        quizz: quizzIdForModePoints,
                    }]
                }
            }
            return {
                title: "Partie Points",
                creator: null,
                id : null,
                numberOfStep: 1,
                steps: [{
                    title: "Points",
                    // Le serveur reconnaît le mode par cette clé (cf. Thread.start) :
                    // en majuscules, comme GRID/PICKANDBAN/TIMER.
                    mode: "POINTS",
                    pointsForcedType,
                    pointsCorrectPoints,
                    pointsWrongPoints,
                    pointsRoundCount,
                    pointsWantedTags,
                    pointsBlockedTags,
                    pointsDifficultyScoring: pointsScoringMode === "DIFFICULTY",
                }]
            }
        } else if (mode === "Grid"){
            return {
                title: "Grid (mémoire)",
                creator: null,
                id : null,
                numberOfStep: 1,
                steps: [{
                    title: "Grid",
                    quizz: quizzIdForModePoints,
                    // Le serveur reconnaît le mode par cette clé (cf. Thread.start).
                    mode: "GRID"
                }]
            }
        } else if (mode === "Joker"){
            return {
                title: "Joker en folie",
                creator: null,
                id : null,
                numberOfStep: 1,
                steps: [jokerQuizzMode === "existing" ? {
                    title: "Joker en folie",
                    // Étape LIST : le serveur choisit JokerGame au vu du mode du quizz (cf. Thread.startList).
                    mode: "LIST",
                    quizz: quizzIdForModePoints,
                } : {
                    title: "Joker en folie",
                    // Tirage fait au lancement (cf. Thread.drawJokerQuestions).
                    mode: "JOKER",
                    jokerCount,
                    jokerWantedTags,
                    jokerBlockedTags,
                }]
            }
        } else if (mode === "PickBan"){
            return {
                title: "Pick & Ban",
                creator: null,
                id : null,
                numberOfStep: 1,
                steps: [{
                    title: "PickBan",
                    quizz: quizzIdForModePoints,
                    mode: "PICKANDBAN"
                }]
            }
        } else if (mode === "BR"){
            return {
                title: "Battle Royale",
                creator: null,
                id : null,
                numberOfStep: 1,
                steps: [{
                    title: "Endurance",
                    mode: "BR",
                    brForcedType,
                    brNumberOfLife: numberOfLife,
                    brWantedTags,
                    brBlockedTags,
                }]
            }
        }
    }

    const autoProblems = mode === "Auto" ? autoEmissionProblems(autoEmission) : [];
    const noHostRoles = mode === "PhareOuest";
    // Battle Royale et Phare Ouest ne se jouent pas en équipes.
    const noTeams = mode === "BR" || mode === "PhareOuest";
    const blocker = (() => {
        if (!name.trim()) return "Donne un nom à ton salon.";
        if (mode === "Personalise" && !selectedEmissionId) return "Choisis une émission.";
        if (["Grid", "PickBan"].includes(mode) && !quizzIdForModePoints) return "Choisis un quizz.";
        if (mode === "Points" && pointsQuizzMode === "existing" && quizzOfMode("LIST").length === 0) return "Aucun quizz disponible.";
        if (mode === "Joker" && jokerQuizzMode === "existing" && quizzOfMode("JOKER").length === 0) return "Aucun quizz disponible.";
        if (isPrivate && password.length < 4) return "Le mot de passe doit faire au moins 4 caractères.";
        if (autoProblems.length > 0) return "Corrige les étapes signalées.";
        return null;
    })();

    const handleCreate = async () =>{
        if (blocker) {
            toast.warning(blocker);
            return;
        }
        if (!socket || creating) return;
        setCreating(true);
        const emission = mode === "Personalise"
            ? availableEmissions.find((e: any) => e.emission_id === selectedEmissionId)
            : await createEmission(mode);
        socket.emit("createRoom", {
            name : name.trim(),
            isPrivate: isPrivate,
            // Invité : pseudo choisi à l'entrée du salon, comme les autres joueurs.
            creator: auth?.user?.Username ?? "",
            password: password,
            // Phare Ouest : ni présentateur ni arbitre (réponses libres corrigées automatiquement).
            withPresentator: noHostRoles ? false : withPresentator,
            withRef: noHostRoles ? false : withRef,
            numberOfParticipantMax: numberOfParticipantMax,
            teamCount: noTeams ? 0 : teamCount,
            emission,
        })
        // Pas de réponse du serveur (déconnexion) : on ne laisse pas le bouton bloqué.
        window.setTimeout(() => setCreating(false), 5000);
    }

    useHotkey("mod+Enter", (e) => {
        e.preventDefault();
        void handleCreate();
    }, { allowInInputs: true });

    const handleChangePrivate = () => {
        const next = !isPrivate;
        setIsPrivate(next);
        // Proposé d'office : un mot de passe généré vaut mieux qu'un "1234" (reste modifiable).
        if (next && !password) setPassword(generateRoomPassword());
    }

    // Pour une émission enregistrée, "avec un présentateur" est une option de
    // l'émission elle-même (cf. EmissionCreation) : la case à cocher reflète
    // ce qui a été décidé à sa création plutôt que d'être re-choisie à chaque
    // salon, sans quoi un quizz Timer "avec présentateur" pourrait se
    // retrouver lancé sans personne pour le présenter.
    useEffect(() => {
        if (mode !== "Personalise") return;
        const emission = availableEmissions.find((e: any) => e.emission_id === selectedEmissionId);
        setWithPresentator(Boolean(emission?.options?.hostModeEnabled));
    }, [mode, selectedEmissionId, availableEmissions])

    const tagPicker = (setWanted: (t: string[]) => void, setBlocked: (t: string[]) => void) => (
        <div className="crField">
            <span className="crFieldLabel">Thèmes des questions</span>
            <TagFilterPicker
                onChange={({ requiredTagNames, excludedTagNames }) => {
                    setWanted(requiredTagNames);
                    setBlocked(excludedTagNames);
                }}
            />
        </div>
    );

    const forcedTypeSelect = (value: string, onChange: (v: string) => void, withDcc = false) => (
        <FormControl fullWidth>
            <InputLabel>Type de questions</InputLabel>
            <Select value={value} label="Type de questions" onChange={(e) => onChange(String(e.target.value))}>
                {getForcedQuestionTypeOptions(withDcc).map((opt) => (
                    <MenuItem key={opt.value} value={opt.value}>{opt.title}</MenuItem>
                ))}
            </Select>
        </FormControl>
    );

    const renderSettings = () => {
        switch (mode) {
            case "Personalise":
                return availableEmissions.length === 0 ? (
                    <p className="crEmpty">Tu n'as pas encore d'émission. <a href={ROUTES.emissionNew}>Créer une émission</a></p>
                ) : (
                    <div className="crEmissionList">
                        {availableEmissions.map((emission: any) => (
                            <button
                                key={emission.emission_id}
                                type="button"
                                className={`crEmissionItem${selectedEmissionId === emission.emission_id ? " active" : ""}`}
                                onClick={() => setSelectedEmissionId(emission.emission_id)}
                            >
                                <strong>{emission.title}</strong>
                                <small>{emission.steps?.length ?? 0} étape{(emission.steps?.length ?? 0) > 1 ? "s" : ""}</small>
                            </button>
                        ))}
                    </div>
                );
            case "CinqEtages":
                return (
                    <div className="crSettingsGrid">
                        <div className="crWide">
                            <Segmented value={ceSource} onChange={setCeSource} options={[
                                { value: "random", label: "Questions au hasard" },
                                { value: "quizz", label: "Un de mes quizz" },
                            ]} />
                        </div>
                        {ceSource === "quizz" ? (
                            <div className="crWide">
                                <QuizzSelect
                                    label="Quizz Cinq Étages"
                                    quizz={quizzOfMode("CINQETAGES")}
                                    value={quizzIdForModePoints}
                                    onChange={setQuizzIdForModePoints}
                                    emptyText="Aucun quizz Cinq Étages disponible."
                                    createHref={ROUTES.quizzNew("CINQETAGES")}
                                />
                            </div>
                        ) : (
                            <Stepper label="Thèmes" value={ceThemes} onChange={setCeThemes} min={CINQ_ETAGES_BOUNDS.themes.min} max={CINQ_ETAGES_BOUNDS.themes.max} />
                        )}
                        <Stepper label="Secondes par question" value={ceAnswerSec} onChange={setCeAnswerSec} min={CINQ_ETAGES_BOUNDS.answerMs.min / 1000} max={CINQ_ETAGES_BOUNDS.answerMs.max / 1000} step={5} />
                        <div className="crField">
                            <span className="crFieldLabel">Mauvaise réponse</span>
                            <Segmented value={cePenalty ? "on" : "off"} onChange={(v) => setCePenalty(v === "on")} options={[
                                { value: "off", label: "0 point" },
                                { value: "on", label: "Perd la valeur" },
                            ]} />
                        </div>
                        <div className="crField">
                            <span className="crFieldLabel">Duo-Carré-Cash servi en</span>
                            <Segmented value={ceDcc} onChange={setCeDcc} options={[
                                { value: "AUTO", label: "Selon la marche" },
                                { value: "CARRE", label: "Carré" },
                                { value: "CASH", label: "Cash" },
                            ]} />
                        </div>
                        {ceSource === "random" && <div className="crWide">{tagPicker(setCeWantedTags, setCeBlockedTags)}</div>}
                    </div>
                );
            case "Conquete":
                return (
                    <div className="crSettingsGrid">
                        <div className="crWide">
                            <Segmented value={cqSource} onChange={setCqSource} options={[
                                { value: "random", label: "Au hasard" },
                                { value: "quizz", label: "Un de mes quizz" },
                            ]} />
                        </div>
                        {cqSource === "quizz" ? (
                            <div className="crWide">
                                <QuizzSelect
                                    label="Quizz Conquête"
                                    quizz={quizzOfMode("CONQUETE")}
                                    value={quizzIdForModePoints}
                                    onChange={setQuizzIdForModePoints}
                                    emptyText="Aucun quizz Conquête disponible."
                                    createHref={ROUTES.quizzNew("CONQUETE")}
                                />
                            </div>
                        ) : (
                            <Stepper label="Taille de la grille" value={cqSize} onChange={setCqSize} min={CONQUETE_BOUNDS.size.min} max={CONQUETE_BOUNDS.size.max} />
                        )}
                        <Stepper label="Secondes par question" value={cqAnswerSec} onChange={setCqAnswerSec} min={CONQUETE_BOUNDS.answerMs.min / 1000} max={CONQUETE_BOUNDS.answerMs.max / 1000} step={5} />
                        <div className="crField">
                            <span className="crFieldLabel">Duo-Carré-Cash servi en</span>
                            <Segmented value={cqDcc} onChange={setCqDcc} options={[
                                { value: "CARRE", label: "Carré" },
                                { value: "CASH", label: "Cash" },
                            ]} />
                        </div>
                        {cqSource === "random" && <div className="crWide">{tagPicker(setCqWantedTags, setCqBlockedTags)}</div>}
                    </div>
                );
            case "PhareOuest":
                return (
                    <div className="crSettingsGrid">
                        <Stepper label="Vies" value={poLives} onChange={setPoLives} min={PHARE_OUEST_BOUNDS.lives.min} max={PHARE_OUEST_BOUNDS.lives.max} />
                        <Stepper
                            label="Points pour gagner"
                            value={poTarget}
                            onChange={(v) => { setPoTarget(v); setPoLastStand((l) => Math.min(l, v)); }}
                            min={PHARE_OUEST_BOUNDS.target.min}
                            max={PHARE_OUEST_BOUNDS.target.max}
                        />
                        <Stepper label="Points du dernier survivant" value={poLastStand} onChange={setPoLastStand} min={1} max={poTarget} hint="Seul en vie, il gagne s'il a au moins ces points." />
                        <Stepper label="Secondes par question" value={poAnswerSec} onChange={setPoAnswerSec} min={PHARE_OUEST_BOUNDS.answerMs.min / 1000} max={PHARE_OUEST_BOUNDS.answerMs.max / 1000} step={5} />
                        <div className="crWide">{tagPicker(setPoWantedTags, setPoBlockedTags)}</div>
                    </div>
                );
            case "BR":
                return (
                    <div className="crSettingsGrid">
                        <Stepper label="Vies par joueur" value={numberOfLife} onChange={setLife} min={1} max={10} />
                        {forcedTypeSelect(brForcedType, setBrForcedType)}
                        <div className="crWide">{tagPicker(setBrWantedTags, setBrBlockedTags)}</div>
                    </div>
                );
            case "Grid":
                return (
                    <QuizzSelect
                        label="Quizz Grid"
                        quizz={quizzOfMode("GRID")}
                        value={quizzIdForModePoints}
                        onChange={setQuizzIdForModePoints}
                        emptyText="Aucun quizz Grid disponible."
                        createHref={ROUTES.quizzNew("GRID")}
                    />
                );
            case "PickBan":
                return (
                    <QuizzSelect
                        label="Quizz Pick & Ban"
                        quizz={quizzOfMode("PICKANDBAN")}
                        value={quizzIdForModePoints}
                        onChange={setQuizzIdForModePoints}
                        emptyText="Aucun quizz Pick & Ban disponible."
                        createHref={ROUTES.quizzNew("PICKANDBAN")}
                    />
                );
            case "Joker":
                return (
                    <div className="crSettingsGrid">
                        <div className="crWide">
                            <Segmented
                                value={jokerQuizzMode}
                                onChange={setJokerQuizzMode}
                                options={[
                                    { value: "dynamic", label: "Questions au hasard" },
                                    { value: "existing", label: "Un de mes quizz" },
                                ]}
                            />
                        </div>
                        {jokerQuizzMode === "existing" ? (
                            <div className="crWide">
                                <QuizzSelect
                                    label="Quizz Joker en folie"
                                    quizz={quizzOfMode("JOKER")}
                                    value={quizzIdForModePoints}
                                    onChange={setQuizzIdForModePoints}
                                    emptyText="Aucun quizz Joker en folie disponible."
                                    createHref={ROUTES.quizzNew("JOKER")}
                                />
                            </div>
                        ) : (
                            <>
                                <Stepper
                                    label="Nombre de questions"
                                    hint="Multiple de 3, au moins 15"
                                    value={jokerCount}
                                    onChange={setJokerCount}
                                    min={15}
                                    max={60}
                                    step={3}
                                />
                                <p className="crHint">2/3 à choix (manches 1 et 2), 1/3 en réponse libre (manche 3). Questions publiques uniquement.</p>
                                <div className="crWide">{tagPicker(setJokerWantedTags, setJokerBlockedTags)}</div>
                            </>
                        )}
                    </div>
                );
            case "Points":
                return (
                    <div className="crSettingsGrid">
                        <div className="crWide">
                            <Segmented
                                value={pointsQuizzMode}
                                onChange={setPointsQuizzMode}
                                options={[
                                    { value: "dynamic", label: "Questions au hasard" },
                                    { value: "existing", label: "Un de mes quizz" },
                                ]}
                            />
                        </div>
                        {pointsQuizzMode === "existing" ? (
                            <div className="crWide">
                                <QuizzSelect
                                    label="Quizz"
                                    quizz={quizzOfMode("LIST")}
                                    value={quizzIdForModePoints}
                                    onChange={setQuizzIdForModePoints}
                                    emptyText="Aucun quizz disponible."
                                    createHref={ROUTES.quizzNew()}
                                />
                            </div>
                        ) : (
                            <>
                                <Stepper label="Nombre de questions" value={pointsRoundCount} onChange={setPointsRoundCount} min={1} max={100} />
                                {forcedTypeSelect(pointsForcedType, setPointsForcedType, true)}
                                <div className="crWide">
                                    {pointsForcedType === "DCC" ? (
                                        <p className="crHint">Barème Duo/Carré/Cash : Cash 5, Carré 3, Duo 1 point.</p>
                                    ) : (
                                        <BaremeSelector
                                            scoringMode={pointsScoringMode}
                                            setScoringMode={setPointsScoringMode}
                                            correctPoints={pointsCorrectPoints}
                                            setCorrectPoints={setPointsCorrectPoints}
                                            wrongPoints={pointsWrongPoints}
                                            setWrongPoints={setPointsWrongPoints}
                                        />
                                    )}
                                </div>
                                <div className="crWide">{tagPicker(setPointsWantedTags, setPointsBlockedTags)}</div>
                            </>
                        )}
                    </div>
                );
            case "Auto":
                return (
                    <AutoEmissionForm
                        value={autoEmission}
                        onChange={(next) => {
                            // Un modèle avec présentateur coche la case (modifiable ensuite).
                            if (next.hostModeEnabled !== autoEmission.hostModeEnabled) setWithPresentator(next.hostModeEnabled);
                            setAutoEmission(next);
                        }}
                    />
                );
            default:
                return null;
        }
    }

    const current = MODES.find((m) => m.key === mode) ?? MODES[0];
    const Art = MODE_ART[current.key];

    return (
        <div className="crPage">
            <header className="crHeader">
                <h1>Crée ton salon</h1>
                <p>Choisis un jeu, règle-le à ta sauce et invite tes amis.</p>
            </header>

            <div className="crLayout">
                <div className="crMain">
                    <Section step={1} title="Choisis ton jeu">
                        <div className="crModes" role="radiogroup" aria-label="Mode de jeu">
                            {MODES.map((m, i) => {
                                const ModeIcon = MODE_ART[m.key];
                                const locked = m.needsAccount && !connected;
                                return (
                                    <button
                                        key={m.key}
                                        type="button"
                                        role="radio"
                                        aria-checked={mode === m.key}
                                        disabled={locked}
                                        className={`crMode${mode === m.key ? " active" : ""}`}
                                        style={{ "--accent": m.accent } as CSSProperties}
                                        onClick={() => chooseMode(m.key)}
                                        title={locked ? "Connecte-toi pour lancer tes émissions" : undefined}
                                        data-sfx="off"
                                    >
                                        <span className="crModeKey" aria-hidden>{i === 9 ? 0 : i + 1}</span>
                                        <span className="crModeArt"><ModeIcon /></span>
                                        <strong>{m.title}</strong>
                                        <small>{locked ? "Connecte-toi pour l'utiliser" : m.tagline}</small>
                                    </button>
                                );
                            })}
                        </div>
                    </Section>

                    <Section step={2} title={`Règle ta partie · ${current.title}`}>
                        <div key={mode} className="crSettings">{renderSettings()}</div>
                    </Section>

                    <Section step={3} title="Options du salon">
                        <div className="crOptions">
                            <OptionToggle
                                icon={<LockRounded />}
                                title="Salon privé"
                                description="Un mot de passe est demandé pour entrer."
                                checked={isPrivate}
                                onChange={handleChangePrivate}
                            />
                            {!noHostRoles && <>
                            <OptionToggle
                                icon={<CampaignRounded />}
                                title="Avec un présentateur"
                                description={mode === "Personalise" ? "Défini par l'émission choisie." : "Tu animes sans jouer."}
                                checked={withPresentator}
                                onChange={() => setWithPresentator((p) => !p)}
                                disabled={mode === "Personalise"}
                            />
                            <OptionToggle
                                icon={<GavelRounded />}
                                title="Avec un arbitre"
                                description="Tu peux corriger les réponses libres."
                                checked={withRef}
                                onChange={() => setWithRef((p) => !p)}
                            />
                            </>}
                            {!noTeams && (
                                <OptionToggle
                                    icon={<GroupsRounded />}
                                    title="Jouer en équipes"
                                    description="Chacun choisit son équipe dans le salon ; une réponse par équipe."
                                    checked={teamCount > 0}
                                    onChange={() => setTeamCount((n) => (n > 0 ? 0 : 2))}
                                />
                            )}
                            {!noTeams && teamCount > 0 && (
                                <Stepper label="Nombre d'équipes" value={teamCount} onChange={setTeamCount} min={2} max={4} />
                            )}
                            <Stepper
                                label="Places dans le salon"
                                value={numberOfParticipantMax}
                                onChange={setNumberOfParticipantMax}
                                min={1}
                                max={100}
                            />
                        </div>
                        {isPrivate && (
                            <div className="crPassword">
                                {/* En clair : l'hôte doit pouvoir le lire pour le donner aux joueurs. */}
                                <TextField
                                    type="text"
                                    label="Mot de passe du salon"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    helperText="Au moins 4 caractères. Tu le retrouveras dans le salon pour le partager."
                                    fullWidth
                                />
                                <Button className="Button outline" onClick={() => setPassword(generateRoomPassword())} startIcon={<RefreshRounded />}>
                                    Générer
                                </Button>
                            </div>
                        )}
                    </Section>
                </div>

                <aside className="crSummary">
                    <div className="crSummaryArt" style={{ "--accent": current.accent } as CSSProperties}>
                        <span key={current.key} className="crSummaryArtIcon"><Art /></span>
                    </div>
                    <div className="crSummaryBody">
                        <div className="crNameField">
                            <TextField
                                label="Nom du salon"
                                value={name}
                                autoComplete="off"
                                inputProps={{ maxLength: 60 }}
                                onChange={(e) => setName(e.target.value)}
                                fullWidth
                            />
                            <button
                                type="button"
                                className="crDice"
                                onClick={() => {
                                    setName(randomName(name));
                                    play("pop");
                                }}
                                aria-label="Nom au hasard"
                                title="Nom au hasard"
                            >
                                <CasinoRounded />
                            </button>
                        </div>
                        <ul className="crRecap">
                            <li><span>Jeu</span><strong>{current.title}</strong></li>
                            <li><span>Places</span><strong>{numberOfParticipantMax}</strong></li>
                            <li><span>Accès</span><strong>{isPrivate ? "Privé" : "Ouvert"}</strong></li>
                            {!noTeams && teamCount > 0 && <li><span>Équipes</span><strong>{teamCount}</strong></li>}
                            {!noHostRoles && (withPresentator || withRef) && (
                                <li><span>Rôle de l'hôte</span><strong>{withPresentator ? "Présentateur" : "Arbitre"}</strong></li>
                            )}
                        </ul>
                        {blocker && <p className="crBlocker">{blocker}</p>}
                        <Button
                            className={`crCreate${!blocker ? " fxPulse" : ""}`}
                            onClick={() => handleCreate()}
                            disabled={creating}
                            data-sfx="off"
                        >
                            <RocketLaunchRounded /> {creating ? "Création…" : "Créer le salon"}
                            <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Ctrl</kbd><kbd className="fxKbd">Entrée</kbd></span>
                        </Button>
                        <p className="crSummaryNote">
                            {connected ? "Tu choisiras ton avatar en entrant dans le salon." : "Tu choisiras ton pseudo et ton avatar en entrant dans le salon."}
                        </p>
                    </div>
                </aside>
            </div>
        </div>
    )
}
