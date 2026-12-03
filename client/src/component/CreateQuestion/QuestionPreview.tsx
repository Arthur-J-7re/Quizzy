import CheckRounded from "@mui/icons-material/CheckRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import { CHOICES, CHOICE_LETTERS, type Carre, type QuestionDraft } from "./questionDraft";

const blank = (s: string | undefined, placeholder: string) =>
    s && s.trim() ? s : <span className="qfPreviewBlank">{placeholder}</span>;

/**
 * Aperçu de la question telle que les joueurs la verront, bonne réponse
 * révélée. Mis à jour à chaque frappe.
 */
export function QuestionPreview({ draft }: { draft: QuestionDraft }) {
    const title = draft.mode === "FACE_A_FACE" ? null : (
        <p className="qfPreviewTitle">{blank(draft.title, "Ton intitulé apparaîtra ici")}</p>
    );

    const body = () => {
        switch (draft.mode) {
            case "QCM":
            case "DCC":
                return (
                    <>
                        <div className="qfPreviewGrid">
                            {CHOICES.map((n, i) => (
                                <span
                                    key={n}
                                    className={`qfPreviewTile${draft.answer === n ? " good" : ""}${draft.mode === "DCC" && draft.duo === n ? " duo" : ""}`}
                                >
                                    <b>{CHOICE_LETTERS[i]}</b>
                                    {blank(draft.carre[`ans${n}` as keyof Carre], "…")}
                                </span>
                            ))}
                        </div>
                        {draft.mode === "DCC" && (
                            <p className="qfPreviewNote">
                                Duo : {CHOICE_LETTERS[draft.answer - 1]} ou {CHOICE_LETTERS[draft.duo - 1]}
                                {draft.answers.length > 0 && <> · Cash : {draft.answers.join(", ")}</>}
                            </p>
                        )}
                    </>
                );
            case "FREE":
                return (
                    <>
                        <span className="qfPreviewField">Réponse libre…</span>
                        <p className="qfPreviewNote">
                            {draft.answers.length > 0 ? <>Accepté : {draft.answers.join(", ")}</> : "Aucune réponse acceptée pour l'instant"}
                        </p>
                    </>
                );
            case "VF":
                return (
                    <div className="qfPreviewGrid two">
                        <span className={`qfPreviewTile${draft.truth ? " good" : ""}`}><CheckRounded fontSize="inherit" /> Vrai</span>
                        <span className={`qfPreviewTile${!draft.truth ? " good" : ""}`}><CloseRounded fontSize="inherit" /> Faux</span>
                    </div>
                );
            case "INTRUS":
                return (
                    <ol className="qfPreviewList">
                        {draft.entries.map((e, i) => (
                            <li key={i} className={draft.intrusIndex === i ? "bad" : ""}>
                                {blank(e, `Entrée ${i + 1}`)}
                                {draft.intrusIndex === i && <CloseRounded fontSize="inherit" />}
                            </li>
                        ))}
                    </ol>
                );
            case "FACE_A_FACE":
                return (
                    <>
                        <ol className="qfPreviewList clues">
                            {draft.clues.map((c, i) => <li key={i}>{blank(c, `Indice ${i + 1}`)}</li>)}
                        </ol>
                        <p className="qfPreviewNote">
                            {draft.answers.length > 0 ? <>Réponse : {draft.answers.join(", ")}</> : "Aucune réponse pour l'instant"}
                        </p>
                    </>
                );
        }
    };

    return (
        <div className="qfPreview" aria-label="Aperçu côté joueur">
            {title}
            {body()}
        </div>
    );
}
