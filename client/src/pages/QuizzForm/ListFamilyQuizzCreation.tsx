import { useContext, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Switch, TextField } from "@mui/material";
import SaveRounded from "@mui/icons-material/SaveRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import { NINE_POINTS_MIN_QUESTIONS, ninePointsCompatibilityError, type AutoFillProfile } from "shared-types";
import QuestionPicker from "../../component/QuestionPicker/QuestionPicker";
import AutoFillPanel from "../../component/AutoFill/AutoFillPanel";
import type { QuestionMode } from "../../component/CreateQuestion/questionDraft";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import { useEntityByIdResolver } from "../../tools/hooks/useEntityByIdResolver";
import { useQuestionPicker, useSelectedQuestionsCache } from "../../tools/hooks/useQuestionPicker";
import { CreationCard, CreationPage, SaveCard } from "../../component/CreationLayout/CreationLayout";
import type { HelpTopic } from "../../component/CreationLayout/creationHelp";
import { confirmDialog, errorMessage, toast } from "../../fx/toast";
import { useHotkey } from "../../fx/hooks";
import { ROUTES, isEditPath } from "../../routes";
import "../CommonCss.css";
import "./ModelQuizzForm.css";

type PickedQuestion = { question_id: number; title: string; mode: QuestionMode; entries?: unknown[] };

/** Les quizz « liste de questions » réservés aux modèles d'émission. */
interface ListFamilyConfig {
    mode: "NINE_POINTS" | "FACE_A_FACE_LIST" | "COUP_PAR_COUP";
    label: string;
    help: HelpTopic;
    allowedModes: QuestionMode[];
    /** Filtre en plus du format (Coup par Coup : Intrus à 7 entrées exactement). */
    extraFilter?: (q: PickedQuestion) => boolean;
    minQuestions: number;
    autoFill: AutoFillProfile;
    intro: string;
    /** Contrôle propre au mode, en plus du minimum. */
    check?: (ids: number[], cache: Record<number, PickedQuestion>) => string | null;
}

const CONFIGS: Record<ListFamilyConfig["mode"], ListFamilyConfig> = {
    NINE_POINTS: {
        mode: "NINE_POINTS", label: "9 points gagnants", help: "ninePoints", allowedModes: ["FREE", "DCC"],
        minQuestions: NINE_POINTS_MIN_QUESTIONS, autoFill: "NINE_POINTS",
        intro: "Rangez les questions de la plus facile à la plus difficile : elles valent 1, 2 puis 3 points, en boucle.",
        check: (ids, cache) => ninePointsCompatibilityError(ids, new Map(ids.filter((id) => cache[id]).map((id) => [id, cache[id].mode]))),
    },
    FACE_A_FACE_LIST: {
        mode: "FACE_A_FACE_LIST", label: "Face à face", help: "faceAFace", allowedModes: ["FACE_A_FACE"],
        minQuestions: 30, autoFill: "FACE_A_FACE",
        intro: "Les questions à indices du duel final : les indices se dévoilent un à un, et la question vaut moins à chaque indice.",
    },
    COUP_PAR_COUP: {
        mode: "COUP_PAR_COUP", label: "Coup par Coup", help: "coupParCoup", allowedModes: ["INTRUS"],
        extraFilter: (q) => (q.entries?.length ?? 0) === 7,
        minQuestions: 1, autoFill: "COUP_PAR_COUP",
        intro: "Des Intrus à 7 entrées : chacun son tour, un joueur choisit une entrée et doit éviter l'intrus.",
    },
};

function makePage(mode: ListFamilyConfig["mode"]) {
    return function ListFamilyQuizzPage() {
        const location = useLocation();
        const isModifying = isEditPath(location.pathname);
        const { entity, loading, ready } = useEntityByIdResolver({
            isModifying,
            entityKey: "quizz",
            idParamName: "quizz_id",
            byIdsUrl: (id) => `/quizz/by-ids?ids=${id}`,
            createRoute: ROUTES.quizzNew(mode),
        });
        if (!ready) return <div className="qfPage"><h1>{loading ? "Chargement du quizz…" : "Ce quizz n'existe pas ou n'est pas accessible."}</h1></div>;
        return <ListFamilyQuizzForm config={CONFIGS[mode]} existingQuizz={entity} isModifying={isModifying} />;
    };
}

export const NinePointsQuizzCreation = makePage("NINE_POINTS");
export const FaceAFaceQuizzCreation = makePage("FACE_A_FACE_LIST");
export const CoupParCoupQuizzCreation = makePage("COUP_PAR_COUP");

