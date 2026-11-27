import { Button } from "@mui/material";
import type { Question } from "shared-types";
import { expectedAnswer } from "./expectedAnswer";
// Mêmes classes que les autres vues présentateur (cf. DuelHostView).
import "../Timer/TimerHostView.css";

/**
 * Écran du présentateur pendant « Les 9 points gagnants » hébergé : lui seul
 * a le texte de la question et la réponse attendue ; il la lit à voix haute
 * puis juge la réponse orale du joueur qui a buzzé (cf. NinePointsGame.hostJudge).
 */
export default function NinePointsHostView({
    question,
    buzzer,
    canJudge,
    onJudge,
}: {
    question?: Question;
    buzzer: string | null;
    canJudge: boolean;
    onJudge: (verdict: "correct" | "wrong") => void;
}) {
    if (!question) {
        return <div className="timerHostWaiting">En attente de la prochaine question…</div>;
    }

    return (
        <div className="timerHostView">
            <div className="timerHostLabel">
                Vue présentateur — lisez la question à voix haute
                {buzzer ? ` · ${buzzer} a buzzé` : ""}
            </div>
            <div className="timerHostQuestion">{question.title}</div>
            <div className="timerHostLabel">Réponse attendue : {expectedAnswer(question)}</div>
            <div className="timerHostButtons">
                <Button className="timerHostButtonOk" disabled={!canJudge} onClick={() => onJudge("correct")}>Bonne réponse</Button>
                <Button className="timerHostButtonKo" disabled={!canJudge} onClick={() => onJudge("wrong")}>Mauvaise réponse</Button>
            </div>
        </div>
    );
}
