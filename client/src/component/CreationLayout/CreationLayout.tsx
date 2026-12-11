import type { ReactNode } from "react";
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import RadioButtonUncheckedRounded from "@mui/icons-material/RadioButtonUncheckedRounded";
import InfoButton from "./InfoButton";
import type { HelpTopic } from "./creationHelp";
import "./CreationLayout.css";

/**
 * Mise en page commune des pages de création (question, quizz, thème,
 * émission) : titre, formulaire en cartes numérotées à gauche, colonne
 * collante à droite (`side` : vérifications et boutons d'enregistrement).
 */
export function CreationPage({ kicker, title, meta, intro, help, side, children }: {
    kicker: string;
    title: string;
    /** Sous le titre : format, statut… */
    meta?: ReactNode;
    /** Court texte d'explication sous le titre. */
    intro?: ReactNode;
    /** Bouton « i » à côté du titre, texte dans creationHelp.ts. */
    help?: HelpTopic;
    side: ReactNode;
    children: ReactNode;
}) {
    return (
        <div className="qfPage">
            <header className="qfHead">
                <span className="qfKicker">{kicker}</span>
                {help ? <div className="qfTitleRow"><h1>{title}</h1><InfoButton topic={help} /></div> : <h1>{title}</h1>}
                {meta && <div className="qfHeadMeta">{meta}</div>}
                {intro && <p className="qfIntro">{intro}</p>}
            </header>
            <div className="qfLayout">
                <div className="qfMain">{children}</div>
                <aside className="qfSide">{side}</aside>
            </div>
        </div>
    );
}

/** Carte du formulaire, numérotée (`step`) dans l'ordre de remplissage. */
export function CreationCard({ step, title, aside, children }: { step?: number; title: ReactNode; aside?: ReactNode; children: ReactNode }) {
    return (
        <section className="qfCard">
            <header className="qfCardHead">
                {step !== undefined && <span className="qfStep">{step}</span>}
                <h2>{title}</h2>
                {aside && <span className="qfCardAside">{aside}</span>}
            </header>
            {children}
        </section>
    );
}

export interface ChecklistItem {
    label: string;
    ok: boolean;
}

/**
 * Carte de la colonne : ce qui manque encore avant d'enregistrer, puis les
 * boutons (`children`) et un éventuel texte d'aide.
 */
export function SaveCard({ checklist, notice, hint, children }: {
    checklist?: ChecklistItem[];
    /** Message au-dessus des boutons (motif de refus…). */
    notice?: ReactNode;
    hint?: ReactNode;
    children: ReactNode;
}) {
    const done = checklist?.filter((c) => c.ok).length ?? 0;
    return (
        <div className="qfSideCard">
            {checklist && checklist.length > 0 && (
                <>
                    <h3 className="qfSideTitle">
                        Avant d'enregistrer
                        <span className="qfCount">{done} / {checklist.length}</span>
                    </h3>
                    <ul className="qfChecklist">
                        {checklist.map((c) => (
                            <li key={c.label} className={c.ok ? "ok" : ""}>
                                {c.ok ? <CheckCircleRounded fontSize="small" /> : <RadioButtonUncheckedRounded fontSize="small" />}
                                {c.label}
                            </li>
                        ))}
                    </ul>
                    <div className="qfProgress" aria-hidden>
                        <span style={{ width: `${(done / checklist.length) * 100}%` }} />
                    </div>
                </>
            )}
            {notice}
            <div className="qfActions">{children}</div>
            {hint && <p className="qfSideHint">{hint}</p>}
        </div>
    );
}

/** Carte « Autres actions » d'un élément existant (dupliquer, supprimer…). */
export function OtherActionsCard({ text, children }: { text: string; children: ReactNode }) {
    return (
        <section className="qfCard qfDanger">
            <div>
                <h2>Autres actions</h2>
                <p>{text}</p>
            </div>
            <div className="qfDangerActions">{children}</div>
        </section>
    );
}
