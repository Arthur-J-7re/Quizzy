import "./CreateQuestionCss.css"
import TagEditor from './TagEditor';
import QcmChoiceGrid from './QcmChoiceGrid';
import QuestionSendButtons from './QuestionSendButtons';
import submitQuestion from './submitQuestion';
import validateBase from './validateBase';

interface CreateQCMFormProps {
    question_id: number,
    endTask : () => void;
    setMessageInfo : (message : string) => void;
    setShowMessage : (bool : boolean) => void;
    tags: string[];
    addTag: (tag: string) => void;
    removeTag: (tag: string) => void;
    carre: { ans1: string; ans2: string; ans3: string; ans4: string };
    setCarre: React.Dispatch<React.SetStateAction<{ ans1: string; ans2: string; ans3: string; ans4: string }>>;
    themeIds: number[];
    quizzListIds: number[];
    qcmData: {creator: number;mode : string;title: string;level: number; tags: string[]; choices: { ans1: string; ans2: string; ans3: string; ans4: string }; answer: number };
    setQcmData: React.Dispatch<React.SetStateAction<CreateQCMFormProps["qcmData"]>>;
}


export function CreateQCMForm({
    question_id,
    endTask,
    setMessageInfo,
    setShowMessage,
    tags,
    addTag,
    removeTag,
    carre,
    setCarre,
    themeIds,
    quizzListIds,
    qcmData,
    setQcmData,
  }: CreateQCMFormProps) {

    const validateQcm = () => {
        if (!validateBase(qcmData.title, tags, setMessageInfo, setShowMessage)) {
            return false;
        }

        if (!qcmData.choices.ans1.trim() ||
            !qcmData.choices.ans2.trim() ||
            !qcmData.choices.ans3.trim() ||
            !qcmData.choices.ans4.trim()) {
            setMessageInfo("Toutes les réponses doivent être remplies !");
            setShowMessage(true);
            return false;
        }

        return true;
    };

    const sendQcm = (publish: boolean) => {
        if (validateQcm()) {
            submitQuestion(question_id, qcmData, endTask, { themeIds, quizzListIds, publish });
        }
    };

    return (
        <div className='formContainer'>
            <div className='carre'>
                <h3 className='questionCreationIndication'>Complétez les différentes propositions et cochez la bonne réponse</h3>
                <QcmChoiceGrid
                    carre={carre}
                    setCarre={setCarre}
                    selectedAnswer={qcmData.answer}
                    onSelectAnswer={(n) => setQcmData({ ...qcmData, answer: n })}
                />
            </div>
            <TagEditor tags={tags} addTag={addTag} removeTag={removeTag} />
            <QuestionSendButtons question_id={question_id} onSend={sendQcm} />
        </div>
    )
}
