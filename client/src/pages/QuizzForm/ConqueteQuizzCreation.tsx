import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Switch, TextField } from "@mui/material";
import SaveRounded from "@mui/icons-material/SaveRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import { conqueteCellLabel, conqueteQuizzError, nextEmptyCell, CONQUETE_BOUNDS, CONQUETE_HINT_MAX, DEFAULT_CONQUETE_SETTINGS } from "shared-types";
import QuickQuestionPanel, { type CreatedQuestion } from "../../component/CreateQuestion/QuickQuestionPanel";
import { CONQUETE_MODES, type QuestionDraft } from "../../component/CreateQuestion/questionDraft";
import { QuizzModeNav } from "../../component/QuizzModeNav/QuizzModeNav";
import { Stepper } from "../../component/CreateRoom/Controls";
import QuestionPicker from "../../component/QuestionPicker/QuestionPicker";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import { useEntityByIdResolver } from "../../tools/hooks/useEntityByIdResolver";
import { useQuestionPicker, useSelectedQuestionsCache } from "../../tools/hooks/useQuestionPicker";
import { CreationCard, CreationPage, SaveCard } from "../../component/CreationLayout/CreationLayout";
import { confirmDialog, errorMessage, toast } from "../../fx/toast";
import { useHotkey } from "../../fx/hooks";
import { ROUTES, isEditPath } from "../../routes";
import "../CommonCss.css";
import "./ConqueteQuizzForm.css";

/** `question` vaut null tant que la case n'est pas remplie. */
interface Cell {
    question: number | null;
    hint: string;
}

interface ExistingQuizz {
    quizz_id: number;
    title?: string;
    private?: boolean;
    size?: number;
    cells?: { question: number; hint: string }[];
}

const emptyCell = (): Cell => ({ question: null, hint: "" });

export function ConqueteQuizzCreation() {
    const location = useLocation();
    const isModifying = isEditPath(location.pathname);
    const { entity: existingQuizz, loading, ready } = useEntityByIdResolver({
        isModifying,
        entityKey: "quizz",
        idParamName: "quizz_id",
        byIdsUrl: (id) => `/quizz/by-ids?ids=${id}`,
        createRoute: ROUTES.quizzNew("CONQUETE"),
    });
    if (!ready) {
        return <div className="cqqPage"><h1>{loading ? "Chargement du quizz…" : "Ce quizz n'existe pas ou n'est pas accessible."}</h1></div>;
    }
    return <ConqueteQuizzForm existingQuizz={existingQuizz} isModifying={isModifying} />;
}

