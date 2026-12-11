import { useContext, useEffect, useMemo, useState } from "react";
import NewThemeButton from "../../component/CreateTheme/QuickThemePanel";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, MenuItem, Select, Switch, TextField } from "@mui/material";
import SaveRounded from "@mui/icons-material/SaveRounded";
import { cinqEtagesQuizzError, CINQ_ETAGES_RUNGS } from "shared-types";
import { QuizzModeNav } from "../../component/QuizzModeNav/QuizzModeNav";
import { AuthContext } from "../../context/authentContext";
import makeRequest, { tryRequest } from "../../tools/requestScheme";
import { useEntityByIdResolver } from "../../tools/hooks/useEntityByIdResolver";
import { CreationCard, CreationPage, SaveCard } from "../../component/CreationLayout/CreationLayout";
import { confirmDialog, errorMessage, toast } from "../../fx/toast";
import { useHotkey } from "../../fx/hooks";
import { ROUTES, isEditPath } from "../../routes";
import "../CommonCss.css";
import "./CinqEtagesQuizzForm.css";

interface ThemeSummary {
    theme_id: number;
    title: string;
    questions: number[];
}

interface QuestionSummary {
    question_id: number;
    title: string;
    level?: number;
}

export function CinqEtagesQuizzCreation() {
    const location = useLocation();
    const isModifying = isEditPath(location.pathname);
    const { entity: existingQuizz, loading, ready } = useEntityByIdResolver({
        isModifying,
        entityKey: "quizz",
        idParamName: "quizz_id",
        byIdsUrl: (id) => `/quizz/by-ids?ids=${id}`,
        createRoute: ROUTES.quizzNew("CINQETAGES"),
    });
    if (!ready) {
        return <div className="ceqPage"><h1>{loading ? "Chargement du quizz…" : "Ce quizz n'existe pas ou n'est pas accessible."}</h1></div>;
    }
    return <CinqEtagesQuizzForm existingQuizz={existingQuizz} isModifying={isModifying} />;
}

/** 5 questions d'un thème, de la plus facile à la plus dure, réparties sur tout l'éventail de niveaux. */
function defaultLadder(ids: number[], byId: Map<number, QuestionSummary>): number[] {
    const sorted = [...ids].sort((a, b) => (byId.get(a)?.level ?? 5) - (byId.get(b)?.level ?? 5));
    if (sorted.length <= CINQ_ETAGES_RUNGS) return sorted;
    return Array.from({ length: CINQ_ETAGES_RUNGS }, (_, i) => sorted[Math.round((i * (sorted.length - 1)) / (CINQ_ETAGES_RUNGS - 1))]);
}

/**
 * Un quizz Cinq Étages : des thèmes de la bibliothèque, chacun réduit à une
 * échelle de 5 questions (barreau 1 = 1 point, en bas ; barreau 5 = 5 points).
 */
