import { Question } from "shared-types";
import AnswerCard from "./AnswerCard";

/** Round "Coup par Coup" : 7 entrées reliées par un point commun, une seule fausse (l'intrus) à désigner. */
export default function IntrusAnswer({ question, socket, room_id, username, canAnswer, answerEvent }: { question: Question, socket: any, room_id : string, username: string, canAnswer:boolean, answerEvent?: string }) {
    if (question.mode !== "INTRUS") {
        return null;
    }

    // Ordre d'affichage posé par le serveur (identique pour tous les joueurs
    // de la room) ; l'index soumis reste celui d'origine dans `entries`.
    const order = question.entryOrder ?? question.entries.map((_, i) => i);
    const options = order.map((idx) => ({ key: idx, label: question.entries[idx] }));

    return (
        <AnswerCard
            key={question.question_id}
            title={question.title}
            options={options}
            canAnswer={canAnswer}
            onSubmit={(selected) =>
                socket.emit(answerEvent ?? "answerToQuestion", { question, answer: selected, room_id, username })
            }
        />
    );
}
