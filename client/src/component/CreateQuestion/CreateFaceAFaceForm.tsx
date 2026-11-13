import { TextField } from "@mui/material";
import "./CreateQuestionCss.css"
import TagEditor from './TagEditor';
import AnswerListEditor from './AnswerListEditor';
import QuestionSendButtons from './QuestionSendButtons';
import submitQuestion from './submitQuestion';
import validateBase from './validateBase';

const CLUE_COUNT = 4;
const CLUE_LABELS = ["Indice 1 (le plus difficile)", "Indice 2", "Indice 3", "Indice 4 (le plus facile)"];

interface CreateFaceAFaceFormProps {
    question_id: number,
    endTask : () => void;
    setMessageInfo : (message : string) => void;
    setShowMessage : (bool : boolean) => void;
    tags: string[];
    addTag: (tag: string) => void;
    removeTag: (tag: string) => void;
    answers: string[];
    addAnswer: (answer: string) => void;
    removeAnswer: (answer: string) => void;
    clues: string[];
    setClue: (index: number, value: string) => void;
    themeIds: number[];
    quizzListIds: number[];
    faceAFaceData: {creator: number; mode : string; title: string; level: number; tags: string[]; clues: string[]; answers: string[] };
  }

/**
 * Round "Face à Face" (Questions pour un Champion, grande finale) : 4
 * indices révélés un par un (le plus difficile en premier), toutes les 12
 * secondes tant qu'aucune bonne réponse n'arrive — cf. FaceAFaceDuelGame
 * côté serveur, qui note aussi le nombre de points selon l'indice utilisé.
 * L'intitulé partagé (QuestionCreationForm) sert seulement de nom interne,
 * jamais montré aux joueurs.
 */
export function CreateFaceAFaceForm({
    question_id,
    endTask,
    setMessageInfo,
    setShowMessage,
    tags,
    addTag,
    removeTag,
    answers,
    addAnswer,
    removeAnswer,
    clues,
    setClue,
    themeIds,
    quizzListIds,
    faceAFaceData,
  }: CreateFaceAFaceFormProps)  {

    const validateFaceAFace = () => {
        if (!validateBase(faceAFaceData.title, tags, setMessageInfo, setShowMessage)) {
            return false;
        }

        if (faceAFaceData.clues.some(clue => !clue.trim())) {
            setMessageInfo("Les 4 indices doivent tous être remplis !");
            setShowMessage(true);
            return false;
        }

        if (faceAFaceData.answers.length === 0) {
            setMessageInfo("Il faut au moins une réponse !");
            setShowMessage(true);
            return false;
        }

        if (faceAFaceData.answers.some(answer => answer.trim() === "")) {
            setMessageInfo("Toutes les réponses doivent être remplies !");
            setShowMessage(true)
            return false;
        }

        return true;
    }

    const sendFaceAFace = (publish: boolean) => {
        if (validateFaceAFace()) {
            submitQuestion(question_id, faceAFaceData, endTask, { themeIds, quizzListIds, publish });
        }
    };

    return (
    <div className='formContainer'>
        <h3 className='questionCreationIndication'>Complétez les 4 indices, du plus difficile au plus facile</h3>
        {Array.from({ length: CLUE_COUNT }, (_, index) => (
            <TextField
                key={index}
                label={CLUE_LABELS[index]}
                value={clues[index] ?? ""}
                onChange={(e) => setClue(index, e.target.value)}
                multiline
                minRows={2}
                className="titreLong"
                fullWidth
            />
        ))}
        <AnswerListEditor answers={answers} addAnswer={addAnswer} removeAnswer={removeAnswer} placeholder="Ajouter une réponse acceptée" />
        <TagEditor tags={tags} addTag={addTag} removeTag={removeTag} />
        <QuestionSendButtons question_id={question_id} onSend={sendFaceAFace} />
    </div>
    )
}
