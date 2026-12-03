import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import Button from "@mui/material/Button";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { DUPLICATE_STATE_KEY, levelColor } from "shared-types";
import ChecklistRounded from "@mui/icons-material/ChecklistRounded";
import KeyboardRounded from "@mui/icons-material/KeyboardRounded";
import ViewQuiltRounded from "@mui/icons-material/ViewQuiltRounded";
import ThumbsUpDownRounded from "@mui/icons-material/ThumbsUpDownRounded";
import PestControlRounded from "@mui/icons-material/PestControlRounded";
import TipsAndUpdatesRounded from "@mui/icons-material/TipsAndUpdatesRounded";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import RadioButtonUncheckedRounded from "@mui/icons-material/RadioButtonUncheckedRounded";
import SaveRounded from "@mui/icons-material/SaveRounded";
import SendRounded from "@mui/icons-material/SendRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import AttachToLibrarySelect from "../../component/CreateQuestion/AttachToLibrarySelect";
import submitQuestion from "../../component/CreateQuestion/submitQuestion";
import { ChipListInput, ModeEditor } from "../../component/CreateQuestion/QuestionEditors";
import { QuestionPreview } from "../../component/CreateQuestion/QuestionPreview";
import {
    MAX_TAGS,
    buildPayload,
    draftChecklist,
    draftFromSeed,
    type QuestionDraft,
    type QuestionSeed,
    type QuestionMode,
} from "../../component/CreateQuestion/questionDraft";
import DuplicateButton from "../../component/DuplicateButton/DuplicateButton";
import { confirmDialog, toast } from "../../fx/toast";
import { useHotkey } from "../../fx/hooks";
import "../CommonCss.css";
import "./QuestionForm.css";
import "./QuestionCreation.css";

const QUESTION_MODES: { key: QuestionMode; label: string; desc: string; icon: ReactNode }[] = [
    { key: "QCM", label: "QCM", desc: "4 propositions, une bonne", icon: <ChecklistRounded /> },
    { key: "FREE", label: "Réponse libre", desc: "Le joueur tape sa réponse", icon: <KeyboardRounded /> },
    { key: "DCC", label: "Duo / Carré / Cash", desc: "2, 4 ou aucune proposition", icon: <ViewQuiltRounded /> },
    { key: "VF", label: "Vrai ou faux", desc: "Une affirmation à juger", icon: <ThumbsUpDownRounded /> },
    { key: "INTRUS", label: "Intrus", desc: "7 entrées, une fausse", icon: <PestControlRounded /> },
    { key: "FACE_A_FACE", label: "Face à face", desc: "4 indices de plus en plus faciles", icon: <TipsAndUpdatesRounded /> },
];

const LEVEL_LABELS = { green: "Facile", orange: "Moyen", red: "Difficile" } as const;

const QUESTION_STATUS_LABELS: Record<string, string> = {
    private: "Privée",
    pending: "En attente de modération",
    approved: "Publique (validée)",
    rejected: "Refusée",
};