/** Un quizz Conquête : une grille carrée, chaque case cache une question et un indice. */
function ConqueteQuizzForm({ existingQuizz, isModifying }: { existingQuizz: ExistingQuizz | null; isModifying: boolean }) {
    const navigate = useNavigate();
    const auth = useContext(AuthContext);
    const [title, setTitle] = useState(existingQuizz?.title || "");
    const [isPrivate, setPrivate] = useState<boolean>(existingQuizz?.private ?? true);
    const [size, setSize] = useState<number>(existingQuizz?.size ?? DEFAULT_CONQUETE_SETTINGS.size);
    const [cells, setCells] = useState<Cell[]>(() => {
        const saved = existingQuizz?.cells ?? [];
        return Array.from({ length: (existingQuizz?.size ?? DEFAULT_CONQUETE_SETTINGS.size) ** 2 }, (_, i) =>
            saved[i] ? { question: saved[i].question, hint: saved[i].hint } : emptyCell());
    });
    const [selected, setSelected] = useState<number | null>(null);

    const picker = useQuestionPicker();
    // Titres des questions déjà placées (mode édition) et de celles vues dans la bibliothèque.
    const { cache, merge } = useSelectedQuestionsCache((existingQuizz?.cells ?? []).map((c) => c.question));
    useEffect(() => merge(picker.results), [picker.results, merge]);

    const resize = async (next: number) => {
        if (next === size || next < CONQUETE_BOUNDS.size.min || next > CONQUETE_BOUNDS.size.max) return;
        const lost = cells.filter((c, i) => (Math.floor(i / size) >= next || i % size >= next) && (c.question !== null || c.hint)).length;
        if (lost && !(await confirmDialog({
            title: "Réduire la grille ?",
            message: `${lost} case${lost > 1 ? "s" : ""} remplie${lost > 1 ? "s" : ""} ser${lost > 1 ? "ont" : "a"} perdue${lost > 1 ? "s" : ""}.`,
            danger: true,
            confirmLabel: "Réduire",
        }))) return;
        // On garde le coin haut-gauche : l'index se recalcule avec la nouvelle largeur.
        setCells(Array.from({ length: next * next }, (_, i) => {
            const row = Math.floor(i / next), col = i % next;
            return row < size && col < size ? cells[row * size + col] : emptyCell();
        }));
        setSize(next);
        setSelected(null);
    };

    const patch = (i: number, change: Partial<Cell>) => setCells((prev) => prev.map((c, j) => (j === i ? { ...c, ...change } : c)));

    const shape = useMemo(() => conqueteQuizzError(size, cells.map((c) => ({ question: c.question ?? 0, hint: c.hint }))), [size, cells]);
    const blocking = shape !== null || !title.trim();
    const filled = cells.filter((c) => c.question !== null).length;
    const problems = [
        ...(title.trim() ? [] : ["Il faut un titre."]),
        ...(shape ? [shape, `${filled} / ${cells.length} cases ont une question.`] : []),
    ];

    const save = async () => {
        if (blocking) {
            toast.error(problems[0]);
            return;
        }
        const data = {
            mode: "CONQUETE", creator: auth?.user?.id, title: title.trim(), private: isPrivate, tags: [], size,
            cells: cells.map((c) => ({ question: c.question, hint: c.hint.trim() })),
        };
        try {
            if (isModifying) {
                await makeRequest("/quizz/update", "PUT", { ...data, quizz_id: existingQuizz?.quizz_id });
                toast.success("Quizz Conquête mis à jour");
            } else {
                await makeRequest("/quizz/create", "POST", data);
                toast.success("Quizz Conquête créé !", { celebrate: true });
            }
            navigate(-1);
        } catch (err) {
            toast.error(errorMessage(err, "La sauvegarde a échoué."));
        }
    };
    useHotkey("mod+s", (e) => { e.preventDefault(); save(); }, { allowInInputs: true });

    const remove = async () => {
        if (!(await confirmDialog({ title: "Supprimer ce quizz ?", message: "Cette action est définitive.", danger: true }))) return;
        const retour = await makeRequest("/quizz", "DELETE", { quizz_id: existingQuizz?.quizz_id });
        if (retour.success) {
            toast.success("Quizz supprimé");
            navigate(-1);
        }
    };

    const current = selected === null ? null : cells[selected];

    // Création sur place, case par case : l'indice (obligatoire) vaut le 1er tag de la question
    // tant que l'utilisateur ne l'a pas tapé (`quickHint === null`).
    const [quickOpen, setQuickOpen] = useState(false);
    const [quickHint, setQuickHint] = useState<string | null>(null);
    const [firstTag, setFirstTag] = useState("");
    const hintValue = (quickHint ?? firstTag).slice(0, CONQUETE_HINT_MAX);
    const onDraftChange = useCallback((d: QuestionDraft) => setFirstTag(d.tags[0] ?? ""), []);
    const hintCheck = useMemo(() => [{ label: "L'indice de la case", ok: hintValue.trim().length > 0 }], [hintValue]);
    const openQuick = () => {
        setQuickHint(current?.hint ? current.hint : null);
        setQuickOpen(true);
    };
    // Grille du dernier rendu : la réponse du serveur arrive après une requête, pendant laquelle elle a pu changer.
    const cellsRef = useRef(cells);
    cellsRef.current = cells;
    const onQuickCreated = (q: CreatedQuestion, { another }: { another: boolean }) => {
        if (selected === null) return;
        const cells = cellsRef.current;
        merge([q]);
        const next = cells.map((c, i) => (i === selected ? { question: q.question_id, hint: hintValue.trim() } : c));
        setCells(next);
        setQuickHint(null);
        if (!another) return;
        // Série : on passe à la case vide suivante ; grille pleine ⇒ le panneau se ferme.
        const following = nextEmptyCell(next, selected);
        if (following === null) {
            setQuickOpen(false);
            toast.info("La grille est pleine.");
        } else {
            setSelected(following);
        }
    };
    let step = 0;

    return (
        <CreationPage help="conquete"
            kicker="Bibliothèque · Quizz"
            title={isModifying ? "Modifier le quizz « Conquête »" : "Créer un quizz « Conquête »"}
            intro={<>Une grille de questions : chaque case cache une question et un indice. Chacun son tour,
                un joueur choisit une case et répond seul ; une bonne réponse la colorie.</>}
            side={
                <SaveCard notice={problems.length > 0 && <ul className="cqqProblems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}>
                    <Button className="Button" disabled={blocking} onClick={save} startIcon={<SaveRounded />}>
                        {isModifying ? "Enregistrer le quizz" : "Créer le quizz"}
                    </Button>
                    <Button className="Button outline" onClick={() => navigate(-1)}>Annuler</Button>
                    {isModifying && <Button className="Button outline" onClick={remove}>Supprimer</Button>}
                </SaveCard>
            }
        >
            {!isModifying && <QuizzModeNav step={++step} />}
            <CreationCard step={++step} title="Général">
                <TextField label="Titre du quizz" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth />
                <label className="cqqInline">Privé <Switch checked={isPrivate} onChange={() => setPrivate((p) => !p)} /></label>
            </CreationCard>
            <CreationCard step={++step} title="Grille">
                <Stepper label="Taille" value={size} onChange={resize} min={CONQUETE_BOUNDS.size.min} max={CONQUETE_BOUNDS.size.max}
                    hint={`${size} × ${size} = ${size * size} cases`} />
                <div className="cqqGrid" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
                    {cells.map((c, i) => (
                        <button key={i} type="button" data-sfx="off"
                            className={`cqqCell${c.question !== null ? " filled" : ""}${selected === i ? " selected" : ""}`}
                            title={c.question !== null ? cache[c.question]?.title : "Case vide"}
                            aria-label={`Case ${conqueteCellLabel(i, size)}`}
                            onClick={() => setSelected(i)}>
                            {c.question !== null ? (c.hint || "…") : <span className="cqqCoord">{conqueteCellLabel(i, size)}</span>}
                        </button>
                    ))}
                </div>
            </CreationCard>
            {current && selected !== null && (
                <CreationCard step={++step} title={<>Case {conqueteCellLabel(selected, size)}</>}
                    aside={<Button className="Button" startIcon={<AddRounded />} onClick={openQuick}>Nouvelle question</Button>}>
                    <QuickQuestionPanel
                        open={quickOpen}
                        onClose={() => setQuickOpen(false)}
                        targetLabel={`à la case ${conqueteCellLabel(selected, size)}`}
                        onCreated={onQuickCreated}
                        allowedModes={CONQUETE_MODES}
                        onDraftChange={onDraftChange}
                        extraChecklist={hintCheck}
                        header={<>
                            {current.question !== null && (
                                <p className="cqqReplace">
                                    La case {conqueteCellLabel(selected, size)} a déjà une question
                                    (« {cache[current.question]?.title ?? `n° ${current.question}`} ») : la nouvelle la remplacera.
                                </p>
                            )}
                            <label className="qfField">
                                <span className="qfLabel">Indice de la case {conqueteCellLabel(selected, size)}</span>
                                <input className="qfInput" value={hintValue} maxLength={CONQUETE_HINT_MAX}
                                    placeholder="Ex. « SPORT » (montré aux joueurs avant de choisir la case)"
                                    onChange={(e) => setQuickHint(e.target.value)} />
                                <span className="qfHelp">{hintValue.length} / {CONQUETE_HINT_MAX} · pré-rempli avec le premier tag de la question</span>
                            </label>
                        </>}
                    />
                    <div className="cqqEditor">
                        <TextField label="Indice" value={current.hint} fullWidth
                            onChange={(e) => patch(selected, { hint: e.target.value.slice(0, CONQUETE_HINT_MAX) })}
                            helperText={`${current.hint.length} / ${CONQUETE_HINT_MAX}`} />
                        <p className="cqqHint">
                            {current.question !== null ? <>Question : <strong>{cache[current.question]?.title ?? `n° ${current.question}`}</strong></> : "Choisissez une question ci-dessous, ou créez-en une."}
                        </p>
                        <QuestionPicker
                            results={picker.results} folders={picker.folders} filter={picker.filter}
                            onFilterChange={picker.setFilter} loading={picker.loading}
                            selectedIds={current.question !== null ? [current.question] : []}
                            onToggle={(id) => patch(selected, { question: current.question === id ? null : id })}
                        />
                    </div>
                </CreationCard>
            )}
        </CreationPage>
    );
}
