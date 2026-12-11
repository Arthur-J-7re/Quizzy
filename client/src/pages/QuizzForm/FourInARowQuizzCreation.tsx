import { useContext, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, FormControlLabel, Radio, Switch, TextField } from "@mui/material";
import SaveRounded from "@mui/icons-material/SaveRounded";
import { FOUR_IN_A_ROW_MIN_QUESTIONS, FOUR_IN_A_ROW_THEMES, fourInARowQuizzError } from "shared-types";
import NewThemeButton from "../../component/CreateTheme/QuickThemePanel";
import SelectedThemesArea from "../../component/AutoFill/SelectedThemesArea";
import { AuthContext } from "../../context/authentContext";
import makeRequest, { tryRequest } from "../../tools/requestScheme";
import { useEntityByIdResolver } from "../../tools/hooks/useEntityByIdResolver";
import { CreationCard, CreationPage, SaveCard } from "../../component/CreationLayout/CreationLayout";
import { confirmDialog, errorMessage, toast } from "../../fx/toast";
import { useHotkey } from "../../fx/hooks";
import { ROUTES, isEditPath } from "../../routes";
import "../CommonCss.css";
import "./ModelQuizzForm.css";

interface ThemeSummary { theme_id: number; title: string; questions: number[] }

export function FourInARowQuizzCreation() {
    const location = useLocation();
    const isModifying = isEditPath(location.pathname);
    const { entity, loading, ready } = useEntityByIdResolver({
        isModifying,
        entityKey: "quizz",
        idParamName: "quizz_id",
        byIdsUrl: (id) => `/quizz/by-ids?ids=${id}`,
        createRoute: ROUTES.quizzNew("FOUR_IN_A_ROW"),
    });
    if (!ready) return <div className="qfPage"><h1>{loading ? "Chargement du quizz…" : "Ce quizz n'existe pas ou n'est pas accessible."}</h1></div>;
    return <FourInARowQuizzForm existingQuizz={entity} isModifying={isModifying} />;
}

function FourInARowQuizzForm({ existingQuizz, isModifying }: {
    existingQuizz: { quizz_id: number; title?: string; private?: boolean; themes?: ThemeSummary[]; mysteryThemeId?: number; turnDurationMs?: number } | null;
    isModifying: boolean;
}) {
    const navigate = useNavigate();
    const auth = useContext(AuthContext);
    const [title, setTitle] = useState(existingQuizz?.title ?? "");
    const [isPrivate, setPrivate] = useState<boolean>(existingQuizz?.private ?? true);
    // Thèmes dans l'ordre de passage ; le mystère est repéré par son id et suit son thème.
    const [selected, setSelected] = useState<ThemeSummary[]>(existingQuizz?.themes ?? []);
    const [mysteryId, setMysteryId] = useState<number | null>(existingQuizz?.mysteryThemeId ?? null);
    const [library, setLibrary] = useState<ThemeSummary[]>([]);
    const [search, setSearch] = useState("");

    useEffect(() => {
        tryRequest<ThemeSummary[]>("/theme/available-themes", "GET", {}, []).then((themes) => setLibrary(themes ?? []));
    }, []);

    // Par défaut, le dernier thème est le mystère tant qu'aucun autre n'est coché.
    const effectiveMystery = mysteryId !== null && selected.some((t) => t.theme_id === mysteryId) ? mysteryId : selected[selected.length - 1]?.theme_id ?? null;
    const problems = useMemo(() => {
        const list: string[] = [];
        if (!title.trim()) list.push("Il faut un titre.");
        const err = fourInARowQuizzError(selected, effectiveMystery);
        if (err) list.push(err);
        return list;
    }, [title, selected, effectiveMystery]);

    const q = search.trim().toLowerCase();
    const candidates = library.filter((t) => (t.questions?.length ?? 0) >= FOUR_IN_A_ROW_MIN_QUESTIONS
        && !selected.some((s) => s.theme_id === t.theme_id) && (!q || t.title.toLowerCase().includes(q)));
    const full = selected.length >= FOUR_IN_A_ROW_THEMES;
    const add = (t: ThemeSummary) => setSelected((prev) => (prev.length < FOUR_IN_A_ROW_THEMES && !prev.some((p) => p.theme_id === t.theme_id) ? [...prev, t] : prev));

    const save = async () => {
        if (problems.length) { toast.error(problems[0]); return; }
        const data = {
            mode: "FOUR_IN_A_ROW", creator: auth?.user?.id, title: title.trim(), private: isPrivate, tags: [],
            themes: selected.map((t) => ({ theme_id: t.theme_id, title: t.title, questions: t.questions })),
            mysteryThemeId: effectiveMystery, turnDurationMs: existingQuizz?.turnDurationMs ?? 90000, hostModeEnabled: false, forcedType: "ALL",
        };
        try {
            if (isModifying) {
                await makeRequest("/quizz/update", "PUT", { ...data, quizz_id: existingQuizz?.quizz_id });
                toast.success("Quizz « 4 à la suite » mis à jour");
            } else {
                await makeRequest("/quizz/create", "POST", data);
                toast.success("Quizz « 4 à la suite » créé !", { celebrate: true });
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
        <CreationPage help="fourInARow"
            kicker="Émission · Quizz de modèle"
            title={isModifying ? "Modifier le quizz « 4 à la suite »" : "Créer un quizz « 4 à la suite »"}
            intro={<>Quatre thèmes, dont un mystère caché aux joueurs tant qu'il n'est pas choisi. Chacun son tour,
                un joueur prend un thème et doit enchaîner 4 bonnes réponses d'affilée avant la fin du chrono.</>}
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
            <CreationCard step={++step} title={<>Thèmes ({selected.length} / {FOUR_IN_A_ROW_THEMES})</>}>
                {selected.length === 0 ? <p className="filler">Choisissez 4 thèmes ci-dessous, puis cochez le thème mystère.</p> : (
                    <SelectedThemesArea
                        themes={selected}
                        onChange={setSelected}
                        renderExtra={(theme) => (
                            <FormControlLabel
                                control={<Radio checked={effectiveMystery === theme.theme_id} onChange={() => setMysteryId(theme.theme_id)} />}
                                label="Thème mystère"
                            />
                        )}
                    />
                )}
            </CreationCard>
            <CreationCard step={++step} title="Ajouter un thème"
                aside={!full && <NewThemeButton minQuestions={FOUR_IN_A_ROW_MIN_QUESTIONS} onCreated={(t) => add(t as unknown as ThemeSummary)} />}>
                {full ? <p className="filler">Les 4 thèmes sont choisis. Retirez-en un pour en changer.</p> : (
                    <>
                        <p className="filler">Seuls les thèmes d'au moins {FOUR_IN_A_ROW_MIN_QUESTIONS} questions sont proposés.</p>
                        <TextField size="small" label="Rechercher un thème" value={search} onChange={(e) => setSearch(e.target.value)} fullWidth />
                        {candidates.length === 0 ? <p className="filler">Aucun thème d'au moins {FOUR_IN_A_ROW_MIN_QUESTIONS} questions : créez-en un avec « Nouveau thème ».</p> : (
                            <div className="tagSpanDispencer">
                                {candidates.map((t) => (
                                    <button key={t.theme_id} type="button" className="tag" onClick={() => add(t)}>
                                        {t.title} <small>({t.questions.length})</small>
                                    </button>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </CreationCard>
        </CreationPage>
    );
}
