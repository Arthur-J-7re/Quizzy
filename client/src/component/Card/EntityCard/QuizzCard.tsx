
import "../Card.css";
import Card from "../Card";

/** Nom lisible du type de quizz affiché sur la carte (au lieu du code brut, ex. « JOKER »). */
const QUIZZ_MODE_LABELS: Record<string, string> = {
    LIST: "Liste",
    GRID: "Grid",
    PICKANDBAN: "Pick & Ban",
    BIGBUCKET: "Big Bucket",
    TIMER: "Timer",
    FOUR_IN_A_ROW: "4 à la suite",
    COUP_PAR_COUP: "Coup par Coup",
    FACE_A_FACE_LIST: "Face à face",
    NINE_POINTS: "9 points gagnants",
    JOKER: "Joker en folie",
};

class QuizzCard extends Card{
    private quizz;

    constructor(quizz : any, action : any, owner : number, selected : boolean = false, href? : string){
        super(quizz.title, action,
            owner === quizz.creator,
            quizz.private, QUIZZ_MODE_LABELS[quizz.mode] ?? quizz.mode, undefined, selected, href
        )
        this.quizz = quizz;
    }

    override getId(){
        return this.quizz.quizz_id
    }

    override getContent(){
        return this.quizz
    }

    override match(data : any): boolean{
        const regex = new RegExp(data.searchText, "i");
        if (data.type == "any" || data.type == this.quizz.mode){
            switch (data.scope){
                default:
                    return this.matchList(this.quizz.tags,regex) || this.matchText(this.quizz.title,regex);
                case "tags": 
                    return this.matchList(this.quizz.tags,regex);
                case "statement":
                    return this.matchText(this.quizz.title, regex);

            }
        }
        return false
    }
}


export default QuizzCard;
