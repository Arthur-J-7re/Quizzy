import { useContext, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded";
import QuizOutlined from "@mui/icons-material/QuizOutlined";
import LocalOfferOutlined from "@mui/icons-material/LocalOfferOutlined";
import LiveTvOutlined from "@mui/icons-material/LiveTvOutlined";
import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded";
import HourglassTopRounded from "@mui/icons-material/HourglassTopRounded";
import AutoAwesomeRounded from "@mui/icons-material/AutoAwesomeRounded";
import type { CreationKind, CreationsSummary, RecentCreation } from "shared-types";
import { AuthContext } from "../../context/authentContext";
import makeRequest from "../../tools/requestScheme";
import { Avatar } from "../../component/Avatar/Avatar";
import { useMyAvatar } from "../../component/Avatar/avatarStore";
import { Kbd } from "../../fx/GlobalShortcuts";
import "../CommonCss.css";
import "./MyCreations.css";

interface KindInfo {
    label: string;
    one: string;
    description: string;
    icon: ReactNode;
    list: string;
    create: string;
    createLabel: string;
    /** Seconde touche de la navigation `G` (cf. GlobalShortcuts). */
    key: string;
}

const KINDS: Record<CreationKind, KindInfo> = {
    question: {
        label: "Questions", one: "Question", description: "La matière première de tous les quizz.",
        icon: <HelpOutlineRounded />, list: "/my-questions", create: "/create-a-question", createLabel: "Nouvelle question", key: "Q",
    },
    quizz: {
        label: "Quizz", one: "Quizz", description: "Des questions assemblées pour un mode de jeu.",
        icon: <QuizOutlined />, list: "/my-quizzes", create: "/create-a-quizz", createLabel: "Nouveau quizz", key: "Z",
    },
    theme: {
        label: "Thèmes", one: "Thème", description: "Des sujets pour tirer les questions au hasard.",
        icon: <LocalOfferOutlined />, list: "/my-themes", create: "/create-a-theme", createLabel: "Nouveau thème", key: "T",
    },
    emission: {
        label: "Émissions", one: "Émission", description: "Une soirée complète, étape par étape.",
        icon: <LiveTvOutlined />, list: "/my-emissions", create: "/create-an-emission", createLabel: "Nouvelle émission", key: "E",
    },
};
const ORDER: CreationKind[] = ["question", "quizz", "theme", "emission"];

const MODE_LABEL: Record<string, string> = {
    QCM: "QCM", FREE: "Libre", DCC: "Duo / Carré / Cash", VF: "Vrai ou faux", INTRUS: "Intrus", FACE_A_FACE: "Face à face",
    LIST: "Liste", GRID: "Grille", PICKANDBAN: "Pick & Ban", TIMER: "Chrono", JOKER: "Joker", NINE_POINTS: "9 points",
};

const STATUS: { key: keyof CreationsSummary["questionStatus"]; label: string }[] = [
    { key: "approved", label: "Publiques" },
    { key: "pending", label: "En validation" },
    { key: "rejected", label: "Refusées" },
    { key: "private", label: "Privées" },
];

const STATUS_LABEL: Record<string, string> = { approved: "Publique", pending: "En validation", rejected: "Refusée", private: "Privée" };

const QUIZZ_EDIT: Record<string, string> = {
    LIST: "/modify-a-quizz", GRID: "/modify-a-grid-quizz", PICKANDBAN: "/modify-a-pickban-quizz",
    TIMER: "/modify-a-timer-quizz", JOKER: "/modify-a-joker-quizz",
};

const editPath = (c: RecentCreation): string => {
    switch (c.kind) {
        case "question": return `/modify-a-question/${c.id}`;
        case "quizz": return `${QUIZZ_EDIT[c.mode ?? ""] ?? "/modify-a-quizz"}/${c.id}`;
        case "theme": return `/modify-a-theme/${c.id}`;
        case "emission": return `/modify-an-emission/${c.id}`;
    }
};

const relative = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
function ago(iso: string): string {
    const diff = (new Date(iso).getTime() - Date.now()) / 1000;
    const steps: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
    for (const [unit, sec] of steps) if (Math.abs(diff) >= sec) return relative.format(Math.round(diff / sec), unit);
    return "à l'instant";
}

/**
 * « Mes créations » : tableau de bord de la bibliothèque. Compteurs par type
 * (avec les raccourcis `G` + lettre), état de publication des questions,
 * alertes (questions refusées à corriger) et dernières créations. Le détail
 * de chaque type reste sur sa page, filtrée et paginée côté serveur.
 */
export function Profil() {
    const auth = useContext(AuthContext);
    const navigate = useNavigate();
    const myAvatar = useMyAvatar();
    const [summary, setSummary] = useState<CreationsSummary | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        if (!auth?.user) return;
        makeRequest("/user/creations")
            .then((s: CreationsSummary) => setSummary(s))
            .catch(() => setFailed(true));
    }, [auth?.user]);

    if (!auth?.user) {
        return (
            <div className="mcPage">
                <div className="mcEmpty">
                    <AutoAwesomeRounded />
                    <h1>Connecte-toi pour retrouver tes créations</h1>
                    <p>Questions, quizz, thèmes et émissions : tout ce que tu crées est rangé ici.</p>
                    <Button className="Button" onClick={() => navigate("/login")}>Se connecter</Button>
                </div>
            </div>
        );
    }

    const total = summary ? ORDER.reduce((n, k) => n + summary.counts[k], 0) : null;
    const qs = summary?.questionStatus;

    return (
        <div className="mcPage">
            <header className="mcHero">
                <Avatar config={myAvatar} name={auth.user.Username} size={68} />
                <div className="mcHeroText">
                    <span className="mcKicker">Ta bibliothèque</span>
                    <h1>Mes créations</h1>
                    <p>
                        {total === null ? "Chargement…" : total === 0
                            ? "Rien pour l'instant : à toi de jouer !"
                            : <>{total} création{total > 1 ? "s" : ""}{qs && qs.approved > 0 && <> · {qs.approved} question{qs.approved > 1 ? "s" : ""} jouable{qs.approved > 1 ? "s" : ""} par tous</>}</>}
                    </p>
                </div>
                <button type="button" className="mcPrimary" onClick={() => navigate("/create-a-question")}>
                    <AddRounded fontSize="small" /> Nouvelle question
                    <span className="fxKbdHint" aria-hidden><Kbd>G</Kbd><Kbd>C</Kbd></span>
                </button>
            </header>

            {failed && <p className="mcNotice warn"><ErrorOutlineRounded fontSize="small" /> Impossible de charger le résumé. Les pages ci-dessous restent accessibles.</p>}
            {qs && qs.rejected > 0 && (
                <button type="button" className="mcNotice warn" onClick={() => navigate("/my-questions")}>
                    <ErrorOutlineRounded fontSize="small" />
                    <span><strong>{qs.rejected} question{qs.rejected > 1 ? "s" : ""} refusée{qs.rejected > 1 ? "s" : ""}</strong> : corrige-les et redemande la publication.</span>
                    <ArrowForwardRounded fontSize="small" />
                </button>
            )}
            {qs && qs.pending > 0 && (
                <p className="mcNotice">
                    <HourglassTopRounded fontSize="small" />
                    <span>{qs.pending} question{qs.pending > 1 ? "s" : ""} en attente de validation par un admin.</span>
                </p>
            )}

            <section className="mcGrid" aria-label="Types de créations">
                {ORDER.map((kind) => {
                    const k = KINDS[kind];
                    const count = summary?.counts[kind];
                    return (
                        <article key={kind} className={`mcCard ${kind}`}>
                            <button type="button" className="mcCardMain" onClick={() => navigate(k.list)}>
                                <span className="mcIcon">{k.icon}</span>
                                <span className="mcCount">{count ?? "–"}</span>
                                <span className="mcLabel">{k.label}</span>
                                <span className="mcDesc">{k.description}</span>
                                {kind === "question" && qs && summary.counts.question > 0 && (
                                    <span className="mcStatus">
                                        <span className="mcStatusBar" aria-hidden>
                                            {STATUS.map((s) => qs[s.key] > 0 && (
                                                <i key={s.key} className={s.key} style={{ flexGrow: qs[s.key] }} />
                                            ))}
                                        </span>
                                        <span className="mcStatusLegend">
                                            {STATUS.filter((s) => qs[s.key] > 0).map((s) => (
                                                <span key={s.key}><i className={s.key} />{qs[s.key]} {s.label.toLowerCase()}</span>
                                            ))}
                                        </span>
                                    </span>
                                )}
                            </button>
                            <footer className="mcCardFoot">
                                <button type="button" className="mcLink" onClick={() => navigate(k.list)}>
                                    Tout voir <ArrowForwardRounded fontSize="inherit" />
                                </button>
                                <span className="fxKbdHint" aria-hidden><Kbd>G</Kbd><Kbd>{k.key}</Kbd></span>
                                <button type="button" className="mcCreate" onClick={() => navigate(k.create)} aria-label={k.createLabel} title={k.createLabel}>
                                    <AddRounded fontSize="small" />
                                </button>
                            </footer>
                        </article>
                    );
                })}
            </section>

            <section className="mcRecent">
                <h2>Dernières créations</h2>
                {!summary && !failed && (
                    <ul className="mcRecentList" aria-hidden>
                        {[0, 1, 2].map((i) => <li key={i} className="mcSkeleton" />)}
                    </ul>
                )}
                {summary && summary.latest.length === 0 && (
                    <div className="mcEmpty small">
                        <AutoAwesomeRounded />
                        <p>Ta première création apparaîtra ici. Commence par une question : c'est la brique de tout le reste.</p>
                    </div>
                )}
                {summary && summary.latest.length > 0 && (
                    <ul className="mcRecentList">
                        {summary.latest.map((c) => (
                            <li key={`${c.kind}-${c.id}`}>
                                <button type="button" className={`mcRecentItem ${c.kind}`} onClick={() => navigate(editPath(c))}>
                                    <span className="mcIcon small">{KINDS[c.kind].icon}</span>
                                    <span className="mcRecentText">
                                        <span className="mcRecentTitle">{c.title}</span>
                                        <span className="mcRecentMeta">
                                            {KINDS[c.kind].one}
                                            {c.mode && <> · {MODE_LABEL[c.mode] ?? c.mode}</>}
                                            {" · "}{ago(c.createdAt)}
                                        </span>
                                    </span>
                                    {c.status && <span className={`mcBadge ${c.status}`}>{STATUS_LABEL[c.status] ?? c.status}</span>}
                                    <ArrowForwardRounded fontSize="small" className="mcRecentArrow" />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}
