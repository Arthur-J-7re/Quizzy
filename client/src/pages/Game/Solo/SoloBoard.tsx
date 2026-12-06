import { useMemo, useRef, type ReactNode } from "react";
import type { Question, SoloAnswerResult, SoloQuestion } from "shared-types";
import GameQuestionAnswer from "../../../component/GameQuestionAnswer/GameQuestionAnswer";
import { ResultReveal } from "../../../component/GameUI/ResultReveal";
import { formatGivenAnswer } from "../../../component/List/formatGivenAnswer";
import { useHotkey } from "../../../fx/hooks";

/**
 * Plateau solo (entraînement et défis) : la question tant qu'on n'a pas
 * répondu, puis le verdict avec la bonne réponse en grand.
 */
export function SoloBoard({ question, result, username, onAnswer, onNext, nextLabel = "Question suivante" }: {
    question: SoloQuestion;
    result: SoloAnswerResult | null;
    username: string;
    onAnswer: (given: unknown) => void;
    onNext: () => void;
    nextLabel?: string;
}) {
    // Une seule réponse envoyée par question, même si la requête tarde (double clic).
    const sentFor = useRef<number | null>(null);
    const index = question.index;
    // Les composants de réponse émettent sur un socket : on leur en prête un faux qui appelle le serveur solo.
    const fakeSocket = useMemo(() => ({
        emit: (_event: string, payload: { answer: unknown }) => {
            if (sentFor.current === index) return;
            sentFor.current = index;
            onAnswer(payload.answer);
        },
    }), [onAnswer, index]);

    useHotkey("Enter", (e) => {
        if (e.repeat) return;
        e.preventDefault();
        onNext();
    }, { enabled: Boolean(result) });

    if (!result) {
        return (
            <div className="gStage" key={question.index}>
                <GameQuestionAnswer question={question.question as Question} socket={fakeSocket} room_id="" username={username} canAnswer answerEvent="solo:answer" />
            </div>
        );
    }

    const revealed = result.correctAnswer as Question;
    return (
        <ResultReveal
            question={revealed}
            username={username}
            rows={[{
                player: username,
                given: result.given === null || result.given === undefined ? "" : formatGivenAnswer(revealed, result.given),
                correct: result.correct,
                badge: result.points > 0 ? `+${result.points} pts` : undefined,
            }]}
            next={(
                <button type="button" className="soloNext" onClick={onNext}>
                    {nextLabel as ReactNode} <kbd className="fxKbd">Entrée</kbd>
                </button>
            )}
        />
    );
}
