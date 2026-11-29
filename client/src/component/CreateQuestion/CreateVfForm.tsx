import "./CreateQuestionCss.css"
import TagEditor from './TagEditor';
import QuestionSendButtons from './QuestionSendButtons';
import submitQuestion from './submitQuestion';
import validateBase from './validateBase';
import { ToggleButton, ToggleButtonGroup } from '@mui/material';

interface CreateVfFormProps {
    question_id: number,
    endTask : ()=>void;
    setMessageInfo : (message : string) => void;
    setShowMessage : (bool : boolean) => void;
    tags: string[];
    addTag: (tag: string) => void;
    removeTag: (tag: string) => void;
    truth: boolean,
    setTruth: (bool : boolean)=>void;
    themeIds: number[];
    quizzListIds: number[];
    vfData: { creator: number;mode : string;title: string; level: number;tags: string[]; truth: boolean };
  }


export function CreateVfForm({
    question_id,
    endTask,
    setMessageInfo,
    setShowMessage,
    tags,
    addTag,
    removeTag,
    truth,
    setTruth,
    themeIds,
    quizzListIds,
    vfData,
  }: CreateVfFormProps) {

    const validateVf = () => validateBase(vfData.title, tags, setMessageInfo, setShowMessage);

    const sendVF = (publish: boolean) => {
        if (validateVf()) {
            submitQuestion(question_id, vfData, endTask, { themeIds, quizzListIds, publish });
        }
    };

    return (
        <div className='formContainer'>
            <h3 className='questionCreationIndication'>L'affirmation est :</h3>
            <ToggleButtonGroup
                className='vfToggle'
                exclusive
                color="primary"
                value={truth ? "vrai" : "faux"}
                onChange={(_, value) => { if (value) setTruth(value === "vrai"); }}
                aria-label="Bonne réponse"
            >
                <ToggleButton value="vrai">Vraie</ToggleButton>
                <ToggleButton value="faux">Fausse</ToggleButton>
            </ToggleButtonGroup>
            <TagEditor tags={tags} addTag={addTag} removeTag={removeTag} />
            <QuestionSendButtons question_id={question_id} onSend={sendVF} />
        </div>
    )
}
