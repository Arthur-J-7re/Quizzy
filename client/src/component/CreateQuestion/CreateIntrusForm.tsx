import { FormControlLabel, Radio, RadioGroup, TextField } from "@mui/material";
import "./CreateQuestionCss.css"
import TagEditor from './TagEditor';
import QuestionSendButtons from './QuestionSendButtons';
import submitQuestion from './submitQuestion';
import validateBase from './validateBase';

const ENTRY_COUNT = 7;

interface CreateIntrusFormProps {
    question_id: number,
    endTask : () => void;
    setMessageInfo : (message : string) => void;
    setShowMessage : (bool : boolean) => void;
    tags: string[];
    addTag: (tag: string) => void;
    removeTag: (tag: string) => void;
    entries: string[];
    setEntry: (index: number, value: string) => void;
    intrusIndex: number;
    setIntrusIndex: (index: number) => void;
    qcmTitle: string;
    setQcmTitle: (value: string) => void;
    themeIds: number[];
    quizzListIds: number[];
    intrusData: { creator: number; mode: string; title: string; level: number; tags: string[]; entries: string[]; intrusIndex: number; qcmTitle: string };
  }

/**
 * Round "Coup par Coup" (12 Coups de Midi) : 7 entrées reliées par un point
 * commun (l'intitulé partagé, ex. "Quel réalisateur est bien associé à son
 * film ?"), une seule fausse — le créateur désigne laquelle. `qcmTitle` est
 * la formulation inversée utilisée quand la question est tirée hors de son
 * quizz Coup par Coup dédié (ex. "Quel réalisateur n'est PAS bien associé à
 * son film ?", cf. threadHelper.resolveIntrusAsQcm côté serveur).
 */
export function CreateIntrusForm({
    question_id,
    endTask,
    setMessageInfo,
    setShowMessage,
    tags,
    addTag,
    removeTag,
    entries,
    setEntry,
    intrusIndex,
    setIntrusIndex,
    qcmTitle,
    setQcmTitle,
    themeIds,
    quizzListIds,
    intrusData,
  }: CreateIntrusFormProps) {

    const validateIntrus = () => {
        if (!validateBase(intrusData.title, tags, setMessageInfo, setShowMessage)) {
            return false;
        }

        if (!intrusData.qcmTitle.trim()) {
            setMessageInfo("Il faut un intitulé pour l'utilisation en QCM !");
            setShowMessage(true);
            return false;
        }

        if (intrusData.entries.some(entry => !entry.trim())) {
            setMessageInfo("Les 7 entrées doivent toutes être remplies !");
            setShowMessage(true);
            return false;
        }

        return true;
    };

    const sendIntrus = (publish: boolean) => {
        if (validateIntrus()) {
            submitQuestion(question_id, intrusData, endTask, { themeIds, quizzListIds, publish });
        }
    };

    return (
        <div className='formContainer'>
            <TextField
                label="Intitulé en QCM (ex. « Quel réalisateur n'est PAS bien associé à son film ? »)"
                value={qcmTitle}
                onChange={(e) => setQcmTitle(e.target.value)}
                fullWidth
            />
            <h3 className='questionCreationIndication'>Remplissez les 7 entrées et cochez l'intrus, la seule qui est fausse.</h3>
            <RadioGroup
                value={intrusIndex}
                onChange={(e) => setIntrusIndex(Number(e.target.value))}
            >
                {Array.from({ length: ENTRY_COUNT }, (_, index) => (
                    <div className={index === intrusIndex ? "intrusRow intrusRowSelected" : "intrusRow"} key={index}>
                        <FormControlLabel value={index} control={<Radio />} label="Intrus" />
                        <TextField
                            label={`Entrée ${index + 1}`}
                            value={entries[index] ?? ""}
                            onChange={(e) => setEntry(index, e.target.value)}
                            fullWidth
                            size="small"
                        />
                    </div>
                ))}
            </RadioGroup>
            <TagEditor tags={tags} addTag={addTag} removeTag={removeTag} />
            <QuestionSendButtons question_id={question_id} onSend={sendIntrus} />
        </div>
    )
}
