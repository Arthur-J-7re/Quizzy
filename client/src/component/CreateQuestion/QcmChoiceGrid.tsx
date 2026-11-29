import type { ReactNode } from "react";
import { Fragment } from "react";
import { FormControlLabel, Radio } from "@mui/material";

type Carre = { ans1: string; ans2: string; ans3: string; ans4: string };
type ChoiceIndex = 1 | 2 | 3 | 4;

const INDICES: ChoiceIndex[] = [1, 2, 3, 4];

/**
 * Les 4 propositions de la grille QCM/DCC, partagées par CreateQcmForm et
 * CreateDccForm. Chaque proposition a un bouton radio « Bonne réponse »
 * explicite (la proposition choisie est encadrée en vert). `renderExtra`
 * (DCC : case « Proposée en Duo ») s'affiche à côté.
 */
export default function QcmChoiceGrid({
    carre,
    setCarre,
    selectedAnswer,
    onSelectAnswer,
    renderExtra,
}: {
    carre: Carre;
    setCarre: (carre: Carre) => void;
    selectedAnswer: number;
    onSelectAnswer: (n: ChoiceIndex) => void;
    renderExtra?: (n: ChoiceIndex) => ReactNode;
}) {
    return (
        <Fragment>
            {INDICES.map((n) => {
                const key = `ans${n}` as keyof Carre;
                const isCorrect = selectedAnswer === n;
                return (
                    <div className={isCorrect ? "answerQcm answerQcmCorrect" : "answerQcm"} key={n}>
                        <label className="questionCreation-label" htmlFor={`answer${n}`}>Proposition {n}</label>
                        <input
                            type="text"
                            autoComplete="off"
                            id={`answer${n}`}
                            value={carre[key] || ""}
                            onChange={(e) => setCarre({ ...carre, [key]: e.target.value })}
                            required
                        />
                        <div className="answerQcmControls">
                            <FormControlLabel
                                control={<Radio size="small" checked={isCorrect} onChange={() => onSelectAnswer(n)} />}
                                label="Bonne réponse"
                            />
                            {renderExtra?.(n)}
                        </div>
                    </div>
                );
            })}
        </Fragment>
    );
}
