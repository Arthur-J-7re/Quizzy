import "./CreateQuestionCss.css"
import TagEditor from './TagEditor';
import AnswerListEditor from './AnswerListEditor';
import QuestionSendButtons from './QuestionSendButtons';
import submitQuestion from './submitQuestion';
import validateBase from './validateBase';

interface CreatefreeFormProps {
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
    themeIds: number[];
    quizzListIds: number[];
    freeData: {creator: number; mode : string; title: string; level: number;tags: string[]; answers: string[] };
  }

export function CreateFreeForm({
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
    themeIds,
    quizzListIds,
    freeData,
  }: CreatefreeFormProps)  {

    const validateFree = () => {
        if (!validateBase(freeData.title, tags, setMessageInfo, setShowMessage)) {
            return false;
        }

        if (freeData.answers.length === 0) {
            setMessageInfo("Il faut au moins une réponse !");
            setShowMessage(true);
            return false;
        }

        if (freeData.answers.some(answer => answer.trim() === "")) {
            setMessageInfo("Toutes les réponses doivent être remplies !");
            setShowMessage(true)
            return false;
        }

        return true;
    }

    const sendFree = (publish: boolean) => {
        if (validateFree()) {
            submitQuestion(question_id, freeData, endTask, { themeIds, quizzListIds, publish });
        }
    };

    return (
    <div className='formContainer'>
        <AnswerListEditor answers={answers} addAnswer={addAnswer} removeAnswer={removeAnswer} />
        <TagEditor tags={tags} addTag={addTag} removeTag={removeTag} />
        <QuestionSendButtons question_id={question_id} onSend={sendFree} />
    </div>
    )
}