function CinqEtagesQuizzForm({ existingQuizz, isModifying }: { existingQuizz: { quizz_id: number; title?: string; private?: boolean; themes?: ThemeSummary[] } | null; isModifying: boolean }) {
    const navigate = useNavigate();
    const auth = useContext(AuthContext);
    const [title, setTitle] = useState(existingQuizz?.title || "");
    const [isPrivate, setPrivate] = useState<boolean>(existingQuizz?.private ?? true);
    const [available, setAvailable] = useState<ThemeSummary[]>([]);
    // Échelles retenues, dans l'ordre d'affichage : thème → 5 ids (barreau 1 à 5).
    const [ladders, setLadders] = useState<{ theme: ThemeSummary; questions: number[] }[]>(
        (existingQuizz?.themes ?? []).map((t: ThemeSummary) => ({ theme: t, questions: [...t.questions] })),
    );
    const [questions, setQuestions] = useState<Map<number, QuestionSummary>>(new Map());
    const [search, setSearch] = useState("");

    useEffect(() => {
        tryRequest<ThemeSummary[]>("/theme/available-themes", "GET", {}, []).then((themes) => {
            // Un quizz enregistré garde des copies de ses thèmes (renumérotées) : on les garde visibles.
            const embedded: ThemeSummary[] = existingQuizz?.themes ?? [];
            const library = (themes ?? []).filter((t) => (t.questions?.length ?? 0) >= CINQ_ETAGES_RUNGS);
            setAvailable([...embedded, ...library.filter((t) => !embedded.some((e) => e.theme_id === t.theme_id))]);
        });
    }, [existingQuizz?.themes]);

    // Titres et niveaux des questions des thèmes retenus (pour les listes des barreaux).
    const neededIds = useMemo(() => [...new Set(ladders.flatMap((l) => l.theme.questions))].filter((id) => !questions.has(id)), [ladders, questions]);
    useEffect(() => {
        if (!neededIds.length) return;
        tryRequest<QuestionSummary[]>(`/question/by-ids?ids=${neededIds.join(",")}`, "GET", {}, []).then((list) => {
            setQuestions((prev) => {
                const next = new Map(prev);
                for (const q of list ?? []) next.set(q.question_id, q);
                return next;
            });
        });
    }, [neededIds]);

    const addTheme = (theme: ThemeSummary) => {
        setLadders((prev) => [...prev, { theme, questions: defaultLadder(theme.questions, questions) }]);
    };
    // Les niveaux arrivent après l'ajout : on réordonne une échelle encore « par défaut » une fois connus.
    useEffect(() => {
        setLadders((prev) => prev.map((l) => {
            const isDefault = l.questions.join() === defaultLadder(l.theme.questions, new Map()).join();
            return isDefault && l.theme.questions.length > CINQ_ETAGES_RUNGS ? { ...l, questions: defaultLadder(l.theme.questions, questions) } : l;
        }));
    }, [questions]);

    const setRung = (ladder: number, rung: number, id: number) => {
        setLadders((prev) => prev.map((l, i) => (i !== ladder ? l : { ...l, questions: l.questions.map((q, r) => (r === rung ? id : q)) })));
    };

    const payloadThemes = ladders.map((l) => ({ ...l.theme, questions: l.questions }));
    const problems = useMemo(() => {
        const list: string[] = [];
        if (!title.trim()) list.push("Il faut un titre.");
        const shape = cinqEtagesQuizzError(payloadThemes);
        if (shape) list.push(shape);
        if (ladders.some((l) => new Set(l.questions).size !== l.questions.length)) list.push("Une même question est placée sur deux barreaux.");
        return list;
    }, [title, payloadThemes, ladders]);

    const save = async () => {
        if (problems.length) {
            toast.error(problems[0]);
            return;
        }
        const data = { mode: "CINQETAGES", creator: auth?.user?.id, title: title.trim(), private: isPrivate, tags: [], themes: payloadThemes };
        try {
            if (isModifying) {
                await makeRequest("/quizz/update", "PUT", { ...data, quizz_id: existingQuizz?.quizz_id });
                toast.success("Quizz Cinq Étages mis à jour");
            } else {
                await makeRequest("/quizz/create", "POST", data);
                toast.success("Quizz Cinq Étages créé !", { celebrate: true });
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

    const chosenIds = new Set(ladders.map((l) => l.theme.theme_id));
    const q = search.trim().toLowerCase();
    const visible = available.filter((t) => !chosenIds.has(t.theme_id) && (!q || t.title.toLowerCase().includes(q)));
    let step = 0;

    return (
        <CreationPage help="cinqEtages"
            kicker="Bibliothèque · Quizz"
            title={isModifying ? "Modifier le quizz « Cinq Étages »" : "Créer un quizz « Cinq Étages »"}
            intro={<>Chaque thème devient une échelle de 5 barreaux, de 1 point (en bas) à 5 points (en haut).
                Chacun son tour, un joueur choisit un barreau et répond seul.</>}
            side={
                <SaveCard notice={problems.length > 0 && <ul className="ceqProblems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}>
                    <Button className="Button" disabled={problems.length > 0} onClick={save} startIcon={<SaveRounded />}>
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
                <label className="ceqInline">Privé <Switch checked={isPrivate} onChange={() => setPrivate((p) => !p)} /></label>
            </CreationCard>
            <CreationCard step={++step} title={<>Échelles ({ladders.length})</>}>
                {ladders.length === 0 && <p className="ceqHint">Ajoute un thème ci-dessous : il devient une échelle.</p>}
                <div className="ceqLadders">
                    {ladders.map((l, i) => (
                        <div key={l.theme.theme_id} className="ceqLadder">
                            <div className="ceqLadderHead">
                                <strong>{l.theme.title}</strong>
                                <Button size="small" className="Button outline" onClick={() => setLadders((prev) => prev.filter((_, j) => j !== i))}>Retirer</Button>
                            </div>
                            {/* Barreau 5 en haut, comme dans le jeu. */}
                            {[4, 3, 2, 1, 0].map((rung) => (
                                <div key={rung} className="ceqRung">
                                    <span className="ceqValue">{rung + 1}</span>
                                    <Select size="small" fullWidth value={l.questions[rung] ?? ""} displayEmpty
                                        onChange={(e) => setRung(i, rung, Number(e.target.value))}>
                                        {l.theme.questions.map((id) => {
                                            const question = questions.get(id);
                                            return (
                                                <MenuItem key={id} value={id}>
                                                    {question ? `${question.title}${question.level ? ` · niv. ${question.level}` : ""}` : `Question ${id}`}
                                                </MenuItem>
                                            );
                                        })}
                                    </Select>
                                </div>
                            ))}
                        </div>
                    ))}
                </div>
            </CreationCard>
            <CreationCard step={++step} title="Ajouter un thème"
                aside={<NewThemeButton minQuestions={CINQ_ETAGES_RUNGS} onCreated={(t) => {
                    setAvailable((prev) => [...prev, t as unknown as ThemeSummary]);
                    addTheme(t as unknown as ThemeSummary);
                }} />}>
                <p className="ceqHint">Seuls les thèmes d'au moins 5 questions peuvent devenir une échelle.</p>
                <TextField size="small" label="Rechercher un thème" value={search} onChange={(e) => setSearch(e.target.value)} fullWidth />
                {available.length === 0 ? (
                    <p className="filler">Aucun thème d'au moins 5 questions. <a href={ROUTES.themeNew}>Crées-en un d'abord</a>.</p>
                ) : (
                    <div className="ceqThemes">
                        {visible.map((t) => (
                            <button key={t.theme_id} type="button" className="ceqTheme" onClick={() => addTheme(t)}>
                                {t.title} <small>{t.questions.length} questions</small>
                            </button>
                        ))}
                    </div>
                )}
            </CreationCard>
        </CreationPage>
    );
}