function ListFamilyQuizzForm({ config, existingQuizz, isModifying }: {
    config: ListFamilyConfig;
    existingQuizz: { quizz_id: number; title?: string; private?: boolean; questions?: number[] } | null;
    isModifying: boolean;
}) {
    const navigate = useNavigate();
    const auth = useContext(AuthContext);
    const [title, setTitle] = useState(existingQuizz?.title ?? "");
    const [isPrivate, setPrivate] = useState<boolean>(existingQuizz?.private ?? true);
    const [ids, setIds] = useState<number[]>((existingQuizz?.questions ?? []).map(Number));
    const picker = useQuestionPicker();
    const { cache, merge } = useSelectedQuestionsCache(ids);
    useEffect(() => { merge(picker.results); }, [picker.results, merge]);
    // Un seul format : le filtre serveur suffit ; plusieurs : tri côté client.
    useEffect(() => {
        picker.setFilter((prev) => ({ ...prev, type: config.allowedModes.length === 1 ? config.allowedModes[0] : "all" }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [config.mode]);

    const eligible = picker.results.filter((q: PickedQuestion) => config.allowedModes.includes(q.mode) && (!config.extraFilter || config.extraFilter(q)));
    const toggle = (id: number) => setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

    const problems = useMemo(() => {
        const list: string[] = [];
        if (!title.trim()) list.push("Il faut un titre.");
        if (ids.length < config.minQuestions) list.push(`Il faut au moins ${config.minQuestions} question${config.minQuestions > 1 ? "s" : ""} (${ids.length} pour l'instant).`);
        else if (config.check) {
            const err = config.check(ids, cache);
            if (err) list.push(err);
        }
        return list;
    }, [title, ids, cache, config]);

    const save = async () => {
        if (problems.length) { toast.error(problems[0]); return; }
        const data = { mode: config.mode, creator: auth?.user?.id, title: title.trim(), private: isPrivate, tags: [], questions: ids, answerDurationMs: 20000 };
        try {
            if (isModifying) {
                await makeRequest("/quizz/update", "PUT", { ...data, quizz_id: existingQuizz?.quizz_id });
                toast.success(`Quizz « ${config.label} » mis à jour`);
            } else {
                await makeRequest("/quizz/create", "POST", data);
                toast.success(`Quizz « ${config.label} » créé !`, { celebrate: true });
            }
            navigate(-1);
        } catch (err) {
            toast.error(errorMessage(err, "La sauvegarde a échoué."));
        }
    };
    useHotkey("mod+s", (e) => { e.preventDefault(); void save(); }, { allowInInputs: true });

    const remove = async () => {
        if (!(await confirmDialog({ title: "Supprimer ce quizz ?", message: "Cette action est définitive.", danger: true }))) return;
        const retour = await makeRequest("/quizz", "DELETE", { quizz_id: existingQuizz?.quizz_id });
        if (retour.success) { toast.success("Quizz supprimé"); navigate(-1); }
    };

    let step = 0;
    return (
        <CreationPage help={config.help}
            kicker="Émission · Quizz de modèle"
            title={isModifying ? `Modifier le quizz « ${config.label} »` : `Créer un quizz « ${config.label} »`}
            intro={config.intro}
            side={
                <SaveCard notice={problems.length > 0 && <ul className="lfqProblems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}>
                    <Button className="Button" disabled={problems.length > 0} onClick={() => void save()} startIcon={<SaveRounded />}>
                        {isModifying ? "Enregistrer le quizz" : "Créer le quizz"}
                    </Button>
                    <Button className="Button outline" onClick={() => navigate(-1)}>Annuler</Button>
                    {isModifying && <Button className="Button outline" onClick={() => void remove()}>Supprimer</Button>}
                </SaveCard>
            }
        >
            <CreationCard step={++step} title="Général">
                <TextField label="Titre du quizz" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth />
                <label className="lfqInline">Privé <Switch checked={isPrivate} onChange={() => setPrivate((p) => !p)} /></label>
            </CreationCard>
            <CreationCard step={++step} title={<>Questions du quizz ({ids.length}{config.minQuestions > 1 ? ` / ${config.minQuestions} au moins` : ""})</>}>
                {ids.length === 0 ? <p className="filler">Aucune question pour l'instant : choisissez-en ci-dessous, dans l'ordre où elles seront posées.</p> : (
                    <ol className="lfqList">
                        {ids.map((id) => (
                            <li key={id}>
                                <span>{cache[id]?.title ?? `Question ${id}`}</span>
                                <button type="button" onClick={() => toggle(id)} aria-label="Retirer du quizz" title="Retirer"><CloseRounded fontSize="small" /></button>
                            </li>
                        ))}
                    </ol>
                )}
            </CreationCard>
            <CreationCard step={++step} title="Questions disponibles">
                <AutoFillPanel
                    profile={config.autoFill}
                    current={{ ids }}
                    onFilled={(questions) => { merge(questions); setIds((prev) => [...prev, ...questions.map((q) => q.question_id)]); }}
                />
                <QuestionPicker
                    results={eligible}
                    folders={picker.folders}
                    filter={picker.filter}
                    onFilterChange={picker.setFilter}
                    loading={picker.loading}
                    selectedIds={ids}
                    onToggle={toggle}
                    onCreate={(q) => { merge([q]); setIds((prev) => [...prev, q.question_id]); }}
                    allowedModes={config.allowedModes}
                    createTargetLabel="au quizz"
                />
            </CreationCard>
        </CreationPage>
    );
}
