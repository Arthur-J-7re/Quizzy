import { useState } from "react";
import CheckRounded from "@mui/icons-material/CheckRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import {
    CHOICES,
    CHOICE_LETTERS,
    CLUE_COUNT,
    INTRUS_COUNT,
    type Carre,
    type ChoiceIndex,
    type QuestionDraft,
} from "./questionDraft";

type Patch = (next: Partial<QuestionDraft>) => void;

/**
 * Liste de valeurs ajoutées une par une : tags, réponses acceptées.
 * Entrée ou virgule ajoute ; Retour arrière dans le champ vide retire la
 * dernière ; clic sur une pastille la retire.
 */
export function ChipListInput({
    values,
    onChange,
    placeholder,
    max,
    label,
    tone = "accent",
}: {
    values: string[];
    onChange: (values: string[]) => void;
    placeholder: string;
    max?: number;
    label: string;
    tone?: "accent" | "success";
}) {
    const [text, setText] = useState("");
    const full = max !== undefined && values.length >= max;
    const add = () => {
        const value = text.trim().replace(/,$/, "").trim();
        if (!value || full) return;
        if (!values.some((v) => v.toLowerCase() === value.toLowerCase())) onChange([...values, value]);
        setText("");
    };
    return (
        <div className={`qfChips tone-${tone}`}>
            <div className="qfChipsBox">
                {values.map((v) => (
                    <button
                        type="button"
                        key={v}
                        className="qfChip"
                        onClick={() => onChange(values.filter((x) => x !== v))}
                        aria-label={`Retirer ${v}`}
                        data-sfx="off"
                    >
                        {v} <CloseRounded fontSize="inherit" />
                    </button>
                ))}
                {!full && (
                    <input
                        type="text"
                        className="qfChipsInput"
                        value={text}
                        aria-label={label}
                        placeholder={values.length === 0 ? placeholder : "Ajouter…"}
                        onChange={(e) => setText(e.target.value)}
                        onBlur={add}
                        onKeyDown={(e) => {
                            // Ctrl/Cmd+Entrée reste aux raccourcis d'enregistrement.
                            if ((e.key === "Enter" && !e.ctrlKey && !e.metaKey) || e.key === ",") {
                                e.preventDefault();
                                add();
                            } else if (e.key === "Backspace" && !text && values.length > 0) {
                                onChange(values.slice(0, -1));
                            }
                        }}
                    />
                )}
            </div>
            <div className="qfChipsFoot">
                <span>{full ? "Maximum atteint" : <>Entrée pour ajouter{text.trim() && <button type="button" className="qfChipsAdd" onClick={add}><AddRounded fontSize="inherit" /> Ajouter</button>}</>}</span>
                {max !== undefined && <span className="qfCount">{values.length} / {max}</span>}
            </div>
        </div>
    );
}

