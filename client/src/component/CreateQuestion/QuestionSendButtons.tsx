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
        <div className="questionSendArea">
            <div className="questionSendButtons">
                <Button className='Button outline' onClick={() => onSend(false)}>
                    {question_id === 0 ? "Enregistrer (privée)" : "Enregistrer les modifications"}
                </Button>
                {question_id === 0 && (
                    <Button className='Button' onClick={() => onSend(true)}>
                        Enregistrer et demander la publication
                    </Button>
                )}
            </div>
            {question_id === 0 && (
                <p className="questionSendHint">
                    Privée : visible par vous seul, utilisable dans vos quizz. Publication : un admin vérifie la question avant qu'elle soit visible par tous.
                </p>
            )}
        </div>
    );
}
