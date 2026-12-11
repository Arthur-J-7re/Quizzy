import { useEffect, useMemo, useState } from "react";
import Button from "@mui/material/Button";
import AddRounded from "@mui/icons-material/AddRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import makeRequest from "../../tools/requestScheme";
import { BodyPortal } from "../../fx/BodyPortal";
import { errorMessage, toast } from "../../fx/toast";
import { useHotkey } from "../../fx/hooks";
import { useQuestionPicker, useSelectedQuestionsCache } from "../../tools/hooks/useQuestionPicker";
import QuestionPicker from "../QuestionPicker/QuestionPicker";
import { ChipListInput } from "../CreateQuestion/QuestionEditors";
import InfoButton from "../CreationLayout/InfoButton";
import "../CreationLayout/CreationLayout.css";
import "../CreateQuestion/QuickQuestionPanel.css";

/** Thème tel que le renvoie /theme/by-ids, ajouté à l'éditeur qui a ouvert le panneau. */
export type CreatedTheme = { theme_id: number; title: string; questions: number[] } & Record<string, unknown>;

/**
 * Création d'un thème sans quitter un éditeur de quizz à thèmes : titre, tags et questions
 * **existantes** (décision produit : on ne crée pas de question depuis ce panneau).
 * `minQuestions` reprend le minimum du mode (Pick & Ban 2, Cinq Étages 5…).
 */
export function QuickThemePanel({ open, onClose, onCreated, minQuestions = 1, targetLabel = "au quizz" }: {
    open: boolean;
    onClose: () => void;
    onCreated: (theme: CreatedTheme) => void;
    minQuestions?: number;
    targetLabel?: string;
}) {
    const [title, setTitle] = useState("");
    const [tags, setTags] = useState<string[]>([]);
    const [ids, setIds] = useState<number[]>([]);
    const [saving, setSaving] = useState(false);
    const picker = useQuestionPicker();
    const { cache, merge } = useSelectedQuestionsCache([]);
    useEffect(() => { merge(picker.results); }, [picker.results, merge]);

    const toggle = (id: number) => setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    const missing = useMemo(() => [
        !title.trim() && "un titre",
        ids.length < minQuestions && `au moins ${minQuestions} question${minQuestions > 1 ? "s" : ""} (${ids.length} choisie${ids.length > 1 ? "s" : ""})`,
    ].filter((m): m is string => Boolean(m)), [title, ids.length, minQuestions]);

    const save = async () => {
        if (saving) return;
        if (missing.length) { toast.warning(`Il manque encore : ${missing.join(", ")}.`); return; }
        setSaving(true);
        try {
            // Mêmes valeurs par défaut que le formulaire de thème (public demandé, sans image).
            const res = await makeRequest("/theme/create", "POST", { title: title.trim(), questions: ids, tags, private: false, imgOrString: false, img: "" });
            if (!res?.success) { toast.error("La création du thème a échoué."); return; }
            const [created] = await makeRequest(`/theme/by-ids?ids=${res.theme_id}`).catch(() => []);
            onCreated(created ?? { theme_id: Number(res.theme_id), title: title.trim(), questions: ids });
            toast.success(`Thème créé et ajouté ${targetLabel}`, { celebrate: true });
            setTitle(""); setTags([]); setIds([]);
            onClose();
        } catch (err) {
            toast.error(errorMessage(err, "La création du thème a échoué."));
        } finally {
            setSaving(false);
        }
    };

    const keys = { enabled: open, allowInInputs: true, allowInModal: true };
    useHotkey("Escape", () => { if (!document.querySelector(".MuiDialog-root")) onClose(); }, keys);
    useHotkey("mod+s", (e) => { e.preventDefault(); void save(); }, keys);

    if (!open) return null;
    return (
        <BodyPortal>
            <div className="qqpBackdrop" onClick={onClose} />
            <aside className="qqpPanel qqpWide" role="dialog" aria-modal="true" aria-label="Nouveau thème">
                <header className="qqpHead">
                    <strong>Nouveau thème <span className="qqpTarget">{targetLabel}</span></strong>
                    <span className="qqpHeadActions"><InfoButton topic="quickTheme" /><button type="button" className="qqpClose" onClick={onClose} aria-label="Fermer (Échap)"><CloseRounded /></button></span>
                </header>
                <div className="qqpBody qfPage">
                    <label className="qfField">
                        <span className="qfLabel">Titre</span>
                        <input className="qfInput qqpThemeTitle" autoFocus placeholder="Ex. « Cinéma des années 80 »" value={title} onChange={(e) => setTitle(e.target.value)} />
                    </label>
                    <div className="qfField">
                        <span className="qfLabel">Tags (facultatif)</span>
                        <ChipListInput values={tags} onChange={setTags} placeholder="Ex. cinéma… puis Entrée" label="Ajouter un tag" max={5} />
                    </div>
                    <div className="qqpPicked">
                        <strong>Questions du thème ({ids.length}{minQuestions > 1 ? ` / ${minQuestions} au moins` : ""})</strong>
                        {ids.length === 0 ? <span className="qqpHint">Cherchez et cochez des questions existantes ci-dessous.</span> : (
                            <div className="qqpChips">
                                {ids.map((id) => (
                                    <button type="button" key={id} className="qqpChip" onClick={() => toggle(id)} title="Retirer du thème">
                                        {String(cache[id]?.title ?? `Question ${id}`)} ✕
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    <QuestionPicker
                        results={picker.results}
                        folders={picker.folders}
                        filter={picker.filter}
                        onFilterChange={picker.setFilter}
                        loading={picker.loading}
                        selectedIds={ids}
                        onToggle={toggle}
                    />
                </div>
                <footer className="qqpFoot">
                    {missing.length > 0 && <p className="qqpMissing">Il manque : {missing.join(", ")}</p>}
                    <Button className="Button" disabled={saving} onClick={() => void save()}>
                        Créer le thème et l'ajouter {targetLabel}
                        <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">Ctrl</kbd><kbd className="fxKbd">S</kbd></span>
                    </Button>
                </footer>
            </aside>
        </BodyPortal>
    );
}

/** Bouton « + Nouveau thème » et son panneau, à côté de chaque recherche de thèmes. */
export default function NewThemeButton(props: Omit<Parameters<typeof QuickThemePanel>[0], "open" | "onClose">) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <Button className="Button" startIcon={<AddRounded />} onClick={() => setOpen(true)}>Nouveau thème</Button>
            <QuickThemePanel {...props} open={open} onClose={() => setOpen(false)} />
        </>
    );
}
