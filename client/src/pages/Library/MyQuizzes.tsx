import { useContext, useEffect, useState } from "react";
import { Button } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../../context/authentContext";
import { CardArea } from "../../component/Card/CardArea/CardArea";
import QuizzCard from "../../component/Card/EntityCard/QuizzCard";
import makeRequest from "../../tools/requestScheme";
import "../CommonCss.css";
import "../Profil/profil.css";
import "../../component/Card/Card.css";

import { ROUTES } from "../../routes";

/** Page "Mes quizz" : reprend le bloc quizz de l'ancien /profil, sans le reste. */
export function MyQuizzes() {
    const auth = useContext(AuthContext);
    const navigate = useNavigate();
    const [quizz, setQuizz] = useState<any[]>([]);
    const [quizzCards, setQuizzCards] = useState<QuizzCard[]>([]);
    const [loading, setLoading] = useState(true);

    const buttonPressedQuizz = (quizzCard: QuizzCard) => {
        const q = quizzCard.getContent();
        navigate(ROUTES.quizzEdit(q.quizz_id, q.mode), { state: { quizz: q } });
    };

    useEffect(() => {
        const fetchData = async () => {
            if (!auth?.user?.id) return;
            try {
                setQuizz(await makeRequest("/quizz"));
            } catch (error) {
                console.error("Erreur lors du fetch :", error);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [auth?.user?.id]);

    useEffect(() => {
        setQuizzCards((quizz ?? []).map((q: any) => {
            return new QuizzCard(q, buttonPressedQuizz, Number(auth?.user?.id), false, ROUTES.quizzEdit(q.quizz_id, q.mode));
        }));
    }, [quizz]);

    if (!auth?.user) {
        return (
            <div>
                <div className="PleaseLogin">
                    <h1>Veuillez-vous inscrire pour voir vos quizz</h1>
                    <Button className="linkLogin" onClick={() => navigate(ROUTES.login)}>Page de connection !</Button>
                </div>
            </div>
        );
    }

    return (
        <div>
            <div className="profilBlock">
                <CardArea title="Vos quizz" emptyText="Vous n'avez pas encore de quizz." emptyAction="Créer un quizz" loading={loading}
                    cards={quizzCards} link={ROUTES.quizzNew()} draggable={false} setUsedCard={() => {}} />
            </div>
        </div>
    );
}

export default MyQuizzes;
