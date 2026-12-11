import { Fragment, type CSSProperties, type Dispatch, type SetStateAction } from "react"
import { Link } from "react-router-dom"
import AddRounded from "@mui/icons-material/AddRounded"
import { Avatar } from "../../Avatar/Avatar"
import Card from "../Card"

/** Créature de l'état vide : yeux endormis, rien à montrer. */
const EMPTY_AVATAR = { color: 3, shape: 0, eyes: 4, mouth: 4, accessory: 0, pattern: 0 };
const SKELETON_COUNT = 6;

export function CardArea(
    {
        title,
        cards,
        emptyText,
        link,
        draggable = false,
        setUsedCard = ()=>{},
        loading = false,
        emptyAction = "Créer",
    } : {
        title : string,
        cards : Card[],
        emptyText : string,
        link : string,
        draggable : boolean,
        setUsedCard : Dispatch<SetStateAction<Card[]>>,
        /** Données pas encore arrivées : cartes fantômes au lieu du message vide (qui s'affichait à tort à chaque ouverture). */
        loading?: boolean,
        /** Libellé du bouton de l'état vide (avec `link`). */
        emptyAction?: string,
    }
) {
    const handleDragStart = (event: React.DragEvent<HTMLDivElement>, index: number) => {
        event.dataTransfer.setData("index", index.toString());
    };
        
    const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault(); // Permet le drop
    };
    
    const handleDrop = (event: React.DragEvent<HTMLDivElement>, newIndex: number) => {
        event.preventDefault();
        const oldIndex = Number(event.dataTransfer.getData("index"));
        setUsedCard((prevCards : Card[]) => {
            const updatedCards = [...prevCards];
            const [movedCard] = updatedCards.splice(oldIndex, 1);
            updatedCards.splice(newIndex, 0, movedCard);
            return updatedCards;
        });
    }; 
    return (
        <>
            <div className="subTitle">{title}</div>
            <div className="CardArea" aria-busy={loading && cards.length === 0}>
                {cards.length > 0 ? (
                    cards.map((Card, index) => (
                        draggable ?
                        <div
                            key={Card.getId()}
                            draggable
                            onDragStart={(event) => handleDragStart(event, index)}
                            onDragOver={handleDragOver}
                            onDrop={(event) => handleDrop(event, index)}
                            style={{
                                cursor: "grab",
                            }}
                            className="dragZone"
                        >
                            {Card.show()}
                        </div>
                        :
                        <Fragment key={Card.getId()}>{Card.show()}</Fragment>
                    ))
                ) : loading ? (
                    Array.from({ length: SKELETON_COUNT }, (_, i) => (
                        <div key={i} className="questionCardContainer cardSkeleton" aria-hidden style={{ "--i": i } as CSSProperties}>
                            <span className="fxSkeleton" style={{ width: `${70 - (i % 3) * 12}%`, height: 14 }} />
                            <span className="fxSkeleton" style={{ width: "40%", height: 12 }} />
                            <span className="cardSkeletonBottom">
                                <span className="fxSkeleton" style={{ width: 64, height: 18, borderRadius: 999 }} />
                                <span className="fxSkeleton" style={{ width: 15, height: 15, borderRadius: 999 }} />
                            </span>
                        </div>
                    ))
                ) : (
                    <div className="cardEmpty">
                        <Avatar config={EMPTY_AVATAR} name="Rien ici" size={72} />
                        <p>{emptyText}</p>
                        {link && (
                            <Link to={link} className="cardEmptyAction">
                                <AddRounded fontSize="small" /> {emptyAction}
                            </Link>
                        )}
                    </div>
                )}
            </div>
        </>
    )
}