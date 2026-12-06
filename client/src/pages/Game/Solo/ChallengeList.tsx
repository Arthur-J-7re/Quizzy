import { useContext, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { TextField } from "@mui/material";
import type { ChallengeCard } from "shared-types";
import { AuthContext } from "../../../context/authentContext";
import { Avatar } from "../../../component/Avatar/Avatar";
import { ROUTES } from "../../../routes";
import { soloRequest } from "./soloApi";
import "../../CommonCss.css";
import "../../Home/Home.css";
import "./Solo.css";

/** Défis approuvés, plus récents d'abord ; recherche par titre et filtre « pas encore joués ». */
export function ChallengeList() {
    const navigate = useNavigate();
    const auth = useContext(AuthContext);
    const [search, setSearch] = useState("");
    const [notPlayed, setNotPlayed] = useState(false);
    const [cards, setCards] = useState<ChallengeCard[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        // Petite pause pendant la frappe : une requête par mot, pas par lettre.
        const timer = window.setTimeout(() => {
            const query = new URLSearchParams();
            if (search.trim()) query.set("search", search.trim());
            if (notPlayed) query.set("notPlayed", "1");
            soloRequest<ChallengeCard[]>(`/challenges?${query}`)
                .then((rows) => { setCards(rows); setFailed(false); })
                .catch(() => setFailed(true));
        }, 250);
        return () => window.clearTimeout(timer);
    }, [search, notPlayed, auth?.user]);

    return (
        <div className="homeContainer soloPage">
            <div className="hero-section">
                <h1 className="hero-title">Défis</h1>
                <p className="hero-subtitle">Jusqu'à 1000 points par défi, au premier essai seulement.</p>
            </div>
            <section className="soloPanel">
                <div className="soloListBar">
                    <TextField size="small" label="Rechercher un défi" value={search} onChange={(e) => setSearch(e.target.value)} />
                    {auth?.user && (
                        <label className="soloCheck">
                            <input type="checkbox" checked={notPlayed} onChange={(e) => setNotPlayed(e.target.checked)} /> Pas encore joués
                        </label>
                    )}
                </div>
                {failed && <p className="soloMuted">Impossible de charger les défis.</p>}
                {!failed && !cards && <p className="soloMuted">Chargement…</p>}
                {cards && cards.length === 0 && (
                    <p className="soloMuted">{search || notPlayed ? "Aucun défi ne correspond." : "Aucun défi pour l'instant : crée un quizz Liste et propose-le en défi !"}</p>
                )}
                {cards && cards.length > 0 && (
                    <ul className="soloChallenges">
                        {cards.map((c, i) => (
                            <li key={c.quizzId} className="fxStagger" style={{ "--i": i } as React.CSSProperties}>
                                <button type="button" className="soloChallenge" onClick={() => navigate(ROUTES.playChallenge(c.quizzId))}>
                                    <Avatar config={c.creator.avatar} name={c.creator.username} size={40} />
                                    <span className="soloChallengeMain">
                                        <strong>{c.title}</strong>
                                        <small>par {c.creator.username} · {c.questionCount} questions · {c.players} joueur{c.players > 1 ? "s" : ""}</small>
                                    </span>
                                    {c.myPoints !== null && <span className="soloDone">Fait · {c.myPoints} pts</span>}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                <div className="soloActions">
                    <Link className="soloLink" to={`${ROUTES.leaderboard}?mode=DEFIS`}>Classement des défis</Link>
                    <Link className="soloLink" to={ROUTES.playSolo}>Retour au Solo</Link>
                </div>
            </section>
        </div>
    );
}
