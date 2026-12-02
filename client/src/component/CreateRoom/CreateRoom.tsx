import { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { InputLabel, Select, MenuItem, Button, Switch, FormControl,Checkbox, TextField, Input} from "@mui/material";
import { generateRoomPassword } from "../../tools/roomPassword";
import { useSocket } from "../../context/socketContext";

import { tryRequest } from "../../tools/requestScheme";
import { AuthContext } from "../../context/authentContext";
import { getForcedQuestionTypeOptions } from "../../tools/props/Props";
import TagFilterPicker from "../TagPicker/TagFilterPicker";
import BaremeSelector, { type ScoringMode } from "../Bareme/BaremeSelector";
import AutoEmissionForm, { DEFAULT_AUTO_EMISSION, autoEmissionProblems, type AutoEmissionValue } from "../AutoEmission/AutoEmissionForm";
import "./createRoom.css"
import { toast } from "../../fx/toast";



const Mode = ['Points', 'BR', 'Grid', 'PickBan', 'Joker', 'Auto', 'Personalise']
const MODE_LABELS: Record<string, string> = { Auto: "Émission automatique" };

export default function CreateRoom () {
    const [name, setName] = useState("");

    const [withRef, setWithRef] = useState(false);
    const [mode,setMode] = useState("Points");
    const [numberOfLife, setLife] = useState(3)
    const [quizzIdForModePoints, setQuizzIdForModePoints] = useState<string>("");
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
    const [withPresentator, setWithPresentator] = useState(false);
    const [numberOfParticipantMax, setNumberOfParticipantMax] = useState(10);
    const [isPrivate, setIsPrivate] = useState(false);
    const [availableQuizz, setAvailableQuizz] = useState<any[]>();
    const [password, setPassword] = useState("");
    const [availableEmissions, setAvailableEmissions] = useState<any[]>([]);
    const [selectedEmissionId, setSelectedEmissionId] = useState<any>("");



    const socket = useSocket();
    const auth = useContext(AuthContext);
    const navigate = useNavigate();

    const [username, setUsername] = useState(auth?.user?.Username ? auth.user.Username : "")

    useEffect(() => {
        if (socket){
            socket.on("roomCreated", (data)=>{
                // Le serveur renvoie maintenant success:false quand aucune room
                // n'a pu être créée, au lieu d'un roomId vers un salon fantôme.
                if (!data?.success || !data.roomId){
                    toast.error(data?.message ?? "La création du salon a échoué.");
                    return;
                }
                navigate(`/play/room/${data.roomId}`);
            })
        }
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

    const createEmission = async (mode : string) => {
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

    const handleCreate = async () =>{
        if (mode === "Personalise" && !selectedEmissionId){
            toast.warning("Choisissez une émission.");
            return;
        }
        if (socket){
            if (name.trim().length>0){
            const emission = mode === "Personalise"
                ? availableEmissions.find((e: any) => e.emission_id === selectedEmissionId)
                : await createEmission(mode);
            socket.emit("createRoom", {
                name : name,
                isPrivate: isPrivate,
                creator: username,
                password: password,
                withPresentator: withPresentator,
                withRef: withRef,
                numberOfParticipantMax: numberOfParticipantMax,
                emission,
            })
            } else {
                toast.warning("Il faut un nom pour le salon.");
            }
        }
    }

    const handleChangePrivate = () => {
        const next = !isPrivate;
        setIsPrivate(next);
        // Proposé d'office : un mot de passe généré vaut mieux qu'un "1234" (reste modifiable).
        if (next && !password) setPassword(generateRoomPassword());
    }

    const handlePresentator = () => {
        setWithPresentator((p) => !p);
    }

    const handleRef = () => {
        setWithRef((p) => !p);
    }


    const renderMore = () => {
        switch (mode) {
            case "Personalise":
                return (
                    <FormControl fullWidth>
                        <InputLabel id="select-emission-label">Choisissez une émission</InputLabel>
                        <Select
                            labelId="select-emission-label"
                            id="select-emission"
                            value={selectedEmissionId}
                            label="Choisissez une émission"
                            onChange={(e) => setSelectedEmissionId(e.target.value)}
                        >
                            {availableEmissions.map((emission: any) => (
                            <MenuItem key={emission.emission_id} value={emission.emission_id}>
                                {emission.title}
                            </MenuItem>
                            ))}
                        </Select>
                        {availableEmissions.length === 0 && (
                            <p className="filler">
                                Aucune émission disponible. <a href="/create-an-emission">Créez-en une</a>.
                            </p>
                        )}
                    </FormControl>
                )
            case "BR":
                return (
                    <div className="createRoomModeExtraColumn">
                    <FormControl fullWidth>
                        <InputLabel id="select-br-forced-type-label">Type de question forcé</InputLabel>
                        <Select
                            labelId="select-br-forced-type-label"
                            id="select-br-forced-type"
                            value={brForcedType}
                            label="Type de question forcé"
                            onChange={(e) => setBrForcedType(e.target.value)}
                        >
                            {getForcedQuestionTypeOptions().map((opt) => (
                            <MenuItem key={opt.value} value={opt.value}>{opt.title}</MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    <label className="createRoomInlineLabel">
                        Nombre de vies
                        <Input type="number" value={numberOfLife} onChange={(e)=>setLife(Number(e.target.value))}/>
                    </label>
                    <TagFilterPicker
                        onChange={({ requiredTagNames, excludedTagNames }) => {
                            setBrWantedTags(requiredTagNames);
                            setBrBlockedTags(excludedTagNames);
                        }}
                    />
                    </div>
                )
            case "Grid": {
                const gridQuizz = availableQuizz?.filter((q: any) => q.mode === "GRID") ?? [];
                return (
                    <FormControl fullWidth>
                        <InputLabel id="select-grid-quizz-label">Choisissez un quizz Grid</InputLabel>
                        <Select
                            labelId="select-grid-quizz-label"
                            id="select-grid-quizz"
                            value={quizzIdForModePoints}
                            label="Choisissez un quizz Grid"
                            onChange={(e) => setQuizzIdForModePoints(e.target.value)}
                        >
                            {gridQuizz.map((quizz: any) => (
                            <MenuItem key={quizz.quizz_id} value={quizz.quizz_id}>
                                {quizz.title}
                            </MenuItem>
                            ))}
                        </Select>
                        {gridQuizz.length === 0 && (
                            <p className="filler">
                                Aucun quizz Grid disponible. <a href="/create-a-grid-quizz">Créez-en un</a>.
                            </p>
                        )}
                    </FormControl>
                )
            }
            case "Joker": {
                const jokerQuizz: { quizz_id: number; title: string }[] = availableQuizz?.filter((q: { mode?: string }) => q.mode === "JOKER") ?? [];
                return (
                    <div className="createRoomModeExtraColumn">
                    <FormControl fullWidth>
                        <InputLabel id="select-joker-quizz-mode-label">Questions</InputLabel>
                        <Select
                            labelId="select-joker-quizz-mode-label"
                            id="select-joker-quizz-mode"
                            value={jokerQuizzMode}
                            label="Questions"
                            onChange={(e) => setJokerQuizzMode(e.target.value as "dynamic" | "existing")}
                        >
                            <MenuItem value="dynamic">Dynamique (tirées par tag)</MenuItem>
                            <MenuItem value="existing">Quizz existant</MenuItem>
                        </Select>
                    </FormControl>
                    {jokerQuizzMode === "existing" ? (
                    <FormControl fullWidth>
                        <InputLabel id="select-joker-quizz-label">Choisissez un quizz Joker en folie</InputLabel>
                        <Select
                            labelId="select-joker-quizz-label"
                            id="select-joker-quizz"
                            value={quizzIdForModePoints}
                            label="Choisissez un quizz Joker en folie"
                            onChange={(e) => setQuizzIdForModePoints(e.target.value)}
                        >
                            {jokerQuizz.map((quizz) => (
                            <MenuItem key={quizz.quizz_id} value={quizz.quizz_id}>
                                {quizz.title}
                            </MenuItem>
                            ))}
                        </Select>
                        {jokerQuizz.length === 0 && (
                            <p className="filler">
                                Aucun quizz Joker en folie disponible. <a href="/create-a-joker-quizz">Créez-en un</a>.
                            </p>
                        )}
                    </FormControl>
                    ) : (
                        <>
                        <label className="createRoomInlineLabel">
                            Nombre de questions
                            <Input
                                type="number"
                                inputProps={{ min: 15, step: 3 }}
                                value={jokerCount}
                                onChange={(e) => setJokerCount(Number(e.target.value))}
                            />
                        </label>
                        <p className="createRoomHint">
                            Questions publiques uniquement : 2/3 à choix (manches 1 et 2), 1/3 en réponse libre (manche 3), au moins 15.
                        </p>
                        <TagFilterPicker
                            onChange={({ requiredTagNames, excludedTagNames }) => {
                                setJokerWantedTags(requiredTagNames);
                                setJokerBlockedTags(excludedTagNames);
                            }}
                        />
                        </>
                    )}
                    </div>
                )
            }
            case "PickBan": {
                const pbQuizz = availableQuizz?.filter((q: any) => q.mode === "PICKANDBAN") ?? [];
                return (
                    <FormControl fullWidth>
                        <InputLabel id="select-pickban-quizz-label">Choisissez un quizz Pick &amp; Ban</InputLabel>
                        <Select
                            labelId="select-pickban-quizz-label"
                            id="select-pickban-quizz"
                            value={quizzIdForModePoints}
                            label="Choisissez un quizz Pick & Ban"
                            onChange={(e) => setQuizzIdForModePoints(e.target.value)}
                        >
                            {pbQuizz.map((quizz: any) => (
                            <MenuItem key={quizz.quizz_id} value={quizz.quizz_id}>
                                {quizz.title}
                            </MenuItem>
                            ))}
                        </Select>
                        {pbQuizz.length === 0 && (
                            <p className="filler">
                                Aucun quizz Pick &amp; Ban disponible. <a href="/create-a-pickban-quizz">Créez-en un</a>.
                            </p>
                        )}
                    </FormControl>
                )
            }
            case "Points": {
                const listQuizz = availableQuizz?.filter((q: any) => q.mode === "LIST") ?? [];
                return (
                    <div className="createRoomModeExtraColumn">
                    <FormControl fullWidth>
                        <InputLabel id="select-points-quizz-mode-label">Questions</InputLabel>
                        <Select
                            labelId="select-points-quizz-mode-label"
                            id="select-points-quizz-mode"
                            value={pointsQuizzMode}
                            label="Questions"
                            onChange={(e) => setPointsQuizzMode(e.target.value as "dynamic" | "existing")}
                        >
                            <MenuItem value="dynamic">Dynamique (tirées par tag)</MenuItem>
                            <MenuItem value="existing">Quizz existant</MenuItem>
                        </Select>
                    </FormControl>

                    {pointsQuizzMode === "existing" ? (
                        <FormControl fullWidth>
                            <InputLabel id="select-points-list-quizz-label">Choisissez un quizz</InputLabel>
                            <Select
                                labelId="select-points-list-quizz-label"
                                id="select-points-list-quizz"
                                value={quizzIdForModePoints}
                                label="Choisissez un quizz"
                                onChange={(e) => setQuizzIdForModePoints(e.target.value)}
                            >
                                {listQuizz.map((quizz: any) => (
                                <MenuItem key={quizz.quizz_id} value={quizz.quizz_id}>
                                    {quizz.title}
                                </MenuItem>
                                ))}
                            </Select>
                            {listQuizz.length === 0 && (
                                <p className="filler">
                                    Aucun quizz disponible. <a href="/create-a-quizz">Créez-en un</a>.
                                </p>
                            )}
                        </FormControl>
                    ) : (
                        <>
                        <FormControl fullWidth>
                            <InputLabel id="select-points-forced-type-label">Type de question forcé</InputLabel>
                            <Select
                                labelId="select-points-forced-type-label"
                                id="select-points-forced-type"
                                value={pointsForcedType}
                                label="Type de question forcé"
                                onChange={(e) => setPointsForcedType(e.target.value)}
                            >
                                {getForcedQuestionTypeOptions(true).map((opt) => (
                                <MenuItem key={opt.value} value={opt.value}>{opt.title}</MenuItem>
                                ))}
                            </Select>
                        </FormControl>

                        {pointsForcedType === "DCC" ? (
                            <p className="createRoomHint">Barème DCC forcé : Cash 5 / Carré 3 / Duo 1 pts.</p>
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

                        <label className="createRoomInlineLabel">
                            Nombre de manches
                            <Input type="number" value={pointsRoundCount} onChange={(e) => setPointsRoundCount(Number(e.target.value))}/>
                        </label>
                        <TagFilterPicker
                            onChange={({ requiredTagNames, excludedTagNames }) => {
                                setPointsWantedTags(requiredTagNames);
                                setPointsBlockedTags(excludedTagNames);
                            }}
                        />
                        </>
                    )}
                    </div>
                )
            }
            default:
                break;

        }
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




    return (
        <div className="createRoomPage">
            <div className="createRoomCard">
                <h1>Créer un salon</h1>

                <TextField
                    className="createRoomTitleInput"
                    label="Nom de votre salon"
                    type="text"
                    autoComplete="off"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    fullWidth
                    required
                />

                {!(auth?.user) && (
                    <TextField
                        className="createRoomTitleInput"
                        type="text"
                        label="Votre nom dans la partie"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        fullWidth
                        required
                    />
                )}

                <section className="createRoomSection">
                    <div className="createRoomOptionsGrid">
                        <label className="createRoomInlineLabel">
                            Salon privé
                            <Switch checked={isPrivate} onClick={() => handleChangePrivate()} />
                        </label>
                        <label className="createRoomInlineLabel">
                            Avec un présentateur (ne participe pas au jeu)
                            <Checkbox
                                checked={withPresentator}
                                disabled={mode === "Personalise"}
                                onClick={() => handlePresentator()}
                            />
                        </label>
                        <label className="createRoomInlineLabel">
                            Avec un arbitre pour les réponses libres
                            <Checkbox checked={withRef} onClick={() => handleRef()} />
                        </label>
                    </div>
                    {mode === "Personalise" && (
                        <p className="createRoomHint">« Avec un présentateur » est déterminé par l'option de l'émission choisie.</p>
                    )}
                    {isPrivate && (
                        <>
                            {/* En clair : l'hôte doit pouvoir le lire pour le donner aux joueurs. */}
                            <TextField
                                className="createRoomTitleInput"
                                type="text"
                                label="Mot de passe du salon"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                helperText="Au moins 4 caractères. Vous le retrouverez dans le salon pour le partager."
                                fullWidth
                                required
                            />
                            <Button onClick={() => setPassword(generateRoomPassword())}>Générer un mot de passe</Button>
                        </>
                    )}
                    <TextField
                        className="createRoomTitleInput"
                        type="number"
                        label="Nombre de participants max."
                        value={numberOfParticipantMax}
                        onChange={(e) => setNumberOfParticipantMax(Number(e.target.value))}
                    />
                </section>

                <section className="createRoomSection">
                    <h2>Déroulé</h2>
                    <div className="createRoomModeRow">
                        <FormControl className="createRoomModeSelect">
                            <InputLabel id="demo-simple-select-label">Mode</InputLabel>
                            <Select
                                labelId="demo-simple-select-label"
                                id="demo-simple-select"
                                value={mode || "mode"}
                                label="Mode"
                                onChange={(e) => {setMode(e.target.value)}}
                            >
                            {Mode.map((mode: string) => (
                                <MenuItem key={mode} value={mode} >
                                {MODE_LABELS[mode] ?? mode}
                                </MenuItem>
                            ))}
                            </Select>
                        </FormControl>
                        {mode !== "Auto" && <div className="createRoomModeExtra">{renderMore()}</div>}
                    </div>
                    {mode === "Auto" && (
                        <AutoEmissionForm
                            value={autoEmission}
                            onChange={(next) => {
                                // Un modèle avec présentateur coche la case (modifiable ensuite).
                                if (next.hostModeEnabled !== autoEmission.hostModeEnabled) setWithPresentator(next.hostModeEnabled);
                                setAutoEmission(next);
                            }}
                        />
                    )}
                </section>

                <div className="createRoomActions">
                    {mode === "Auto" && autoEmissionProblems(autoEmission).length > 0 && (
                        <p className="createRoomHint">Corrigez les étapes signalées pour créer le salon.</p>
                    )}
                    <Button
                        className="createRoomButton"
                        variant="contained"
                        disabled={mode === "Auto" && autoEmissionProblems(autoEmission).length > 0}
                        onClick={() => handleCreate()}
                    >Créer le salon</Button>
                </div>
            </div>
        </div>
    )
}
