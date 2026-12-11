import { useContext, useEffect, useState } from "react";
import { Button } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../../context/authentContext";
import { CardArea } from "../../component/Card/CardArea/CardArea";
import EmissionCard from "../../component/Card/EntityCard/EmissionCard";
import makeRequest from "../../tools/requestScheme";
import "../CommonCss.css";
import "../Profil/profil.css";
import "../../component/Card/Card.css";

import { ROUTES } from "../../routes";
/** Page "Mes émissions" : reprend le bloc émissions de l'ancien /profil, sans le reste. */
export function MyEmissions() {
    const auth = useContext(AuthContext);
    const navigate = useNavigate();
    const [emissions, setEmissions] = useState<any[]>([]);
    const [emissionCards, setEmissionCards] = useState<EmissionCard[]>([]);
    const [loading, setLoading] = useState(true);

    const buttonPressedEmission = (emissionCard: EmissionCard) => {
        navigate(ROUTES.emissionEdit(emissionCard.getId()), { state: { emission: emissionCard.getContent() } });
    };

    useEffect(() => {
        const fetchData = async () => {
            if (!auth?.user?.id) return;
            try {
                setEmissions(await makeRequest("/emission"));
            } catch (error) {
                console.error("Erreur lors du fetch :", error);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [auth?.user?.id]);

    useEffect(() => {
        setEmissionCards((emissions ?? []).map((emission: any) =>
            new EmissionCard(emission, buttonPressedEmission, Number(auth?.user?.id), false, ROUTES.emissionEdit(emission.emission_id))
        ));
    }, [emissions]);

    if (!auth?.user) {
        return (
            <div>
                <div className="PleaseLogin">
                    <h1>Veuillez-vous inscrire pour voir vos émissions</h1>
                    <Button className="linkLogin" onClick={() => navigate(ROUTES.login)}>Page de connection !</Button>
                </div>
            </div>
        );
    }

    return (
        <div>
            <div className="profilBlock">
                <CardArea title="Vos Émissions" emptyText="Vous n'avez pas encore d'émission." emptyAction="Créer une émission" loading={loading}
                    cards={emissionCards} link={ROUTES.emissionNew} draggable={false} setUsedCard={() => {}} />
            </div>
        </div>
    );
}

export default MyEmissions;