function Card({ step, title, children, aside }: { step?: number; title: string; children: ReactNode; aside?: ReactNode }) {
    return (
        <section className="qfCard">
            <header className="qfCardHead">
                {step !== undefined && <span className="qfStep">{step}</span>}
                <h2>{title}</h2>
                {aside}
            </header>
            {children}
        </section>
    );
}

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
            await submitQuestion(questionId, buildPayload(draft, userId), () => navigate(-1), { themeIds, quizzListIds, publish });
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
                    <Button className="Button" onClick={() => navigate("/login")}>Page de connexion</Button>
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

    const color = levelColor(draft.level);
    const mode = QUESTION_MODES.find((m) => m.key === draft.mode) ?? QUESTION_MODES[0];
    let step = 0;

    return (
        <div className="qfPage">
            <header className="qfHead">
                <span className="qfKicker">Bibliothèque · Question</span>
                <h1>{editing ? "Modifier la question" : "Créer une question"}</h1>
                {editing && (
                    <div className="qfHeadMeta">
                        <span className="qfModeBadge">{mode.icon} {mode.label}</span>
                        <span className={`qfStatus status-${status}`}>{QUESTION_STATUS_LABELS[status] ?? status}</span>
                    </div>
                )}
            </header>

            <div className="qfLayout">
                <div className="qfMain">
                    {!editing && (
                        <Card step={++step} title="Format">
                            <div className="qfModes" role="radiogroup" aria-label="Format de la question">
                                {QUESTION_MODES.map((m) => (
                                    <button
                                        type="button"
                                        key={m.key}
                                        role="radio"
                                        aria-checked={draft.mode === m.key}
                                        className={`qfMode${draft.mode === m.key ? " on" : ""}`}
                                        onClick={() => patch({ mode: m.key })}
                                    >
                                        <span className="qfModeIcon" aria-hidden>{m.icon}</span>
                                        <span className="qfModeLabel">{m.label}</span>
                                        <span className="qfModeDesc">{m.desc}</span>
                                    </button>
                                ))}
                            </div>
                        </Card>
                    )}

                    <Card step={++step} title="La question">
                        <label className="qfField">
                            <span className="qfLabel">{draft.mode === "FACE_A_FACE" ? "Nom interne" : "Intitulé"}</span>
                            <textarea
                                className="qfInput qfTextarea qfTitleInput"
                                rows={2}
                                autoFocus={!editing}
                                value={draft.title}
                                placeholder={draft.mode === "VF" ? "Ex. « La tour Eiffel a été repeinte en rouge à sa construction. »" : "Ex. « Quelle est la capitale de l'Australie ? »"}
                                onChange={(e) => patch({ title: e.target.value })}
                            />
                            {draft.mode === "FACE_A_FACE" && (
                                <span className="qfHelp">Jamais montré aux joueurs : ils ne voient que les 4 indices.</span>
                            )}
                        </label>
                        <div className="qfField">
                            <span className="qfLabel" id="qf-level">
                                Difficulté <span className={`qfLevelName lvl-${color}`}>{draft.level} · {LEVEL_LABELS[color]}</span>
                            </span>
                            <div className="qfLevels" role="radiogroup" aria-labelledby="qf-level">
                                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                                    <button
                                        type="button"
                                        key={n}
                                        role="radio"
                                        aria-checked={draft.level === n}
                                        aria-label={`Niveau ${n}`}
                                        className={`qfLevel lvl-${levelColor(n)}${n <= draft.level ? " filled" : ""}${n === draft.level ? " on" : ""}`}
                                        onClick={() => patch({ level: n })}
                                        data-sfx="off"
                                    >
                                        {n}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </Card>

                    <Card step={++step} title="Réponses">
                        <ModeEditor draft={draft} patch={patch} />
                    </Card>

                    <Card step={++step} title="Rangement">
                        <div className="qfField">
                            <span className="qfLabel">Tags</span>
                            <ChipListInput
                                values={draft.tags}
                                onChange={(tags) => patch({ tags })}
                                placeholder="Ex. histoire, cinéma… puis Entrée"
                                label="Ajouter un tag"
                                max={MAX_TAGS}
                            />
                            <span className="qfHelp">Les tags servent au tirage des questions dans les modes aléatoires.</span>
                        </div>
                        {!editing && (
                            <div className="qfField">
                                <span className="qfLabel">Ajouter directement à…</span>
                                <AttachToLibrarySelect
                                    themeIds={themeIds}
                                    setThemeIds={setThemeIds}
                                    quizzListIds={quizzListIds}
                                    setQuizzListIds={setQuizzListIds}
                                />
                            </div>
                        )}
                    </Card>

                    {editing && (
                        <section className="qfCard qfDanger">
                            <div>
                                <h2>Autres actions</h2>
                                <p>Dupliquer crée une copie modifiable. La suppression est définitive.</p>
                            </div>
                            <div className="qfDangerActions">
                                <DuplicateButton source={question} idKey="question_id" createRoute="/create-a-question" />
                                <Button className="Button destructive" onClick={() => void deleteQuestion()} startIcon={<DeleteOutlineRounded />}>
                                    Supprimer
                                </Button>
                            </div>
                        </section>
                    )}
                </div>

                <aside className="qfSide">
                    <div className="qfSideCard">
                        <h3 className="qfSideTitle">
                            Avant d'enregistrer
                            <span className="qfCount">{checklist.length - missing.length} / {checklist.length}</span>
                        </h3>
                        <ul className="qfChecklist">
                            {checklist.map((c) => (
                                <li key={c.label} className={c.ok ? "ok" : ""}>
                                    {c.ok ? <CheckCircleRounded fontSize="small" /> : <RadioButtonUncheckedRounded fontSize="small" />}
                                    {c.label}
                                </li>
                            ))}
                        </ul>
                        <div className="qfProgress" aria-hidden>
                            <span style={{ width: `${((checklist.length - missing.length) / checklist.length) * 100}%` }} />
                        </div>

                        {editing && status === "rejected" && question?.rejectionReason && (
                            <p className="qfRejection">Motif du refus : {question.rejectionReason}</p>
                        )}

                        <div className="qfActions">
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
                        </div>
                        {!editing && (
                            <p className="qfSideHint">
                                Privée : visible par toi seul, utilisable dans tes quizz. Publier : un admin vérifie la question avant qu'elle soit visible par tous.
                            </p>
                        )}
                    </div>
                    <div className="qfSideCard">
                        <h3 className="qfSideTitle">Aperçu joueur</h3>
                        <QuestionPreview draft={draft} />
                    </div>

                </aside>
            </div>
        </div>
    );
}
