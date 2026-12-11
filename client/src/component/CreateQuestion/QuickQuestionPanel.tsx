import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import Button from "@mui/material/Button";
import CloseRounded from "@mui/icons-material/CloseRounded";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import { BodyPortal } from "../../fx/BodyPortal";
import { errorMessage, toast } from "../../fx/toast";
import { useHotkey } from "../../fx/hooks";
import { QuestionFormFields } from "./QuestionFormFields";
import { buildPayload, draftChecklist, draftFromSeed, type CheckItem, type QuestionDraft, type QuestionMode } from "./questionDraft";
import InfoButton from "../CreationLayout/InfoButton";
import "../CreationLayout/CreationLayout.css";
import "../../pages/QuestionForm/QuestionCreation.css";
import "./QuickQuestionPanel.css";

/** Question telle que la renvoie /question/by-ids, ajoutée à l'éditeur qui a ouvert le panneau. */
export type CreatedQuestion = { question_id: number; title: string; mode: string } & Record<string, unknown>;

const emptyDraft = (allowedModes?: QuestionMode[]): QuestionDraft => {
    const d = draftFromSeed(undefined);
    return allowedModes?.length && !allowedModes.includes(d.mode) ? { ...d, mode: allowedModes[0] } : d;
};

/**
 * Création d'une question sans quitter l'éditeur (quizz, thème, étape, case Conquête) : le
 * formulaire de la page de création, dans un panneau latéral. « Créer et ajouter » ferme ;
 * « en écrire une autre » vide le formulaire en gardant format, difficulté et tags.
 * Le brouillon survit à la fermeture tant que l'éditeur reste monté.
 */
export default function QuickQuestionPanel({ open, onClose, onCreated, targetLabel, allowedModes, header, extraChecklist = [], onDraftChange }: {
    open: boolean;
    onClose: () => void;
    onCreated: (question: CreatedQuestion, opts: { another: boolean }) => void;
    /** « au quizz », « au thème », « à la case B3 »… */
    targetLabel: string;
    allowedModes?: QuestionMode[];
    /** Au-dessus du formulaire (ex. l'indice d'une case Conquête). */
    header?: ReactNode;
    /** Conditions propres à l'éditeur, bloquantes comme celles du formulaire. */
    extraChecklist?: CheckItem[];
    onDraftChange?: (draft: QuestionDraft) => void;
}) {
    const auth = useContext(AuthContext);
    const userId = Number(auth?.user?.id ?? 0);
    const [draft, setDraft] = useState<QuestionDraft>(() => emptyDraft(allowedModes));
    const patch = (next: Partial<QuestionDraft>) => setDraft((d) => ({ ...d, ...next }));
    const [formKey, setFormKey] = useState(0);
    const [count, setCount] = useState(0);
    const [saving, setSaving] = useState(false);
    const missing = useMemo(() => [...draftChecklist(draft), ...extraChecklist].filter((c) => !c.ok), [draft, extraChecklist]);

    useEffect(() => { onDraftChange?.(draft); }, [draft, onDraftChange]);
    // Les formats autorisés changent (autre case, autre réglage du quizz) : le brouillon suit.
    useEffect(() => {
        if (allowedModes?.length && !allowedModes.includes(draft.mode)) patch({ mode: allowedModes[0] });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [String(allowedModes)]);

    const close = () => { setCount(0); onClose(); };

    const save = async (another: boolean) => {
        if (saving) return;
        if (missing.length) {
            toast.warning(`Il manque encore : ${missing.map((m) => m.label.toLowerCase()).join(", ")}.`);
            return;
        }
        setSaving(true);
        try {
            const res = await makeRequest("/question/create", "POST", buildPayload(draft, userId));
            if (!res?.success) { toast.error(res?.message ?? "La création de la question a échoué."); return; }
            // La question existe déjà : un échec de relecture ne doit pas la faire passer pour perdue.
            const [created] = await makeRequest(`/question/by-ids?ids=${res.question_id}`).catch(() => []);
            toast.success(`Question créée et ajoutée ${targetLabel}`);
            if (another) {
                setDraft({ ...emptyDraft(allowedModes), mode: draft.mode, level: draft.level, tags: draft.tags });
                setFormKey((k) => k + 1);
                setCount((c) => c + 1);
            } else {
                setDraft(emptyDraft(allowedModes));
                setFormKey((k) => k + 1);
                close();
            }
            onCreated(created ?? { question_id: Number(res.question_id), title: draft.title, mode: draft.mode }, { another });
        } catch (err) {
            toast.error(errorMessage(err, "La création de la question a échoué."));
        } finally {
            setSaving(false);
        }
    };

    const keys = { enabled: open, allowInInputs: true, allowInModal: true };
    // Un dialogue MUI ouvert au-dessus (aide « i ») se ferme seul : on garde le panneau.
    useHotkey("Escape", () => { if (!document.querySelector(".MuiDialog-root")) close(); }, keys);
    useHotkey("mod+s", (e) => { e.preventDefault(); void save(false); }, keys);
    useHotkey("mod+Enter", (e) => { e.preventDefault(); void save(true); }, keys);

    if (!open) return null;
    return (
        <BodyPortal>
            <div className="qqpBackdrop" onClick={close} />
            <aside className="qqpPanel" role="dialog" aria-modal="true" aria-label="Nouvelle question">
                <header className="qqpHead">
                    <strong>Nouvelle question <span className="qqpTarget">{targetLabel}</span></strong>
                    <span className="qqpHeadActions"><InfoButton topic="quickQuestion" /><button type="button" className="qqpClose" onClick={close} aria-label="Fermer (Échap)"><CloseRounded /></button></span>
                </header>
                <div className="qqpBody qfPage" key={formKey}>
                    {header}
                    <QuestionFormFields draft={draft} patch={patch} allowedModes={allowedModes} compact />
                </div>
                <footer className="qqpFoot">
                    {missing.length > 0 && <p className="qqpMissing">Il manque : {missing.map((m) => m.label.toLowerCase()).join(", ")}</p>}
                    <Button className="Button" disabled={saving} onClick={() => void save(false)}>
                        Créer et ajouter {targetLabel}
                        <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Ctrl</kbd><kbd className="fxKbd">S</kbd></span>
                    </Button>
                    <Button className="Button outline" disabled={saving} onClick={() => void save(true)}>
                        Créer, ajouter et en écrire une autre
                        <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Ctrl</kbd><kbd className="fxKbd">Entrée</kbd></span>
                    </Button>
                    <p className="qqpNote">
                        {count > 0 ? `${count} question${count > 1 ? "s" : ""} créée${count > 1 ? "s" : ""} dans cette série · ` : ""}
                        Elle sera privée : vous pourrez l'envoyer en validation plus tard.
                    </p>
                </footer>
            </aside>
        </BodyPortal>
    );
}
