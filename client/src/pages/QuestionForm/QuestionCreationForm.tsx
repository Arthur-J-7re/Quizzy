import { useContext, useEffect, useMemo, useState } from "react";
import Button from "@mui/material/Button";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { DUPLICATE_STATE_KEY } from "shared-types";
import SaveRounded from "@mui/icons-material/SaveRounded";
import SendRounded from "@mui/icons-material/SendRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import AttachToLibrarySelect from "../../component/CreateQuestion/AttachToLibrarySelect";
import submitQuestion from "../../component/CreateQuestion/submitQuestion";
import { QUESTION_MODES, QuestionFormFields, QuestionTagsField, questionFieldsCardCount } from "../../component/CreateQuestion/QuestionFormFields";
import { QuestionPreview } from "../../component/CreateQuestion/QuestionPreview";
import {
    buildPayload,
    draftChecklist,
    draftFromSeed,
    type QuestionDraft,
    type QuestionSeed,
} from "../../component/CreateQuestion/questionDraft";
import DuplicateButton from "../../component/DuplicateButton/DuplicateButton";
import { CreationCard, CreationPage, OtherActionsCard, SaveCard } from "../../component/CreationLayout/CreationLayout";
import { confirmDialog, toast } from "../../fx/toast";
import { useHotkey } from "../../fx/hooks";
import "../CommonCss.css";
import "./QuestionForm.css";
import "./QuestionCreation.css";
import { ROUTES } from "../../routes";

const QUESTION_STATUS_LABELS: Record<string, string> = {
    private: "Privée",
    pending: "En attente de modération",
    approved: "Publique (validée)",
    rejected: "Refusée",
};

/**
 * Création et modification d'une question (6 formats). Formulaire à gauche ;
 * à droite, colonne collante : ce qui manque encore et les boutons
 * d'enregistrement (Ctrl+S) en haut, toujours visibles, puis l'aperçu côté joueur.
 */
