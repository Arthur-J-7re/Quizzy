import { Button } from "@mui/material";
// Réutilise le CSS de TimerHostView (mêmes classes) plutôt que de dupliquer
// un style quasi identique pour un 2e écran présentateur.
import "../Timer/TimerHostView.css";

/**
 * Écran du présentateur pendant un quizz Duel "Face à Face" hébergé : le
 * texte de l'indice n'est jamais montré aux joueurs, seulement à lui — il le
 * lit à voix haute et juge lui-même la réponse (cf. FaceAFaceDuelGame.hostJudge).
 */
export default function DuelHostView({
    player,
    clue,
    clueIndex,
    cluesTotal,
    onJudge,
}: {
    player: string;
    clue?: string;
    clueIndex?: number;
    cluesTotal?: number;
    onJudge: (verdict: "correct" | "wrong") => void;
}) {
    if (clue === undefined) {
        return <div className="timerHostWaiting">En attente du prochain indice…</div>;
    }

    return (
        <div className="timerHostView">
            <div className="timerHostLabel">
                Vue présentateur — lisez l'indice {(clueIndex ?? 0) + 1}/{cluesTotal ?? 4} à voix haute pour {player}
            </div>
            <div className="timerHostQuestion">{clue}</div>
            <div className="timerHostButtons">
                <Button className="timerHostButtonOk" onClick={() => onJudge("correct")}>Bonne réponse</Button>
                <Button className="timerHostButtonKo" onClick={() => onJudge("wrong")}>Mauvaise réponse</Button>
            </div>
        </div>
    );
}
