import { useContext, useEffect, useMemo, useState } from "react";
import { Button, FormControl, InputLabel, MenuItem, Select, TextField } from "@mui/material";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import { useQuestionPicker } from "../../tools/hooks/useQuestionPicker";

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
        setSelectedIds((prev) =>
            prev.includes(question_id) ? prev.filter((id) => id !== question_id) : [...prev, question_id]
        );
    };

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
                {hint && <p className="filler">{hint}</p>}
                <p className="filler">{selectedIds.length} question(s) sélectionnée(s).</p>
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
                    <Button className="Button" onClick={() => setCreating(false)}>Annuler</Button>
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
                <Button className="Button" onClick={() => setCreating(true)}>
                    Créer un nouveau quizz « {label} »
                </Button>
            </div>
        </FormControl>
    );
}
