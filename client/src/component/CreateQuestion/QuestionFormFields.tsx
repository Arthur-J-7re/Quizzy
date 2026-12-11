import type { ReactNode } from "react";
import { levelColor } from "shared-types";
import ChecklistRounded from "@mui/icons-material/ChecklistRounded";
import KeyboardRounded from "@mui/icons-material/KeyboardRounded";
import ViewQuiltRounded from "@mui/icons-material/ViewQuiltRounded";
import ThumbsUpDownRounded from "@mui/icons-material/ThumbsUpDownRounded";
import PestControlRounded from "@mui/icons-material/PestControlRounded";
import TipsAndUpdatesRounded from "@mui/icons-material/TipsAndUpdatesRounded";
import { CreationCard } from "../CreationLayout/CreationLayout";
import { ChipListInput, ModeEditor } from "./QuestionEditors";
import { MAX_TAGS, type QuestionDraft, type QuestionMode } from "./questionDraft";

export const QUESTION_MODES: { key: QuestionMode; label: string; desc: string; icon: ReactNode }[] = [
    { key: "QCM", label: "QCM", desc: "4 propositions, une bonne", icon: <ChecklistRounded /> },
    { key: "FREE", label: "Réponse libre", desc: "Le joueur tape sa réponse", icon: <KeyboardRounded /> },
    { key: "DCC", label: "Duo / Carré / Cash", desc: "2, 4 ou aucune proposition", icon: <ViewQuiltRounded /> },
    { key: "VF", label: "Vrai ou faux", desc: "Une affirmation à juger", icon: <ThumbsUpDownRounded /> },
    { key: "INTRUS", label: "Intrus", desc: "7 entrées, une fausse", icon: <PestControlRounded /> },
    { key: "FACE_A_FACE", label: "Face à face", desc: "4 indices de plus en plus faciles", icon: <TipsAndUpdatesRounded /> },
];

const LEVEL_LABELS = { green: "Facile", orange: "Moyen", red: "Difficile" } as const;



/** Carte numérotée sur la page, simple section dans un panneau (`compact`). */
function Block({ compact, step, title, children }: { compact?: boolean; step: number; title: ReactNode; children: ReactNode }) {
    if (!compact) return <CreationCard step={step} title={title}>{children}</CreationCard>;
    return (
        <section className="qfCompactBlock">
            <h3 className="qfCompactTitle">{title}</h3>
            {children}
        </section>
    );
}

/** Nombre de cartes rendues par QuestionFormFields hors mode compact (la page numérote les suivantes). */
export const questionFieldsCardCount = (editing: boolean, allowedModes?: QuestionMode[]) =>
    (!editing && (allowedModes?.length ?? 2) > 1 ? 1 : 0) + 2;

/**
 * Format, intitulé, difficulté et réponses d'une question : partagé par la page de création
 * et le panneau de création sur place (`compact`, avec les tags en plus). `allowedModes`
 * restreint les formats proposés là où le panneau est ouvert ; un seul format ⇒ pas de choix.
 */
export function QuestionFormFields({ draft, patch, editing = false, allowedModes, compact = false }: {
    draft: QuestionDraft;
    patch: (next: Partial<QuestionDraft>) => void;
    editing?: boolean;
    allowedModes?: QuestionMode[];
    compact?: boolean;
}) {
    const modes = QUESTION_MODES.filter((m) => !allowedModes || allowedModes.includes(m.key));
    const showFormat = !editing && modes.length > 1;
    const color = levelColor(draft.level);
    let step = 0;
    return (
        <>
            {showFormat && (
                <Block compact={compact} step={++step} title="Format">
                    <div className="qfModes" role="radiogroup" aria-label="Format de la question">
                        {modes.map((m) => (
                            <button
                                type="button"
                                key={m.key}
                                role="radio"
                                aria-checked={draft.mode === m.key}
                                className={`qfMode${draft.mode === m.key ? " on" : ""}`}
                                onClick={() => patch({ mode: m.key })}
                            >
                                <span className="qfModeIcon" aria-hidden>{m.icon}</span>
                                <span className="qfModeLabel">{m.label}</span>
                                <span className="qfModeDesc">{m.desc}</span>
                            </button>
                        ))}
                    </div>
                </Block>
            )}

            <Block compact={compact} step={++step} title="La question">
                <label className="qfField">
                    <span className="qfLabel">{draft.mode === "FACE_A_FACE" ? "Nom interne" : "Intitulé"}</span>
                    <textarea
                        className="qfInput qfTextarea qfTitleInput"
                        rows={2}
                        autoFocus={!editing}
                        value={draft.title}
                        placeholder={draft.mode === "VF" ? "Ex. « La tour Eiffel a été repeinte en rouge à sa construction. »" : "Ex. « Quelle est la capitale de l'Australie ? »"}
                        onChange={(e) => patch({ title: e.target.value })}
                    />
                    {draft.mode === "FACE_A_FACE" && (
                        <span className="qfHelp">Jamais montré aux joueurs : ils ne voient que les 4 indices.</span>
                    )}
                </label>
                <div className="qfField">
                    <span className="qfLabel" id="qf-level">
                        Difficulté <span className={`qfLevelName lvl-${color}`}>{draft.level} · {LEVEL_LABELS[color]}</span>
                    </span>
                    <div className="qfLevels" role="radiogroup" aria-labelledby="qf-level">
                        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                            <button
                                type="button"
                                key={n}
                                role="radio"
                                aria-checked={draft.level === n}
                                aria-label={`Niveau ${n}`}
                                className={`qfLevel lvl-${levelColor(n)}${n <= draft.level ? " filled" : ""}${n === draft.level ? " on" : ""}`}
                                onClick={() => patch({ level: n })}
                                data-sfx="off"
                            >
                                {n}
                            </button>
                        ))}
                    </div>
                </div>
            </Block>

            <Block compact={compact} step={++step} title="Réponses">
                <ModeEditor draft={draft} patch={patch} />
            </Block>

            {compact && <QuestionTagsField draft={draft} patch={patch} />}
        </>
    );
}

export function QuestionTagsField({ draft, patch }: { draft: QuestionDraft; patch: (next: Partial<QuestionDraft>) => void }) {
    return (
        <div className="qfField">
            <span className="qfLabel">Tags</span>
            <ChipListInput
                values={draft.tags}
                onChange={(tags) => patch({ tags })}
                placeholder="Ex. histoire, cinéma… puis Entrée"
                label="Ajouter un tag"
                max={MAX_TAGS}
            />
            <span className="qfHelp">Les tags servent au tirage des questions dans les modes aléatoires.</span>
        </div>
    );
}
