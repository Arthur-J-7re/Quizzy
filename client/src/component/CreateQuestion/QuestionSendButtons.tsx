import Button from '@mui/material/Button';
import "./CreateQuestionCss.css";

/**
 * "Créer et publier" n'a de sens qu'à la création : une fois la question
 * créée (`question_id !== 0`), la publication passe par le bouton dédié
 * "Demander la publication" de QuestionCreationForm (statut déjà visible,
 * repasse potentiellement par une correction admin).
 */
export default function QuestionSendButtons({
    question_id,
    onSend,
}: {
    question_id: number;
    onSend: (publish: boolean) => void;
}) {
    return (
        <div className="questionSendButtons">
            <Button className='SendButton' onClick={() => onSend(false)}>
                {question_id === 0 ? "Finaliser la création de" : "Sauvegarder"} la question
            </Button>
            {question_id === 0 && (
                <Button className='SendButton publishButton' onClick={() => onSend(true)}>
                    Créer et publier la question
                </Button>
            )}
        </div>
    );
}
