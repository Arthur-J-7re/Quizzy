import { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Button, Switch, TextField } from "@mui/material";
import { JOKER_CHOICE_MODES, JOKER_FREE_MODES, jokerCompatibilityError } from "shared-types";
import { QuizzModeNav } from "../../component/QuizzModeNav/QuizzModeNav";
import QuestionPicker from "../../component/QuestionPicker/QuestionPicker";
import type { QuestionMode } from "../../component/CreateQuestion/questionDraft";
import AutoFillPanel from "../../component/AutoFill/AutoFillPanel";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import { useEntityByIdResolver } from "../../tools/hooks/useEntityByIdResolver";
import { useQuestionPicker } from "../../tools/hooks/useQuestionPicker";
import PublicationBlockedNotice from "../../component/PublicationStatus/PublicationBlockedNotice";
import "../CommonCss.css";
import "./TimerQuizzForm.css";
import DuplicateButton from "../../component/DuplicateButton/DuplicateButton";
import { CreationCard, CreationPage, OtherActionsCard, SaveCard } from "../../component/CreationLayout/CreationLayout";
import SaveRounded from "@mui/icons-material/SaveRounded";
import { confirmDialog, toast } from "../../fx/toast";

import { ROUTES, isEditPath } from "../../routes";
interface QuestionSummary {
    question_id: number;
    mode: string;
    title: string;
}

/** Résout le quizz existant (état de navigation, ou repli par id via l'URL) avant de monter le formulaire. */
export function JokerQuizzCreation() {
    const location = useLocation();
    const isModifying = isEditPath(location.pathname);
    const { entity: existingQuizz, loading, ready } = useEntityByIdResolver({
        isModifying,
        entityKey: "quizz",
        idParamName: "quizz_id",
        byIdsUrl: (id) => `/quizz/by-ids?ids=${id}`,
        createRoute: ROUTES.quizzNew("JOKER"),
    });

    if (!ready) {
        return (
            <>
                <div className="timerQuizzPage">
                    <div className="timerQuizzContent">
                        <h1>{loading ? "Chargement du quizz…" : "Ce quizz n'existe pas ou n'est pas accessible."}</h1>
                    </div>
                </div>
            </>
        );
    }
    return <JokerQuizzForm existingQuizz={existingQuizz} isModifying={isModifying} />;
}

/** Une colonne de l'éditeur : sélecteur filtré sur les modes autorisés + liste ordonnée des questions choisies. */
function QuestionColumn({
    step,
    title,
    allowedModes,
    selected,
    excludedIds,
    onToggle,
}: {
    step: number;
    title: string;
    allowedModes: string[];
    selected: QuestionSummary[];
    excludedIds: number[];
    onToggle: (q: QuestionSummary) => void;
}) {
    const { filter, setFilter, results, folders, loading } = useQuestionPicker();
    const eligible = useMemo(
        () => results.filter((q: QuestionSummary) => allowedModes.includes(q.mode) && !excludedIds.includes(q.question_id)),
        [results, allowedModes, excludedIds]
    );
    return (
        <CreationCard step={step} title={`${title} (${selected.length})`}>
            <ol>
                {selected.map((q) => (
                    <li key={q.question_id}>
                        {q.title} <em>({q.mode})</em>{" "}
                        <Button size="small" onClick={() => onToggle(q)}>Retirer</Button>
                    </li>
                ))}
            </ol>
            <QuestionPicker
                results={eligible}
                folders={folders}
                filter={filter}
                onFilterChange={setFilter}
                loading={loading}
                selectedIds={selected.map((q) => q.question_id)}
                onToggle={(id) => {
                    const q = eligible.find((r: QuestionSummary) => r.question_id === id) ?? selected.find((r) => r.question_id === id);
                    if (q) onToggle(q);
                }}
                onCreate={(q) => onToggle(q as unknown as QuestionSummary)}
                allowedModes={allowedModes as QuestionMode[]}
                createTargetLabel="au quizz"
            />
        </CreationCard>
    );
}

