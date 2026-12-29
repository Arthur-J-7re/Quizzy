import type { Socket } from "socket.io-client";
import { REFEREE_ACTIONS, type BrReview } from "shared-types";
import CheckRounded from "@mui/icons-material/CheckRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import RemoveRounded from "@mui/icons-material/RemoveRounded";
import { correctAnswerText } from "../GameUI/correctAnswer";
import { PlayerTag } from "../GameUI/gamePlayers";
import { formatGivenAnswer } from "../List/formatGivenAnswer";
import RefereeOverrideButton, { isRefereeEligible } from "../Referee/RefereeOverrideButton";
import { useHotkey } from "../../fx/hooks";

/**
 * Correction de l'arbitre, avant que les vies ne bougent : question, bonne
 * réponse, puis les réponses déjà jugées par le serveur. Tout le salon la voit,
 * seul l'arbitre a les boutons. L'ordre des joueurs reste fixe : trié par
 * verdict, une ligne sautait sous le doigt à chaque correction.
 */
export default function BrReviewPanel({ socket, review, username, isReferee }: {
    socket: Socket;
    review: BrReview;
    username: string;
    isReferee: boolean;
}) {
    const { question, answers } = review;
    const good = correctAnswerText(question);
    const accepted = (question.mode === "FREE" ? question.answers : question.mode === "DCC" ? question.cash : undefined) ?? [];
    const others = accepted.filter((a) => a !== good);
    const validate = () => socket.emit(REFEREE_ACTIONS.validate);

    // preventDefault : sinon Entrée recliquait aussi sur le dernier verdict changé, qui garde le focus.
    useHotkey("Enter", (e) => { e.preventDefault(); validate(); }, { enabled: isReferee });

    return (
        <section className="gReveal">
            <header className="gRevealHead">
                <span className="gRevealKicker">{isReferee ? "Corrigez les réponses" : "Correction de l'arbitre"}</span>
                <h3>{question.title}</h3>
            </header>
            <div className="gRevealHero">
                <span className="gRevealHeroLabel">La bonne réponse</span>
                <strong className="gRevealHeroText"><CheckRounded fontSize="inherit" /> {good}</strong>
                {others.length > 0 && <span className="brAccepted">Aussi acceptées : {others.join(", ")}</span>}
            </div>
            <ul className="gRevealList">
                {answers.map((a) => {
                    const given = formatGivenAnswer(question, a.given);
                    const state = a.correct ? "ok" : given ? "ko" : "none";
                    const verdict = { ok: "Juste", ko: "Faux", none: "Sans réponse" }[state];
                    const Icon = { ok: CheckRounded, ko: CloseRounded, none: RemoveRounded }[state];
                    return (
                        <li key={a.player} className={`gRevealRow ${state}${a.player === username ? " me" : ""}`}>
                            <span className="gRevealIcon" role="img" aria-label={verdict}><Icon fontSize="inherit" /></span>
                            <PlayerTag name={a.player} size={30} />
                            <span className="gRevealGiven">{given || "Pas de réponse"}</span>
                            <RefereeOverrideButton
                                socket={socket}
                                isReferee={isReferee}
                                eligible={Boolean(given) && isRefereeEligible(question.mode, a.given)}
                                playerName={a.player}
                                currentCorrect={a.correct}
                            />
                        </li>
                    );
                })}
            </ul>
            {isReferee ? (
                <button type="button" className="brValidate fxPulse" onClick={validate}>
                    Valider la correction <kbd className="fxKbd">Entrée</kbd>
                </button>
            ) : (
                <footer className="gRevealNext" role="status">
                    <span>L'arbitre vérifie les réponses<span className="gDots" aria-hidden><i /><i /><i /></span></span>
                </footer>
            )}
        </section>
    );
}
