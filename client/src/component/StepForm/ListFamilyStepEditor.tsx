import { useContext, useEffect, useMemo, useState } from "react";
import { Button, FormControl, InputLabel, MenuItem, Select, TextField } from "@mui/material";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import { useQuestionPicker } from "../../tools/hooks/useQuestionPicker";
import AutoFillPanel from "../AutoFill/AutoFillPanel";
import type { AutoFillProfile } from "shared-types";

import CloseRounded from "@mui/icons-material/CloseRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import QuickQuestionPanel from "../CreateQuestion/QuickQuestionPanel";
import type { QuestionMode } from "../CreateQuestion/questionDraft";
import "../QuestionPicker/QuestionPicker.css";
const AUTO_FILL_PROFILE_BY_QUIZZ_MODE: Record<string, AutoFillProfile> = {
    COUP_PAR_COUP: "COUP_PAR_COUP",
    FACE_A_FACE_LIST: "FACE_A_FACE",
    NINE_POINTS: "NINE_POINTS",
};

/**
 * Éditeur d'étape pour les 2 discriminators LIST réservés à un blueprint
 * (Coup par Coup / Face à Face, cf. shared-types/emission.ts,
 * `Step.coupParCoupStep`/`faceAFaceStep`) : choisir un quizz déjà créé, ou en
 * fabriquer un nouveau ici même à partir de questions existantes du bon mode
 * — même principe que FourInARowStepEditor, mais un quizz "liste de
 * questions" plutôt qu'un quizz "liste de thèmes".
 *
 * Pas de sélecteur de type de question (contrairement à QuestionPicker) :
 * verrouillé sur `questionMode`, sans quoi le picker laisserait choisir des
 * questions incompatibles avec le quizz qu'on est en train de construire.
 */