export function QuestionCreationForm() {
    const location = useLocation();
    const navigate = useNavigate();
    const auth = useContext(AuthContext);
    const userId = auth?.user?.id || 0;
    const { question_id: questionIdParam } = useParams();

    // Ouverture directe (nouvel onglet, lien partagé) : pas de location.state,
    // la question est chargée depuis l'id de l'URL.
    const [question, setQuestion] = useState<QuestionSeed | undefined>(location.state?.question);
    const [loadingQuestion, setLoadingQuestion] = useState(false);
    useEffect(() => {
        if (question || !questionIdParam) return;
        setLoadingQuestion(true);
        makeRequest(`/question/by-ids?ids=${questionIdParam}`)
            .then((qs: QuestionSeed[]) => setQuestion(qs?.[0]))
            .catch((e) => console.error("Erreur lors du chargement de la question", e))
            .finally(() => setLoadingQuestion(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [questionIdParam]);

    // Point de départ : la question modifiée, ou la copie apportée par
    // « Dupliquer » (sans identifiant : elle sera créée, pas mise à jour).
    const [draft, setDraft] = useState<QuestionDraft>(() => draftFromSeed(question ?? location.state?.[DUPLICATE_STATE_KEY]));
    const patch = (next: Partial<QuestionDraft>) => setDraft((d) => ({ ...d, ...next }));
    // La question chargée après coup (fetch ci-dessus) remplit le formulaire.
    useEffect(() => {
        if (question) setDraft(draftFromSeed(question));
    }, [question]);

    const questionId: number = question?.question_id || 0;
    const editing = Boolean(question);
    // Statut de modération : une question démarre « private » et ne devient
    // publique qu'après validation admin (cf. « Demander la publication »).
    const [status, setStatus] = useState<string>("private");
    useEffect(() => setStatus(question?.status ?? "private"), [question]);
    // Rattachement à des thèmes / quizz Liste : seulement à la création.
    const [themeIds, setThemeIds] = useState<number[]>([]);
    const [quizzListIds, setQuizzListIds] = useState<number[]>([]);
    const [folderId, setFolderId] = useState<number | "">("");

    const checklist = useMemo(() => draftChecklist(draft), [draft]);
    const missing = checklist.filter((c) => !c.ok);
    const ready = missing.length === 0;
    const [saving, setSaving] = useState(false);

    const save = async (publish: boolean) => {
        if (saving) return;
        if (!ready) {
            toast.warning(`Il manque encore : ${missing.map((m) => m.label.toLowerCase()).join(", ")}.`);
            return;
        }
        setSaving(true);
        try {
            await submitQuestion(questionId, buildPayload(draft, userId), () => navigate(-1), { themeIds, quizzListIds, publish, ...(folderId === "" ? {} : { folder_id: folderId }) });
        } finally {
            setSaving(false);
        }
    };
    useHotkey("mod+s", (e) => {
        e.preventDefault();
        void save(false);
    }, { enabled: Boolean(auth?.user), allowInInputs: true });

    const requestPublication = async () => {
        const response = await makeRequest(`/question/${questionId}/request-publication`, "POST");
        if (response.success) {
            setStatus("pending");
            toast.success("Demande de publication envoyée");
        }
    };

    const deleteQuestion = async () => {
        const ok = await confirmDialog({
            title: "Supprimer cette question ?",
            message: "Elle sera aussi retirée des quizz et thèmes qui l'utilisent. Cette action est définitive.",
            danger: true,
        });
        if (!ok) return;
        const response = await makeRequest("/question?question_id=" + questionId, "DELETE");
        if (response.success) {
            toast.success("Question supprimée");
            navigate(-1);
        }
    };

    if (!auth?.user) {
        return (
            <div className="qfPage">
                <div className="qfEmpty">
                    <h1>Connecte-toi pour créer une question</h1>
                    <Button className="Button" onClick={() => navigate(ROUTES.login)}>Page de connexion</Button>
                </div>
            </div>
        );
    }

    if (questionIdParam && !question) {
        return (
            <div className="qfPage">
                <div className="qfEmpty">
                    <h1>{loadingQuestion ? "Chargement de la question…" : "Cette question n'existe pas ou n'est pas accessible."}</h1>
                </div>
            </div>
        );
    }

    const mode = QUESTION_MODES.find((m) => m.key === draft.mode) ?? QUESTION_MODES[0];

    return (
        <CreationPage help="question"
            kicker="Bibliothèque · Question"
            title={editing ? "Modifier la question" : "Créer une question"}
            meta={editing && (
                <>
                    <span className="qfModeBadge">{mode.icon} {mode.label}</span>
                    <span className={`qfStatus status-${status}`}>{QUESTION_STATUS_LABELS[status] ?? status}</span>
                </>
            )}
            side={<>
                <SaveCard
                    checklist={checklist}
                    notice={editing && status === "rejected" && question?.rejectionReason && (
                        <p className="qfRejection">Motif du refus : {question.rejectionReason}</p>
                    )}
                    hint={!editing && "Privée : visible par toi seul, utilisable dans tes quizz. Publier : un admin vérifie la question avant qu'elle soit visible par tous."}
                >
                    <Button
                        className={`Button${ready ? " fxPulse" : ""}`}
                        disabled={saving}
                        onClick={() => void save(false)}
                        startIcon={<SaveRounded />}
                    >
                        {saving ? "Enregistrement…" : editing ? "Enregistrer" : "Enregistrer (privée)"}
                        <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Ctrl</kbd><kbd className="fxKbd">S</kbd></span>
                    </Button>
                    {!editing && (
                        <Button className="Button outline" disabled={saving} onClick={() => void save(true)} startIcon={<SendRounded />}>
                            Enregistrer et publier
                        </Button>
                    )}
                    {editing && (status === "private" || status === "rejected") && (
                        <Button className="Button outline" onClick={() => void requestPublication()} startIcon={<SendRounded />}>
                            Demander la publication
                        </Button>
                    )}
                </SaveCard>
                <div className="qfSideCard">
                    <h3 className="qfSideTitle">Aperçu joueur</h3>
                    <QuestionPreview draft={draft} />
                </div>
            </>}
        >
            <QuestionFormFields draft={draft} patch={patch} editing={editing} />

            <CreationCard step={questionFieldsCardCount(editing) + 1} title="Rangement">
                <QuestionTagsField draft={draft} patch={patch} />
                {!editing && (
                    <div className="qfField">
                        <span className="qfLabel">Ajouter directement à…</span>
                        <AttachToLibrarySelect
                            themeIds={themeIds}
                            setThemeIds={setThemeIds}
                            quizzListIds={quizzListIds}
                            setQuizzListIds={setQuizzListIds}
                            folderId={folderId}
                            setFolderId={setFolderId}
                        />
                    </div>
                )}
            </CreationCard>

            {editing && (
                <OtherActionsCard text="Dupliquer crée une copie modifiable. La suppression est définitive.">
                    <DuplicateButton source={question} idKey="question_id" createRoute={ROUTES.questionNew} />
                    <Button className="Button destructive" onClick={() => void deleteQuestion()} startIcon={<DeleteOutlineRounded />}>
                        Supprimer
                    </Button>
                </OtherActionsCard>
            )}
        </CreationPage>
    );
}