/**
 * Quizz « Joker en folie » : 2/3 de questions à choix (manches 1-2) puis 1/3
 * de réponses libres (manche 3). Stocké en une liste `questions` (choix
 * d'abord) + `choiceCount` ; la colonne d'une DCC décide si elle est jouée en
 * Carré ou en Cash.
 */
interface ExistingJokerQuizz {
    quizz_id: number;
    title?: string;
    private?: boolean;
    questions?: number[];
    choiceCount?: number;
}

function JokerQuizzForm({ existingQuizz, isModifying }: { existingQuizz: ExistingJokerQuizz | null; isModifying: boolean }) {
    const navigate = useNavigate();
    const auth = useContext(AuthContext);

    const [title, setTitle] = useState(existingQuizz?.title || "");
    const [isPrivate, setPrivate] = useState<boolean>(existingQuizz?.private ?? true);
    const [blockedCount, setBlockedCount] = useState(0);
    const [choice, setChoice] = useState<QuestionSummary[]>([]);
    const [free, setFree] = useState<QuestionSummary[]>([]);
    const [error, setError] = useState("");

    useEffect(() => {
        if (isPrivate || !existingQuizz?.quizz_id) {
            setBlockedCount(0);
            return;
        }
        let cancelled = false;
        makeRequest(`/quizz/${existingQuizz.quizz_id}/publication-status`)
            .then((status) => { if (!cancelled) setBlockedCount(status.blockedCount ?? 0); })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [isPrivate, existingQuizz?.quizz_id]);

    // Modification : on résout les questions du quizz puis on les répartit selon `choiceCount`.
    useEffect(() => {
        const ids: number[] = (existingQuizz?.questions ?? []).map(Number);
        if (ids.length === 0) return;
        const choiceCount = Number(existingQuizz?.choiceCount ?? 0);
        makeRequest(`/question/by-ids?ids=${ids.join(",")}`).then((qs: QuestionSummary[]) => {
            const byId = new Map((qs ?? []).map((q) => [Number(q.question_id), q]));
            const ordered = ids.map((id) => byId.get(id)).filter((q): q is QuestionSummary => Boolean(q));
            setChoice(ordered.filter((q) => ids.indexOf(q.question_id) < choiceCount));
            setFree(ordered.filter((q) => ids.indexOf(q.question_id) >= choiceCount));
        }).catch(() => {});
    }, [existingQuizz]);

    const toggle = (setter: typeof setChoice) => (q: QuestionSummary) =>
        setter((prev) => (prev.some((p) => p.question_id === q.question_id) ? prev.filter((p) => p.question_id !== q.question_id) : [...prev, q]));

    const questionIds = [...choice, ...free].map((q) => q.question_id);
    const compositionError = useMemo(
        () => jokerCompatibilityError(questionIds, new Map([...choice, ...free].map((q) => [q.question_id, q.mode])), choice.length),
        [choice, free] // eslint-disable-line react-hooks/exhaustive-deps
    );
    const problems = [title.trim().length === 0 ? "Il faut un titre." : "", compositionError ?? ""].filter(Boolean);

    const sendData = async () => {
        setError("");
        if (problems.length > 0) return;
        const data = {
            mode: "JOKER",
            creator: auth?.user?.id,
            title: title.trim(),
            private: isPrivate,
            tags: [],
            questions: questionIds,
            choiceCount: choice.length,
        };
        try {
            const retour = isModifying
                ? await makeRequest("/quizz/update", "PUT", { ...data, quizz_id: existingQuizz?.quizz_id })
                : await makeRequest("/quizz/create", "POST", data);
            if (retour && retour.success === false) {
                setError(retour.error ?? "La sauvegarde a échoué.");
                return;
            }
            if (isModifying) toast.success("Quizz « Joker en folie » mis à jour");
            else toast.success("Quizz « Joker en folie » créé !", { celebrate: true });
            navigate(-1);
        } catch (err) {
            setError(err instanceof Error ? err.message : "La sauvegarde a échoué.");
        }
    };

    const deleteQuizzHandler = async () => {
        if (!(await confirmDialog({ title: "Supprimer ce quizz ?", message: "Cette action est définitive.", danger: true }))) return;
        const retour = await makeRequest("/quizz", "DELETE", { quizz_id: existingQuizz?.quizz_id });
        if (retour.success) {
            toast.success("Quizz supprimé");
            navigate(-1);
        }
    };

    let step = 0;
    return (
        <CreationPage help="joker"
            kicker="Bibliothèque · Quizz"
            title={isModifying ? "Modifier le quizz « Joker en folie »" : "Créer un quizz « Joker en folie »"}
            intro={<>
                Trois manches : QCM, QCM rapidité, puis buzzer en réponse libre. Avant chaque question,
                les joueurs voient le thème et peuvent jouer un joker (block, steal, ×2).
            </>}
            side={
                <SaveCard notice={<>
                    {problems.length > 0 && (
                        <ul className="timerProblems">
                            {problems.map((p) => <li key={p}>{p}</li>)}
                        </ul>
                    )}
                    {error && <div className="login-error">{error}</div>}
                </>}>
                    <Button className="Button" disabled={problems.length > 0} onClick={sendData} startIcon={<SaveRounded />}>
                        {isModifying ? "Enregistrer le quizz" : "Créer le quizz"}
                    </Button>
                    <Button className="Button outline" onClick={() => navigate(-1)}>Annuler</Button>
                </SaveCard>
            }
        >
            {!isModifying && <QuizzModeNav step={++step} />}
            <CreationCard step={++step} title="Général">
                <TextField label="Titre du quizz" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth />
                <label className="timerInlineLabel">
                    Privé
                    <Switch checked={isPrivate} onChange={() => setPrivate((p) => !p)} />
                </label>
                <PublicationBlockedNotice key={blockedCount} blockedCount={blockedCount} entityLabel="quizz" sendUrl={existingQuizz?.quizz_id ? `/quizz/${existingQuizz.quizz_id}/request-publication` : undefined} />
            </CreationCard>

            <CreationCard step={++step} title="Remplissage">
                <p className="timerHint">
                    {choice.length} à choix / {free.length} libres — 2/3 de questions à choix, 1/3 de réponses libres,
                    au moins 15 questions ; une DCC est jouée en Carré dans la colonne à choix, en Cash dans la colonne libre.
                </p>
                <AutoFillPanel
                    profile="JOKER"
                    current={{ ids: questionIds, choice: choice.length, free: free.length }}
                    onFilled={(questions) => {
                        setChoice((prev) => [...prev, ...questions.filter((q) => q.column === "choice")]);
                        setFree((prev) => [...prev, ...questions.filter((q) => q.column === "free")]);
                    }}
                />
            </CreationCard>
            <QuestionColumn
                step={++step}
                title="Questions à choix (manches 1 et 2)"
                allowedModes={JOKER_CHOICE_MODES}
                selected={choice}
                excludedIds={free.map((q) => q.question_id)}
                onToggle={toggle(setChoice)}
            />
            <QuestionColumn
                step={++step}
                title="Réponses libres (manche 3)"
                allowedModes={JOKER_FREE_MODES}
                selected={free}
                excludedIds={choice.map((q) => q.question_id)}
                onToggle={toggle(setFree)}
            />

            {isModifying && (
                <OtherActionsCard text="Dupliquer crée une copie modifiable. La suppression est définitive.">
                    <DuplicateButton source={existingQuizz} idKey="quizz_id" createRoute={ROUTES.quizzNew("JOKER")} />
                    <Button className="Button destructive" onClick={deleteQuizzHandler}>Supprimer le quizz</Button>
                </OtherActionsCard>
            )}
        </CreationPage>
    );
}

export default JokerQuizzCreation;