export function ListFamilyStepEditor({
    step,
    quizzList,
    setStep,
    number,
    onQuizzCreated,
    targetQuizzMode,
    questionMode,
    extraFilter,
    extraFilterHint,
    label,
    hint,
}: {
    step: { quizz: any };
    quizzList: any[];
    setStep: any;
    number: number;
    onQuizzCreated?: (quizz: any) => void;
    /** Mode du quizz à créer/choisir (ex. "COUP_PAR_COUP"). */
    targetQuizzMode: string;
    /** Mode(s) des questions sélectionnables pour ce quizz (ex. "INTRUS", ou ["FREE", "DCC"]). */
    questionMode: string | string[];
    /** Filtre client-side supplémentaire (ex. Intrus : exactement 7 entrées). */
    extraFilter?: (question: any) => boolean;
    /** Message affiché quand `extraFilter` exclut tout le vivier. */
    extraFilterHint?: string;
    label: string;
    /** Consigne affichée au-dessus du choix des questions (ex. ordre facile → difficile). */
    hint?: string;
}) {
    const auth = useContext(AuthContext);
    const existingQuizz = useMemo(
        () => (quizzList ?? []).filter((q) => q.mode === targetQuizzMode),
        [quizzList, targetQuizzMode]
    );

    const [creating, setCreating] = useState(false);
    const [title, setTitle] = useState("");
    const [selectedIds, setSelectedIds] = useState<number[]>([]);
    // Titres des questions sélectionnées (y compris tirées automatiquement, hors du vivier affiché).
    const [titles, setTitles] = useState<Record<number, string>>({});
    const [error, setError] = useState("");
    const picker = useQuestionPicker();

    // Verrouille le picker sur le mode de question attendu : pas de sélecteur
    // de type ici (cf. docstring), donc rien d'autre ne peut le faire dériver.
    useEffect(() => {
        // Plusieurs modes acceptés : pas de filtre serveur, tri côté client.
        picker.setFilter((prev) => ({ ...prev, type: Array.isArray(questionMode) ? "all" : questionMode }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [String(questionMode)]);

    const acceptedModes = Array.isArray(questionMode) ? questionMode : [questionMode];
    const eligible = picker.results.filter((q) => acceptedModes.includes(q.mode) && (!extraFilter || extraFilter(q)));

    const toggle = (question_id: number) => {
        const q = picker.results.find((r) => r.question_id === question_id);
        if (q) setTitles((prev) => ({ ...prev, [question_id]: q.title }));
        setSelectedIds((prev) =>
            prev.includes(question_id) ? prev.filter((id) => id !== question_id) : [...prev, question_id]
        );
    };

    const [quickOpen, setQuickOpen] = useState(false);
    const canCreate = title.trim().length > 0 && selectedIds.length > 0;

    const createQuizz = async () => {
        setError("");
        if (!canCreate) return;
        try {
            const data = {
                mode: targetQuizzMode,
                creator: auth?.user?.id,
                title: title.trim(),
                private: true,
                tags: [],
                questions: selectedIds,
                answerDurationMs: 20000,
            };
            const retour = await makeRequest("/quizz/create", "POST", data);
            // `quizzList` (chez le parent) n'est chargée qu'une fois au montage :
            // sans ça, ce quizz tout juste créé resterait invisible du picker.
            onQuizzCreated?.({
                quizz_id: retour.quizz_id,
                creator: retour.creator,
                mode: targetQuizzMode,
                title: title.trim(),
                private: true,
                questions: selectedIds,
            });
            setStep(number, "quizz", retour.quizz_id);
            setCreating(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : "La création a échoué.");
        }
    };

    if (creating) {
        return (
            <div className="stepFormEditorStack">
                <TextField
                    label={`Nom du quizz « ${label} »`}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    fullWidth
                />
                <TextField
                    label="Rechercher une question"
                    size="small"
                    value={picker.filter.search}
                    onChange={(e) => picker.setFilter((prev) => ({ ...prev, search: e.target.value }))}
                    fullWidth
                />
                <div className="questionPickerCreate">
                    <Button className="Button" startIcon={<AddRounded />} onClick={() => setQuickOpen(true)}>Nouvelle question</Button>
                    <span>Il vous en manque une ? Créez-la sans quitter la page.</span>
                </div>
                <QuickQuestionPanel
                    open={quickOpen}
                    onClose={() => setQuickOpen(false)}
                    targetLabel="au quizz de l'étape"
                    allowedModes={acceptedModes as QuestionMode[]}
                    onCreated={(q) => {
                        setTitles((prev) => ({ ...prev, [q.question_id]: q.title }));
                        setSelectedIds((prev) => [...prev, q.question_id]);
                    }}
                />
                {hint && <p className="filler">{hint}</p>}
                {AUTO_FILL_PROFILE_BY_QUIZZ_MODE[targetQuizzMode] && (
                    <AutoFillPanel
                        profile={AUTO_FILL_PROFILE_BY_QUIZZ_MODE[targetQuizzMode]}
                        current={{ ids: selectedIds }}
                        onFilled={(questions) => {
                            setTitles((prev) => ({ ...prev, ...Object.fromEntries(questions.map((q) => [q.question_id, q.title])) }));
                            setSelectedIds((prev) => [...prev, ...questions.map((q) => q.question_id)]);
                        }}
                    />
                )}
                <p className="filler">{selectedIds.length} question(s) sélectionnée(s), dans l'ordre :</p>
                <ol className="stepFormSelectedList">
                    {selectedIds.map((id) => (
                        <li key={id} onClick={() => toggle(id)} style={{ cursor: "pointer" }} title="Retirer">
                            {titles[id] ?? `Question ${id}`} <CloseRounded fontSize="inherit" style={{ verticalAlign: "-2px" }} />
                        </li>
                    ))}
                </ol>
                <div className="tagSpanDispencer">
                    {eligible.map((q) => (
                        <span
                            key={q.question_id}
                            onClick={() => toggle(q.question_id)}
                            className={selectedIds.includes(q.question_id) ? "answer" : "tag"}
                            style={{ cursor: "pointer" }}
                        >
                            {q.title}
                        </span>
                    ))}
                </div>
                {eligible.length === 0 && (
                    <p className="filler">
                        Aucune question {label} disponible{extraFilterHint ? ` (${extraFilterHint})` : ""}.
                    </p>
                )}
                {error && <p className="filler">{error}</p>}
                <div className="stepFormDeleteRow">
                    <Button className="Button outline" onClick={() => setCreating(false)}>Annuler</Button>
                    <Button className="Button" disabled={!canCreate} onClick={createQuizz}>
                        Créer ce quizz « {label} »
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <FormControl fullWidth>
            <InputLabel>Choisir un quizz « {label} »</InputLabel>
            <Select
                value={step.quizz}
                label={`Choisir un quizz « ${label} »`}
                onChange={(e) => setStep(number, "quizz", e.target.value)}
            >
                {existingQuizz.map((q) => (
                    <MenuItem key={q.quizz_id} value={q.quizz_id}>{q.title}</MenuItem>
                ))}
            </Select>
            {existingQuizz.length === 0 && (
                <p className="filler">Aucun quizz « {label} » disponible pour l'instant.</p>
            )}
            <div className="stepFormDeleteRow">
                <Button className="Button outline" onClick={() => setCreating(true)}>
                    Créer un nouveau quizz « {label} »
                </Button>
            </div>
        </FormControl>
    );
}
