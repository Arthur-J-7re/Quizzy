import { Button, FormControl, InputLabel, MenuItem, Select, Slider, Switch, TextField } from "@mui/material";
import { QuizzModeNav } from "../../component/QuizzModeNav/QuizzModeNav"
import { useNavigate, useLocation, useParams } from "react-router-dom"
import { useContext, useEffect, useState, useCallback } from "react";
import { AuthContext } from "../../context/authentContext";
import "../CommonCss.css";
import "../../component/Card/Card.css";
import "./QuizzForm.css";
import makeRequest from "../../tools/requestScheme";
import { getForcedQuestionTypeOptions } from "../../tools/props/Props";
import { getQuestionModeLabel } from "../../tools/text/text";
import { useQuestionPicker } from "../../tools/hooks/useQuestionPicker";
import QuestionPicker from "../../component/QuestionPicker/QuestionPicker";
import { modesForForcedType } from "../../component/CreateQuestion/questionDraft";
import AutoFillPanel from "../../component/AutoFill/AutoFillPanel";
import PublicationBlockedNotice from "../../component/PublicationStatus/PublicationBlockedNotice";


import CloseRounded from "@mui/icons-material/CloseRounded";
import { DUPLICATE_STATE_KEY } from "shared-types";
import DuplicateButton from "../../component/DuplicateButton/DuplicateButton";
import { CreationCard, CreationPage, OtherActionsCard, SaveCard } from "../../component/CreationLayout/CreationLayout";
import SaveRounded from "@mui/icons-material/SaveRounded";
import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded";
import { confirmDialog, errorMessage, toast } from "../../fx/toast";
import { ROUTES, isEditPath } from "../../routes";
export function QuizzCreation () {
    const navigate = useNavigate();
    const location = useLocation();
    const { quizz_id: quizzIdParam } = useParams();
    // Modification = adresse en …/:quizz_id/modifier, y compris ouverte directement par son id.
    const isModifying = isEditPath(location.pathname);
    // Précédence des opérateurs : `a && b || c` groupe comme `(a && b) || c`, donc
    // avec `b` une comparaison (un booléen), l'ancienne expression valait `true`
    // (pas le quizz) au premier rendu en édition — le cache de sélection du
    // picker de questions n'avait alors aucun id à résoudre via /question/by-ids.
    const [quizz, setQuizz] = useState(
        (location.state?.quizz && isModifying)
            ? location.state.quizz
            // Création : copie éventuelle (bouton « Dupliquer »), sinon formulaire vide.
            : (location.state?.[DUPLICATE_STATE_KEY] ?? { title: "", Private: false, questions: [], tags: [] })
    );
    const [creating, setCreating] = useState(!isModifying);
    const [loadingQuizz, setLoadingQuizz] = useState(false);
    const [quizzNotFound, setQuizzNotFound] = useState(false);

    // Ouverture directe (nouvel onglet, ctrl/cmd/molette-clic, lien partagé) :
    // pas de location.state dans ce cas, on résout le quizz depuis l'id de
    // l'URL — l'effet de resynchronisation plus bas s'occupe ensuite de
    // repeupler le formulaire dès que `quizz` change.
    useEffect(() => {
        if (quizz?.quizz_id || !quizzIdParam) return;
        setLoadingQuizz(true);
        makeRequest(`/quizz/by-ids?ids=${quizzIdParam}`)
            .then((qs: any[]) => {
                if (qs && qs[0]) setQuizz(qs[0]);
                else setQuizzNotFound(true);
            })
            .catch(() => setQuizzNotFound(true))
            .finally(() => setLoadingQuizz(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [quizzIdParam]);

    const auth = useContext(AuthContext);
    const user_id = auth?.user?.id || "0";
    const picker = useQuestionPicker();
    const [title, setTitle] = useState(quizz?.title || "");

    const [isPrivate, setPrivate] = useState(quizz?.private ?? true);
    // Cf. ROADMAP.md, Phase 3 : la publication demandée peut rester bloquée
    // si des questions référencées ne sont pas approuvées.
    const [blockedCount, setBlockedCount] = useState(0);
    useEffect(() => {
        if (isPrivate || !quizz?.quizz_id) {
            setBlockedCount(0);
            return;
        }
        let cancelled = false;
        makeRequest(`/quizz/${quizz.quizz_id}/publication-status`)
            .then((status) => { if (!cancelled) setBlockedCount(status.blockedCount ?? 0); })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [isPrivate, quizz?.quizz_id]);
    const [answerSeconds, setAnswerSeconds] = useState(quizz?.answerDurationMs ? quizz.answerDurationMs / 1000 : 20);
    const [forcedType, setForcedType] = useState(quizz?.forcedType || "ALL");
    const [correctPoints, setCorrectPoints] = useState(quizz?.scoring?.correctPoints ?? 1);
    const [wrongPoints, setWrongPoints] = useState(quizz?.scoring?.wrongPoints ?? 0);
    const [selectedQuestions, setSelectedQuestions] = useState<any[]>([]);
    const [tags, setTags] = useState<string[]>(quizz?.tags || []);

    const handleDragStart = (event: React.DragEvent<HTMLDivElement>, index: number) => {
        event.dataTransfer.setData("index", index.toString());
    };

    const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault(); // Permet le drop
    };

    const handleDrop = (event: React.DragEvent<HTMLDivElement>, newIndex: number) => {
        event.preventDefault();
        const oldIndex = Number(event.dataTransfer.getData("index"));
        // Réorganise la liste des questions
        setSelectedQuestions((prevQuestions) => {
            const updatedQuestions = [...prevQuestions];
            const [movedQuestion] = updatedQuestions.splice(oldIndex, 1);
            updatedQuestions.splice(newIndex, 0, movedQuestion);
            return updatedQuestions;
        });
    };


    useEffect(() => {
        if (!isModifying || quizz?.quizz_id) return;
        if (quizzIdParam) {
            if (quizzNotFound) navigate(ROUTES.quizzNew());
            return;
        }
        navigate(ROUTES.quizzNew());
    }, [quizz?.quizz_id, isModifying, quizzIdParam, quizzNotFound, navigate]);

    useEffect(()=>{
        setTitle(quizz?.title || "");
        setTags(quizz?.tags || []);
        setPrivate(quizz?.private ?? true);
        setAnswerSeconds(quizz?.answerDurationMs ? quizz.answerDurationMs / 1000 : 20);
        setForcedType(quizz?.forcedType || "ALL");
        setCorrectPoints(quizz?.scoring?.correctPoints ?? 1);
        setWrongPoints(quizz?.scoring?.wrongPoints ?? 0);
        // Création tant que le quizz n'a pas d'identifiant (une copie a un titre mais pas d'id).
        setCreating(!quizz?.quizz_id);
    }, [quizz]);

    // Résolution ponctuelle des questions déjà sélectionnées (édition), une
    // seule fois par quizz chargé (clé sur quizz_id) — indépendante du picker
    // et de son cache, qui eux évoluent avec les filtres : les rebrancher ici
    // écraserait la sélection/l'ordre à chaque changement de filtre.
    useEffect(() => {
        const ids: number[] = quizz?.questions ?? [];
        if (ids.length === 0) return;
        let cancelled = false;
        makeRequest(`/question/by-ids?ids=${ids.join(",")}`).then((qs: any[]) => {
            if (cancelled || !qs) return;
            const ordered = ids
                .map((id) => qs.find((q) => q.question_id === Number(id)))
                .filter((q): q is any => q !== undefined);
            setSelectedQuestions(ordered);
        });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [quizz?.quizz_id]);


    /** Bascule une question (par id) entre le vivier du picker et la sélection du quizz. */
    const toggleQuestionById = useCallback((question_id: number) => {
        setSelectedQuestions(prev => {
            const found = prev.some(q => q.question_id === question_id);
            if (found) {
                return prev.filter(q => q.question_id !== question_id);
            }
            const question = picker.results.find((r: any) => r.question_id === question_id);
            return question ? [...prev, question] : prev;
        });
    }, [picker.results]);

    const removeSelectedQuestion = useCallback((question_id: number) => {
        setSelectedQuestions(prev => prev.filter(q => q.question_id !== question_id));
    }, []);

    const addTag = (tag : string) => {
        if (!tags.includes(tag) && tags.length < 5) {
            setTags([...tags, tag]);
        }
    };

    const removeTag = (tagToRemove : string) => {
        setTags(tags.filter(tag => tag !== tagToRemove));
    };

    const changePrivate = () =>{
        setPrivate(!isPrivate);
    };

    const validateQuizz = () => {
        if (!title.trim()) {
            toast.warning("Il faut un nom pour le quizz !");
            return false;
        }

        if (selectedQuestions.length === 0) {
            toast.warning("Il faut au moins une question !");
            return false;
        }


        return true;
    }

    const deleteQuizz = async () => {
        const confirmation = await confirmDialog({ title: "Supprimer ce quizz ?", message: "Cette action est définitive.", danger: true });
        if (confirmation) {
            const response = await makeRequest("/quizz", "DELETE", {quizz_id : quizz.quizz_id});
            if (response.success){
                toast.success("Quizz supprimé");
                navigate(-1)
            }
        }
    };

    const endTask = () =>{
        if (creating) toast.success("Quizz créé !", { celebrate: true });
        else toast.success("Quizz mis à jour");
        navigate(-1);
    }

    // Défi : enregistrer d'abord, puis proposer ; un refus (questions pas encore publiques…) laisse le quizz enregistré.
    const proposeChallenge = async (quizzId: number) => {
        try {
            await makeRequest(`/quizz/${quizzId}/propose-challenge`, "POST");
            toast.success("Défi proposé : il passe en modération.", { celebrate: true });
        } catch (err) {
            toast.error(errorMessage(err, "Le défi n'a pas pu être proposé."), { title: "Quizz enregistré, défi refusé" });
        }
        navigate(-1);
    };

    const challenge: string = quizz?.challenge ?? "none";

    const sendData = async (propose = false) => {
        if (validateQuizz()) {
            const questionList = selectedQuestions.map((question) => question.question_id);
            if (creating){
                const retour = await makeRequest("/quizz/create", "POST", {
                    mode: "LIST",
                    creator: user_id,
                    title: title,
                    private: isPrivate,
                    tags: tags,
                    questions: questionList,
                    questionList: questionList,
                    answerDurationMs: answerSeconds * 1000,
                    forcedType: forcedType,
                    scoring: { correctPoints: correctPoints, wrongPoints: wrongPoints }
                });
                if (retour.success){
                    if (propose) await proposeChallenge(retour.quizz_id);
                    else endTask();
                }
            } else {
                const retour = await makeRequest("/quizz/update", "PUT", {
                    mode: "LIST",
                    quizz_id: quizz.quizz_id,
                    creator: user_id,
                    title: title,
                    private: isPrivate,
                    tags: tags,
                    questions: questionList,
                    questionList: questionList,
                    answerDurationMs: answerSeconds * 1000,
                    forcedType: forcedType,
                    scoring: { correctPoints: correctPoints, wrongPoints: wrongPoints }
                });
                if (retour.success){
                    if (propose) await proposeChallenge(quizz.quizz_id);
                    else endTask();
                }
            }
        }
    };

    if (isModifying && quizzIdParam && !quizz?.quizz_id) {
        return (
            <div className="quizzCreationPage">
                <div className="quizzCreationContent">
                    <h1>{loadingQuizz ? "Chargement du quizz…" : "Ce quizz n'existe pas ou n'est pas accessible."}</h1>
                </div>
            </div>
        );
    }

    if (!auth?.user) {
        return (
            <div className="quizzCreationPage">
                <div className='PleaseLogin'>
                    <h1>Veuillez-vous inscrire pour pouvoir créer un quizz</h1>
                    <Button className='linkLogin' onClick={() => navigate(ROUTES.login)}>Page de connexion !</Button>
                </div>
            </div>
        );
    }

    let step = 0;
    return (
        <CreationPage help="quizz"
            kicker="Bibliothèque · Quizz"
            title={creating ? "Créer un quizz « Liste »" : "Modifier le quizz"}
            intro="Choisissez librement des questions et l'ordre dans lequel elles seront posées."
            side={
                <SaveCard
                    checklist={[
                        { label: "Un titre", ok: Boolean(title?.trim()) },
                        { label: "Au moins une question", ok: selectedQuestions.length > 0 },
                    ]}
                    notice={challenge !== "none" ? (
                        <span className="quizzChallengeNotice">
                            {challenge === "approved" && "Ce quizz est un défi en ligne : le modifier le renverra en modération."}
                            {challenge === "pending" && "Défi en attente de modération : le modifier le laisse en attente."}
                            {challenge === "rejected" && `Défi refusé${quizz?.challengeRejectReason ? ` : ${quizz.challengeRejectReason}` : ""}. Corrige-le et propose-le à nouveau.`}
                        </span>
                    ) : undefined}
                >
                    <Button className="Button" onClick={() => sendData()} startIcon={<SaveRounded />}>
                        {creating ? "Créer le quizz" : "Enregistrer le quizz"}
                    </Button>
                    {challenge !== "pending" && challenge !== "approved" && (
                        <Button className="Button outline" onClick={() => sendData(true)} startIcon={<EmojiEventsRounded />}>
                            {creating ? "Créer et proposer en défi" : "Enregistrer et proposer en défi"}
                        </Button>
                    )}
                </SaveCard>
            }
        >
            {creating && <QuizzModeNav step={++step} />}
            <CreationCard step={++step} title="Général">
                <TextField
                    label="Titre du quizz"
                    value={title || ''}
                    onChange={(e) => setTitle(e.target.value)}
                    fullWidth
                />
                <label className="quizzInlineLabel">
                    Privé
                    <Switch
                        checked={isPrivate}
                        className='isPrivate'
                        onClick={() => changePrivate()}
                    />
                </label>
                <PublicationBlockedNotice key={blockedCount} blockedCount={blockedCount} entityLabel="quizz" sendUrl={quizz?.quizz_id ? `/quizz/${quizz.quizz_id}/request-publication` : undefined} />
                <label className="quizzSliderLabel" id="answerDurationLabel">
                    Temps de réponse par question : {answerSeconds} s
                    <Slider
                        value={answerSeconds}
                        min={5}
                        max={60}
                        step={5}
                        aria-labelledby="answerDurationLabel"
                        onChange={(_, v) => setAnswerSeconds(v as number)}
                    />
                </label>
                <FormControl fullWidth>
                    <InputLabel>Type de question forcé</InputLabel>
                    <Select
                        value={forcedType}
                        label="Type de question forcé"
                        onChange={(e) => setForcedType(e.target.value)}
                    >
                        {getForcedQuestionTypeOptions().map((opt) => (
                            <MenuItem key={opt.value} value={opt.value}>{opt.title}</MenuItem>
                        ))}
                    </Select>
                </FormControl>
            </CreationCard>

            <CreationCard step={++step} title="Barème">
                <TextField
                    label="Points par bonne réponse"
                    type="number"
                    value={correctPoints}
                    onChange={(e) => setCorrectPoints(Number(e.target.value))}
                />
                <TextField
                    label="Points par mauvaise réponse"
                    type="number"
                    value={wrongPoints}
                    onChange={(e) => setWrongPoints(Number(e.target.value))}
                />
            </CreationCard>

            <CreationCard step={++step} title="Questions disponibles">
                <AutoFillPanel
                    profile="LIST"
                    forcedType={forcedType}
                    current={{ ids: selectedQuestions.map((q) => q.question_id) }}
                    onFilled={(questions) => setSelectedQuestions((prev) => [...prev, ...questions])}
                />
                <QuestionPicker
                    results={picker.results}
                    folders={picker.folders}
                    filter={picker.filter}
                    onFilterChange={picker.setFilter}
                    loading={picker.loading}
                    selectedIds={selectedQuestions.map((q) => q.question_id)}
                    onToggle={toggleQuestionById}
                    onCreate={(q) => setSelectedQuestions((prev) => [...prev, q])}
                    allowedModes={modesForForcedType(forcedType)}
                    createTargetLabel="au quizz"
                />
            </CreationCard>

            <CreationCard step={++step} title={<>Questions du quizz ({selectedQuestions.length})</>}>
                <p className="quizzHint">Glissez-déposez une question pour changer l'ordre dans lequel elles seront posées.</p>
                {selectedQuestions.length > 0 ? (
                    <div className="quizzQuestionList">
                        {selectedQuestions.map((question, index) => (
                            <div
                                key={question.question_id}
                                draggable
                                onDragStart={(event) => handleDragStart(event, index)}
                                onDragOver={handleDragOver}
                                onDrop={(event) => handleDrop(event, index)}
                                onClick={() => removeSelectedQuestion(question.question_id)}
                                style={{ cursor: "grab" }}
                                className="quizzQuestionChip picked"
                            >
                                {question.title}
                                <span className={"mode type-" + String(question.mode).toLowerCase()}>
                                    {getQuestionModeLabel(question.mode)}
                                </span>
                            </div>
                        ))}
                    </div>
                ) : (
                    <h2 className="filler">Sélectionnez des questions pour votre quizz !</h2>
                )}
            </CreationCard>

            <CreationCard step={++step} title={<>Tags ({tags?.length ?? 0}/5)</>}>
                <div className='quizzTagList'>
                    {tags?.map(tag => (
                    <span key={tag} onClick={() => removeTag(tag)} className="quizzTagChip">
                        {tag} <CloseRounded fontSize="inherit" style={{ verticalAlign: "-2px" }} />
                    </span>
                    ))}
                </div>
                {tags?.length < 5 ? (
                    <input
                    type="text"
                    className="quizzTagInput"
                    onKeyDown={(e) => {
                        const inputElement = e.target as HTMLInputElement;
                        if (e.key === "Enter" && inputElement.value.trim()) {
                        addTag(inputElement.value.trim());
                        inputElement.value = "";
                        }
                    }}
                    placeholder="Ajouter un tag"
                    />
                ) : (
                    <p className="quizzTagLimit">Maximum 5 tags atteints</p>
                )}
            </CreationCard>

            {!creating && (
                <OtherActionsCard text="Dupliquer crée une copie modifiable. La suppression est définitive.">
                    <DuplicateButton source={quizz} idKey="quizz_id" createRoute={ROUTES.quizzNew()} />
                    <Button className="Button destructive" onClick={() => deleteQuizz()}>Supprimer le quizz</Button>
                </OtherActionsCard>
            )}
        </CreationPage>
    );
};