/** Les 4 propositions (QCM, Carré du DCC) : la bonne en vert ; en DCC, celle du Duo. */
function ChoiceEditor({ draft, patch, withDuo }: { draft: QuestionDraft; patch: Patch; withDuo: boolean }) {
    const setAnswer = (n: ChoiceIndex) => {
        // La bonne réponse ne peut pas être aussi la fausse du Duo.
        const duo = draft.duo === n ? (n === 1 ? 2 : 1) : draft.duo;
        patch({ answer: n, duo });
    };
    return (
        <div className="qfChoices">
            {CHOICES.map((n, i) => {
                const key = `ans${n}` as keyof Carre;
                const correct = draft.answer === n;
                const duo = withDuo && draft.duo === n;
                return (
                    <div key={n} className={`qfChoice${correct ? " correct" : ""}${duo ? " duo" : ""}`}>
                        <span className="qfChoiceLetter" aria-hidden>{CHOICE_LETTERS[i]}</span>
                        <input
                            type="text"
                            className="qfInput"
                            autoComplete="off"
                            aria-label={`Proposition ${CHOICE_LETTERS[i]}`}
                            placeholder={`Proposition ${CHOICE_LETTERS[i]}`}
                            value={draft.carre[key]}
                            onChange={(e) => patch({ carre: { ...draft.carre, [key]: e.target.value } })}
                        />
                        <div className="qfChoiceTools">
                            <button
                                type="button"
                                className={`qfPill good${correct ? " on" : ""}`}
                                aria-pressed={correct}
                                onClick={() => setAnswer(n)}
                            >
                                <CheckRounded fontSize="inherit" /> Bonne
                            </button>
                            {withDuo && !correct && (
                                <button
                                    type="button"
                                    className={`qfPill duo${duo ? " on" : ""}`}
                                    aria-pressed={duo}
                                    onClick={() => patch({ duo: n })}
                                >
                                    Duo
                                </button>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function VfEditor({ draft, patch }: { draft: QuestionDraft; patch: Patch }) {
    return (
        <div className="qfVf" role="radiogroup" aria-label="L'affirmation est">
            {[true, false].map((value) => (
                <button
                    type="button"
                    key={String(value)}
                    role="radio"
                    aria-checked={draft.truth === value}
                    className={`qfVfOption ${value ? "true" : "false"}${draft.truth === value ? " on" : ""}`}
                    onClick={() => patch({ truth: value })}
                >
                    <span className="qfVfIcon" aria-hidden>{value ? <CheckRounded /> : <CloseRounded />}</span>
                    {value ? "Vraie" : "Fausse"}
                </button>
            ))}
        </div>
    );
}

function IntrusEditor({ draft, patch }: { draft: QuestionDraft; patch: Patch }) {
    const setEntry = (index: number, value: string) => {
        const entries = [...draft.entries];
        entries[index] = value;
        patch({ entries });
    };
    return (
        <>
            <label className="qfField">
                <span className="qfLabel">Intitulé en QCM</span>
                <input
                    type="text"
                    className="qfInput"
                    value={draft.qcmTitle}
                    placeholder="Ex. « Quel réalisateur n'est PAS bien associé à son film ? »"
                    onChange={(e) => patch({ qcmTitle: e.target.value })}
                />
                <span className="qfHelp">Utilisé quand la question sort de son quizz Coup par Coup et se joue comme un QCM.</span>
            </label>
            <div className="qfIntrus">
                {Array.from({ length: INTRUS_COUNT }, (_, i) => {
                    const intrus = draft.intrusIndex === i;
                    return (
                        <div key={i} className={`qfIntrusRow${intrus ? " intrus" : ""}`}>
                            <span className="qfIntrusNum" aria-hidden>{i + 1}</span>
                            <input
                                type="text"
                                className="qfInput"
                                autoComplete="off"
                                aria-label={`Entrée ${i + 1}`}
                                placeholder={`Entrée ${i + 1}`}
                                value={draft.entries[i] ?? ""}
                                onChange={(e) => setEntry(i, e.target.value)}
                            />
                            <button
                                type="button"
                                className={`qfPill bad${intrus ? " on" : ""}`}
                                aria-pressed={intrus}
                                onClick={() => patch({ intrusIndex: i })}
                            >
                                <CloseRounded fontSize="inherit" /> Intrus
                            </button>
                        </div>
                    );
                })}
            </div>
        </>
    );
}

const CLUE_HINTS = ["Le plus difficile", "Plus précis", "Encore plus précis", "Le plus facile"];

function ClueEditor({ draft, patch }: { draft: QuestionDraft; patch: Patch }) {
    const setClue = (index: number, value: string) => {
        const clues = [...draft.clues];
        clues[index] = value;
        patch({ clues });
    };
    return (
        <ol className="qfClues">
            {Array.from({ length: CLUE_COUNT }, (_, i) => (
                <li key={i} className="qfClue" style={{ "--step": i } as React.CSSProperties}>
                    <span className="qfClueHead">
                        <span className="qfClueNum">Indice {i + 1}</span>
                        <span className="qfClueHint">{CLUE_HINTS[i]}</span>
                    </span>
                    <textarea
                        className="qfInput qfTextarea"
                        rows={2}
                        aria-label={`Indice ${i + 1}`}
                        value={draft.clues[i] ?? ""}
                        onChange={(e) => setClue(i, e.target.value)}
                    />
                </li>
            ))}
        </ol>
    );
}

const ANSWER_HELP: Record<string, string> = {
    FREE: "Toutes les formulations acceptées comme justes (orthographes, synonymes…).",
    DCC: "Cash : les réponses acceptées quand le joueur répond sans propositions.",
    FACE_A_FACE: "La réponse à trouver, et ses variantes acceptées.",
};

/** Bloc « Réponses » propre au format. */
export function ModeEditor({ draft, patch }: { draft: QuestionDraft; patch: Patch }) {
    const answerList = (
        <div className="qfField">
            <span className="qfLabel">{draft.mode === "DCC" ? "Réponses Cash" : "Réponses acceptées"}</span>
            <ChipListInput
                values={draft.answers}
                onChange={(answers) => patch({ answers })}
                placeholder="Tape une réponse puis Entrée"
                label={draft.mode === "DCC" ? "Ajouter une réponse Cash" : "Ajouter une réponse acceptée"}
                tone="success"
            />
            <span className="qfHelp">{ANSWER_HELP[draft.mode]}</span>
        </div>
    );
    switch (draft.mode) {
        case "QCM":
            return (
                <>
                    <p className="qfIntro">Remplis les 4 propositions et désigne la bonne.</p>
                    <ChoiceEditor draft={draft} patch={patch} withDuo={false} />
                </>
            );
        case "DCC":
            return (
                <>
                    <p className="qfIntro">
                        <strong>Carré</strong> : les 4 propositions et la bonne. <strong>Duo</strong> : la fausse proposition
                        montrée avec la bonne.
                    </p>
                    <ChoiceEditor draft={draft} patch={patch} withDuo />
                    {answerList}
                </>
            );
        case "FREE":
            return answerList;
        case "VF":
            return (
                <>
                    <p className="qfIntro">L'affirmation est…</p>
                    <VfEditor draft={draft} patch={patch} />
                </>
            );
        case "INTRUS":
            return (
                <>
                    <p className="qfIntro">7 entrées reliées par l'intitulé : une seule est fausse, c'est l'intrus.</p>
                    <IntrusEditor draft={draft} patch={patch} />
                </>
            );
        case "FACE_A_FACE":
            return (
                <>
                    <p className="qfIntro">4 indices révélés un par un, du plus difficile au plus facile.</p>
                    <ClueEditor draft={draft} patch={patch} />
                    {answerList}
                </>
            );
    }
}
