import GetTags from "../Tags/Tags";
import PrivateButton from "../PrivateButton/PrivateButton";
import PublicationBlockedNotice from "../PublicationStatus/PublicationBlockedNotice";
import { Button, FormControl, InputLabel, MenuItem, Select, TextField } from "@mui/material";
import { useEffect, useState } from "react";
import { modesForForcedType } from "../CreateQuestion/questionDraft";
import { getQuestionModeLabel } from "../../tools/text/text";
import { useQuestionPicker, useSelectedQuestionsCache } from "../../tools/hooks/useQuestionPicker";
import QuestionPicker from "../QuestionPicker/QuestionPicker";
import AutoFillPanel from "../AutoFill/AutoFillPanel";
import makeRequest from "../../tools/requestScheme";
import "../../pages/CommonCss.css";
import "../../pages/ThemeCreation/theme.css";
import "../../pages/QuizzForm/QuizzForm.css";
import DuplicateButton from "../DuplicateButton/DuplicateButton";
import { CreationCard, CreationPage, OtherActionsCard, SaveCard } from "../CreationLayout/CreationLayout";
import SaveRounded from "@mui/icons-material/SaveRounded";


import { ROUTES } from "../../routes";
export default function CreateThemeForm(
    {
        theme,
        setTheme,
        saveData,
        deleteTheme = null,
    } : {
        theme:any,
        setTheme:any,
        saveData:(theme : any) => void,
        deleteTheme:(() => void) | null,
    }
) {
    const isModifying = deleteTheme != null;

    // Cf. ROADMAP.md, Phase 3 : la publication demandée par le créateur peut
    // rester bloquée si des questions référencées ne sont pas approuvées.
    const [blockedCount, setBlockedCount] = useState(0);
    useEffect(() => {
        if (theme.private || !theme.theme_id) {
            setBlockedCount(0);
            return;
        }
        let cancelled = false;
        makeRequest(`/theme/${theme.theme_id}/publication-status`)
            .then((status) => { if (!cancelled) setBlockedCount(status.blockedCount ?? 0); })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [theme.private, theme.theme_id]);

    // Dossiers de thèmes de l'utilisateur (gérés dans « Mes thèmes »).
    const [themeFolders, setThemeFolders] = useState<{ folder_id: number; name: string }[]>([]);
    useEffect(() => {
        makeRequest("/folder?kind=theme").then((list) => setThemeFolders(list ?? [])).catch(() => {});
    }, []);

    const picker = useQuestionPicker();
    const { cache, merge } = useSelectedQuestionsCache(theme.questions);
    useEffect(() => { merge(picker.results); }, [picker.results, merge]);

    const selectedQuestions = theme.questions
        .map((id: number) => cache[id])
        .filter((question: any) => question !== undefined);

    const toggleQuestion = (question_id: number) => {
        const exists = theme.questions.includes(question_id);
        setTheme({
            ...theme,
            questions: exists
                ? theme.questions.filter((id: number) => id !== question_id)
                : [...theme.questions, question_id],
        });
    };

    let step = 0;
    return (
        <CreationPage help="theme"
            kicker="Bibliothèque · Thème"
            title={isModifying ? "Modifier le thème" : "Créer un thème"}
            intro="Regroupez des questions autour d'un même thème pour les réutiliser dans vos quizz Grid."
            side={
                <SaveCard>
                    <Button className="Button" onClick={() => saveData(theme)} startIcon={<SaveRounded />}>
                        {isModifying ? "Enregistrer le thème" : "Créer le thème"}
                    </Button>
                </SaveCard>
            }
        >
            <CreationCard step={++step} title="Général">
                <TextField
                    className="themeTitleInput"
                    label="Titre du thème"
                    value={theme.title}
                    onChange={(e) => setTheme({ ...theme, title: e.target.value })}
                    placeholder="ex: Thème cinéma"
                    fullWidth
                />
                <PrivateButton entity={theme} setEntity={setTheme} />
                <PublicationBlockedNotice key={blockedCount} blockedCount={blockedCount} entityLabel="thème" sendUrl={theme?.theme_id ? `/theme/${theme.theme_id}/request-publication` : undefined} />
                <FormControl size="small" className="themeFolderSelect">
                    <InputLabel shrink>Dossier</InputLabel>
                    <Select
                        label="Dossier"
                        displayEmpty
                        value={themeFolders.some((f) => f.folder_id === theme.folder_id) ? theme.folder_id : ""}
                        // null : « sans dossier » explicite ; le serveur garde le dossier si la clé est absente.
                        onChange={(e) => setTheme({ ...theme, folder_id: e.target.value === "" ? null : Number(e.target.value) })}
                    >
                        <MenuItem value="">Sans dossier</MenuItem>
                        {themeFolders.map((f) => (
                            <MenuItem key={f.folder_id} value={f.folder_id}>{f.name}</MenuItem>
                        ))}
                    </Select>
                </FormControl>
            </CreationCard>

            <CreationCard step={++step} title="Questions disponibles">
                <AutoFillPanel
                    profile="THEME"
                    current={{ ids: theme.questions }}
                    onFilled={(questions) => {
                        merge(questions);
                        setTheme({ ...theme, questions: [...theme.questions, ...questions.map((q) => q.question_id)] });
                    }}
                />
                <QuestionPicker
                    results={picker.results}
                    folders={picker.folders}
                    filter={picker.filter}
                    onFilterChange={picker.setFilter}
                    loading={picker.loading}
                    selectedIds={theme.questions}
                    onToggle={toggleQuestion}
                    onCreate={(q) => {
                        merge([q]);
                        // Fonctionnel : en série, plusieurs questions arrivent sans rendu entre elles.
                        setTheme((prev: any) => ({ ...prev, questions: [...prev.questions, q.question_id] }));
                    }}
                    createTargetLabel="au thème"
                    allowedModes={modesForForcedType()}
                />
            </CreationCard>

            <CreationCard step={++step} title={<>Questions du thème ({selectedQuestions.length})</>}>
                {selectedQuestions.length > 0 ? (
                    <div className="quizzQuestionList">
                        {selectedQuestions.map((question: any) => (
                            <button
                                key={question.question_id}
                                type="button"
                                className="quizzQuestionChip picked"
                                onClick={() => toggleQuestion(question.question_id)}
                            >
                                {question.title}
                                <span className={"mode type-" + String(question.mode).toLowerCase()}>
                                    {getQuestionModeLabel(question.mode)}
                                </span>
                            </button>
                        ))}
                    </div>
                ) : (
                    <h2 className="filler">Sélectionnez des questions pour votre thème !</h2>
                )}
            </CreationCard>

            <CreationCard step={++step} title={<>Tags ({theme.tags?.length ?? 0}/5)</>}>
                <GetTags entity={theme} setEntity={setTheme} limit={5}/>
            </CreationCard>

            {deleteTheme != null && (
                <OtherActionsCard text="Dupliquer crée une copie modifiable. La suppression est définitive.">
                    <DuplicateButton source={theme} idKey="theme_id" createRoute={ROUTES.themeNew} />
                    <Button className="Button destructive" onClick={() => deleteTheme()}>Supprimer le thème</Button>
                </OtherActionsCard>
            )}
        </CreationPage>
    )
}
