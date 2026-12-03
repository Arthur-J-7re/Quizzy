import { Socket } from "socket.io-client";
import { Button } from "@mui/material";
import {
    DUEL_ACTIONS,
    type DuelAnswerResult,
    type DuelHostQuestionPayload,
    type DuelRanking,
    type DuelState,
    type FaceAFaceState,
} from "shared-types";
import FinalRanking from "../FinalRanking/FinalRanking";
import AnswerCard from "../GameQuestionAnswer/AnswerCard";
import DuelHostView from "./DuelHostView";
import "./DuelBoard.css";
import "../NinePoints/NinePointsBoard.css";
import { useHotkey } from "../../fx/hooks";
import { GameHud } from "../GameUI/GameHud";
import { PlayerTag } from "../GameUI/gamePlayers";

/** Jauge : 4 paliers de `tierDurationMs`, chacun rempli selon le temps écoulé ; le palier courant vaut ses points. */
function Gauge({ faf }: { faf: FaceAFaceState }) {
    return (
        <div className="fafGauge" aria-label={`Palier ${faf.tier + 1} sur ${faf.tierPoints.length} : ${faf.tierPoints[faf.tier]} points`}>
            {faf.tierPoints.map((pts, i) => {
                const fill = Math.min(1, Math.max(0, (faf.elapsedMs - i * faf.tierDurationMs) / faf.tierDurationMs));
                return (
                    <div key={i} className={`fafTier ${i === faf.tier ? "current" : ""}`}>
                        <div className="fafTierFill" style={{ width: `${fill * 100}%` }} />
                        <span className="fafTierLabel">{pts} pt{pts > 1 ? "s" : ""}</span>
                    </div>
                );
            })}
        </div>
    );
}

/**
 * Plateau du Face à Face (Questions pour un Champion, cf. FaceAFaceDuelGame) :
 * tout l'affichage vient de `state.faceAFace`, diffusé à chaque tick de la
 * jauge — rien n'est interpolé côté client.
 */
export default function FaceAFaceBoard({
    socket,
    username,
    state,
    hostQuestion,
    lastResult,
    ranking,
    error,
    isPresentator,
    withPresentator,
}: {
    socket: Socket;
    username: string;
    state: DuelState;
    hostQuestion: DuelHostQuestionPayload | null;
    lastResult: DuelAnswerResult | null;
    ranking: DuelRanking[] | null;
    error: string;
    isPresentator: boolean;
    withPresentator: boolean;
}) {
    const faf = state.faceAFace!;
    const playing = state.phase === "question";
    const myHand = playing && faf.hand === username;
    const myChoice = playing && faf.stage === "choice" && faf.chooser === username;

    // Buzzer au clavier : Espace ou B, seulement quand le bouton BUZZ est affiché.
    useHotkey([" ", "b"], (e) => {
        e.preventDefault();
        socket.emit(DUEL_ACTIONS.buzz);
    }, { enabled: !isPresentator && myHand && faf.stage !== "choice" && faf.stage !== "buzzed" });

    const renderPlay = () => {
        if (!playing) return null;
        if (faf.stage === "choice") {
            return (
                <div className="gStage npPlayZone">
                    <p className="npInfo">Thème</p>
                    <h2 className="fafTheme">{faf.theme}</h2>
                    {myChoice ? (
                        <div className="timerHostButtons">
                            <Button variant="contained" onClick={() => socket.emit(DUEL_ACTIONS.choose, { start: true })}>Je prends la main</Button>
                            <Button variant="outlined" onClick={() => socket.emit(DUEL_ACTIONS.choose, { start: false })}>Je laisse la main</Button>
                        </div>
                    ) : (
                        <p className="npInfo">{faf.chooser} choisit de prendre ou de laisser la main…</p>
                    )}
                </div>
            );
        }

        return (
            <div className="gStage npPlayZone">
                <Gauge faf={faf} />
                {isPresentator ? (
                    <DuelHostView
                        player={faf.hand ?? ""}
                        clue={hostQuestion?.clue}
                        clueIndex={hostQuestion?.clueIndex}
                        cluesTotal={hostQuestion?.cluesTotal}
                        answers={hostQuestion?.answers}
                        buzzed={faf.stage === "buzzed"}
                        onJudge={(verdict) => socket.emit(DUEL_ACTIONS.hostJudge, { verdict })}
                    />
                ) : (
                    <>
                        {faf.clues.length > 0 && (
                            <ol className="fafClues">
                                {faf.clues.map((c, i) => <li key={i}>{c}</li>)}
                            </ol>
                        )}
                        {faf.stage === "buzzed" ? (
                            withPresentator || !myHand ? (
                                <p className="npInfo">{myHand ? "À vous ! Répondez à voix haute." : `${faf.hand} a buzzé…`}</p>
                            ) : (
                                <AnswerCard
                                    key={`${state.questionIndex}-${faf.hand}`}
                                    title={`Votre réponse (${(faf.answerMs ?? 0) / 1000} s)`}
                                    freeText
                                    canAnswer={true}
                                    onSubmit={(value) => socket.emit(DUEL_ACTIONS.answer, { answer: value })}
                                />
                            )
                        ) : myHand ? (
                            <button type="button" className="npBuzzer" onClick={() => socket.emit(DUEL_ACTIONS.buzz)} data-sfx="off">BUZZ<kbd className="fxKbd npBuzzKey">Espace</kbd></button>
                        ) : (
                            <p className="npInfo">{faf.hand} a la main{withPresentator ? " — écoutez le présentateur" : "…"}</p>
                        )}
                    </>
                )}
            </div>
        );
    };

    const renderResult = () => {
        if (!lastResult) return null;
        const who = `${lastResult.player}${lastResult.player === username ? " (vous)" : ""}`;
        const text = lastResult.correct
            ? `${who} trouve : +${lastResult.points ?? 0} pt${(lastResult.points ?? 0) > 1 ? "s" : ""}`
            : lastResult.answer !== undefined
                ? "Personne n'a trouvé"
                : `${who} se trompe : la main passe à ${lastResult.nextActivePlayer}`;
        return (
            <div className={`duelLastResult ${lastResult.correct ? "ok" : "ko"}`}>
                {text}
                {lastResult.answer !== undefined && ` — réponse : ${lastResult.answer}`}
            </div>
        );
    };

    return (
        <div className="gBoard">
            <GameHud
                mode="Duel"
                title="Face à face"
                subtitle={`Premier à ${faf.target} points`}
                progress={state.questionsTotal > 0 ? { index: playing ? state.questionIndex : state.questionsTotal, total: state.questionsTotal } : undefined}
            />

            {error && <div className="gError">{error}</div>}

            <ul className="npScores">
                {state.players.map((p) => {
                    const score = faf.scores[p.name] ?? 0;
                    return (
                        <li key={p.name} className={["npScore", playing && p.name === faf.hand ? "hasHand" : ""].filter(Boolean).join(" ")}>
                            <PlayerTag name={p.name} size={34} you={p.name === username} className="npName" />
                            <span className="npGauge" aria-label={`${score} points sur ${faf.target}`}>
                                <span style={{ width: `${Math.min(100, (score / faf.target) * 100)}%` }} />
                            </span>
                            <span className="npPoints">{score} / {faf.target}</span>
                            {playing && p.name === faf.hand && <span className="npBadge">a la main</span>}
                        </li>
                    );
                })}
            </ul>

            {renderPlay()}
            {renderResult()}

            {ranking && <FinalRanking ranking={ranking} title="Résultat du face à face" currentUsername={username} />}
        </div>
    );
}
