import { useContext, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import { DUEL_KINDS, DUEL_KIND_LABEL, LEADERBOARD_MIN_GAMES, type AvatarConfig, type ChallengeLeaderboard, type ChallengeLeaderboardRow, type DuelKind, type Leaderboard as Board, type LeaderboardRow } from "shared-types";
import { AuthContext } from "../../../context/authentContext";
import makeRequest from "../../../tools/requestScheme";
import { Avatar } from "../../../component/Avatar/Avatar";
import { Segmented } from "../../../component/CreateRoom/CreateRoom";
import { ROUTES } from "../../../routes";
import "../../../component/CreateRoom/createRoom.css";
import "../../CommonCss.css";
import "../../Home/Home.css";
import "./Duo.css";

type Tab = DuelKind | "DEFIS";
const TABS: Tab[] = [...DUEL_KINDS, "DEFIS"];

/** Ligne commune aux deux classements : Elo d'un mode de duel, ou points des défis. */
interface Row { rank: number; userId: number; username: string; avatar: AvatarConfig | null; value: number; count: string }
const fromDuel = (r: LeaderboardRow): Row => ({ ...r, value: r.elo, count: `${r.games} duel${r.games > 1 ? "s" : ""}` });
const fromChallenge = (r: ChallengeLeaderboardRow): Row => ({ ...r, value: r.points, count: `${r.challenges} défi${r.challenges > 1 ? "s" : ""}` });

/** Classements : Elo des duels classés par mode, et points des défis (`?mode=CHRONO`, `?mode=DEFIS`). */
export function Leaderboard() {
    const [params, setParams] = useSearchParams();
    const requested = String(params.get("mode") ?? "").toUpperCase();
    const kind: Tab = (TABS as string[]).includes(requested) ? (requested as Tab) : "POINTS";
    const auth = useContext(AuthContext);
    const [board, setBoard] = useState<{ rows: Row[]; me: Row | null } | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setBoard(null);
        setFailed(false);
        const load = kind === "DEFIS"
            ? makeRequest("/solo/leaderboard").then((b: ChallengeLeaderboard) => ({ rows: b.rows.map(fromChallenge), me: b.me && fromChallenge(b.me) }))
            : makeRequest(`/duel/leaderboard/${kind}`).then((b: Board) => ({ rows: b.rows.map(fromDuel), me: b.me && fromDuel(b.me) }));
        load.then(setBoard).catch(() => setFailed(true));
    }, [kind, auth?.user]);

    const me = auth?.user?.Username;
    const row = (r: Row, extraClass = "") => (
        <li key={r.userId} className={`duoBoardRow${r.username === me ? " me" : ""}${extraClass}`}>
            <span className="duoBoardRank">{r.rank}</span>
            <Avatar config={r.avatar} name={r.username} size={36} />
            <span className="duoBoardName">{r.username}</span>
            <span className="duoBoardGames">{r.count}</span>
            <span className="duoBoardElo">{r.value}</span>
        </li>
    );

    return (
        <div className="homeContainer duoBoardPage">
            <div className="hero-section">
                <h1 className="hero-title">Classements</h1>
                <p className="hero-subtitle">{kind === "DEFIS" ? "Points gagnés sur les défis de la communauté." : "Elo des duels classés, mode par mode."}</p>
            </div>

            <div className="duoBoard">
                <div className="duoBoardTabs">
                    <Segmented
                        value={kind}
                        onChange={(k) => setParams({ mode: k }, { replace: true })}
                        options={TABS.map((k) => ({ value: k, label: k === "DEFIS" ? "Défis" : DUEL_KIND_LABEL[k] }))}
                    />
                </div>

                {failed && <p className="duoBoardEmpty">Impossible de charger le classement.</p>}
                {!failed && !board && <p className="duoBoardEmpty">Chargement…</p>}
                {board && board.rows.length === 0 && (
                    <p className="duoBoardEmpty">{kind === "DEFIS" ? "Personne n'a encore marqué de points en défi." : `Personne n'est encore classé : il faut ${LEADERBOARD_MIN_GAMES} duels classés.`}</p>
                )}
                {board && board.rows.length > 0 && (
                    <ol className="duoBoardList">
                        {board.rows.map((r) => row(r))}
                        {board.me && <li className="duoBoardGap" aria-hidden>…</li>}
                        {board.me && row(board.me, " mine")}
                    </ol>
                )}

                {kind === "DEFIS"
                    ? <Link className="duoLink" to={ROUTES.playChallenges}><ArrowBackRounded fontSize="small" /> Retour aux défis</Link>
                    : <Link className="duoLink" to={ROUTES.playDuo}><ArrowBackRounded fontSize="small" /> Retour aux duels</Link>}
            </div>
        </div>
    );
}
