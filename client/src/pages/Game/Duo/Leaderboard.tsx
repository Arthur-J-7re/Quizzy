import { useContext, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import { DUEL_KINDS, DUEL_KIND_LABEL, LEADERBOARD_MIN_GAMES, type DuelKind, type Leaderboard as Board, type LeaderboardRow } from "shared-types";
import { AuthContext } from "../../../context/authentContext";
import makeRequest from "../../../tools/requestScheme";
import { Avatar } from "../../../component/Avatar/Avatar";
import { Segmented } from "../../../component/CreateRoom/CreateRoom";
import { ROUTES } from "../../../routes";
import "../../../component/CreateRoom/createRoom.css";
import "../../CommonCss.css";
import "../../Home/Home.css";
import "./Duo.css";

/** Classements Elo des duels classés, un onglet par mode (`?mode=CHRONO`). */
export function Leaderboard() {
    const [params, setParams] = useSearchParams();
    const requested = String(params.get("mode") ?? "").toUpperCase();
    const kind: DuelKind = (DUEL_KINDS as string[]).includes(requested) ? (requested as DuelKind) : "POINTS";
    const auth = useContext(AuthContext);
    const [board, setBoard] = useState<Board | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setBoard(null);
        setFailed(false);
        makeRequest(`/duel/leaderboard/${kind}`).then(setBoard).catch(() => setFailed(true));
    }, [kind, auth?.user]);

    const me = auth?.user?.Username;
    const row = (r: LeaderboardRow, extraClass = "") => (
        <li key={r.userId} className={`duoBoardRow${r.username === me ? " me" : ""}${extraClass}`}>
            <span className="duoBoardRank">{r.rank}</span>
            <Avatar config={r.avatar} name={r.username} size={36} />
            <span className="duoBoardName">{r.username}</span>
            <span className="duoBoardGames">{r.games} duel{r.games > 1 ? "s" : ""}</span>
            <span className="duoBoardElo">{r.elo}</span>
        </li>
    );

    return (
        <div className="homeContainer duoBoardPage">
            <div className="hero-section">
                <h1 className="hero-title">Classements</h1>
                <p className="hero-subtitle">Elo des duels classés, mode par mode.</p>
            </div>

            <div className="duoBoard">
                <div className="duoBoardTabs">
                    <Segmented
                        value={kind}
                        onChange={(k) => setParams({ mode: k }, { replace: true })}
                        options={DUEL_KINDS.map((k) => ({ value: k, label: DUEL_KIND_LABEL[k] }))}
                    />
                </div>

                {failed && <p className="duoBoardEmpty">Impossible de charger le classement.</p>}
                {!failed && !board && <p className="duoBoardEmpty">Chargement…</p>}
                {board && board.rows.length === 0 && (
                    <p className="duoBoardEmpty">Personne n'est encore classé : il faut {LEADERBOARD_MIN_GAMES} duels classés.</p>
                )}
                {board && board.rows.length > 0 && (
                    <ol className="duoBoardList">
                        {board.rows.map((r) => row(r))}
                        {board.me && <li className="duoBoardGap" aria-hidden>…</li>}
                        {board.me && row(board.me, " mine")}
                    </ol>
                )}

                <Link className="duoLink" to={ROUTES.playDuo}><ArrowBackRounded fontSize="small" /> Retour aux duels</Link>
            </div>
        </div>
    );
}
