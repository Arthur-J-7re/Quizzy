import { useCallback, useContext, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@mui/material";
import type { SoloAnswerResult, SoloQuestion, TrainingRecap, TrainingStart } from "shared-types";
import TagFilterPicker from "../../../component/TagPicker/TagFilterPicker";
import { GameHud } from "../../../component/GameUI/GameHud";
import { AuthContext } from "../../../context/authentContext";
import { errorMessage, toast } from "../../../fx/toast";
import { play } from "../../../fx/sound";
import { ROUTES } from "../../../routes";
import { SoloBoard } from "./SoloBoard";
import { soloRequest } from "./soloApi";
import "../../CommonCss.css";
import "../../Home/Home.css";
import "../../../component/GameUI/GameUI.css";
import "./Solo.css";

const FORMATS = [
    { value: "QCM", label: "QCM" },
    { value: "VF", label: "Vrai ou faux" },
    { value: "FREE", label: "Réponse libre" },
    { value: "DCC", label: "Duo, carré, cash" },
    { value: "INTRUS", label: "Intrus" },
];

type Next = SoloQuestion | { exhausted: true; recap: TrainingRecap };

/** Entraînement : questions au hasard, sans chrono ni points, jusqu'à ce qu'on arrête. */
export function TrainingPage() {
    const auth = useContext(AuthContext);
    const username = auth?.user?.Username || "Toi";
    const [tags, setTags] = useState<{ requiredTagNames: string[]; excludedTagNames: string[] }>({ requiredTagNames: [], excludedTagNames: [] });
    const [formats, setFormats] = useState<string[]>(FORMATS.map((f) => f.value));
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [question, setQuestion] = useState<SoloQuestion | null>(null);
    const [result, setResult] = useState<SoloAnswerResult | null>(null);
    const [recap, setRecap] = useState<{ data: TrainingRecap; exhausted: boolean } | null>(null);
    const [score, setScore] = useState({ answered: 0, correct: 0 });
    const [busy, setBusy] = useState(false);

    const loadNext = useCallback(async (id: string) => {
        const next = await soloRequest<Next>(`/training/${id}/next`, {});
        setResult(null);
        if ("exhausted" in next) {
            setRecap({ data: next.recap, exhausted: true });
            setQuestion(null);
            return;
        }
        play("whoosh");
        setQuestion(next);
    }, []);

    const start = async () => {
        if (formats.length === 0) {
            toast.warning("Choisis au moins un format.");
            return;
        }
        setBusy(true);
        try {
            const { sessionId: id } = await soloRequest<TrainingStart>("/training/start", {
                tagNames: tags.requiredTagNames,
                excludedTagNames: tags.excludedTagNames,
                formats,
            });
            setSessionId(id);
            setRecap(null);
            setScore({ answered: 0, correct: 0 });
            await loadNext(id);
        } catch (err) {
            toast.error(errorMessage(err, "Impossible de lancer l'entraînement."));
        } finally {
            setBusy(false);
        }
    };

    const onAnswer = useCallback(async (given: unknown) => {
        if (!sessionId) return;
        try {
            const r = await soloRequest<SoloAnswerResult>(`/training/${sessionId}/answer`, { given });
            play(r.correct ? "correct" : "wrong");
            setScore((s) => ({ answered: s.answered + 1, correct: s.correct + (r.correct ? 1 : 0) }));
            setResult(r);
        } catch (err) {
            toast.error(errorMessage(err));
        }
    }, [sessionId]);

    const onNext = useCallback(() => {
        if (sessionId) loadNext(sessionId).catch((err) => toast.error(errorMessage(err)));
    }, [sessionId, loadNext]);

    const stop = async () => {
        if (!sessionId) return;
        try {
            const data = await soloRequest<TrainingRecap>(`/training/${sessionId}/stop`, {});
            setRecap({ data, exhausted: false });
        } catch (err) {
            toast.error(errorMessage(err));
        }
        setQuestion(null);
        setSessionId(null);
    };

    const toggleFormat = (value: string) =>
        setFormats((current) => current.includes(value) ? current.filter((f) => f !== value) : [...current, value]);

    if (recap) {
        const { data, exhausted } = recap;
        return (
            <div className="homeContainer soloPage">
                <section className="soloPanel">
                    <h1>{exhausted ? "Tu as fait le tour de ces thèmes !" : "Entraînement terminé"}</h1>
                    <p className="soloBig">{data.correct} / {data.answered}</p>
                    <p className="soloMuted">bonne{data.correct > 1 ? "s" : ""} réponse{data.correct > 1 ? "s" : ""}</p>
                    {data.byTag.length > 0 && (
                        <ul className="soloTags">
                            {data.byTag.map((t) => (
                                <li key={t.tag}><span>{t.tag}</span><strong>{t.correct} / {t.answered}</strong></li>
                            ))}
                        </ul>
                    )}
                    <div className="soloActions">
                        <Button className="Button" onClick={() => setRecap(null)}>Recommencer</Button>
                        <Link className="soloLink" to={ROUTES.playSolo}>Retour au Solo</Link>
                    </div>
                </section>
            </div>
        );
    }

    if (question) {
        return (
            <div className="gBoard soloBoard">
                <GameHud
                    mode="Auto"
                    title="Entraînement"
                    subtitle={`${score.correct} bonne${score.correct > 1 ? "s" : ""} réponse${score.correct > 1 ? "s" : ""} sur ${score.answered}`}
                    right={<button type="button" className="soloStop" onClick={stop}>Arrêter</button>}
                />
                <SoloBoard question={question} result={result} username={username} onAnswer={onAnswer} onNext={onNext} />
            </div>
        );
    }

    return (
        <div className="homeContainer soloPage">
            <div className="hero-section">
                <h1 className="hero-title">Entraînement</h1>
                <p className="hero-subtitle">Sans chrono, sans points : tu t'arrêtes quand tu veux.</p>
            </div>
            <section className="soloPanel">
                <h2>Thèmes</h2>
                <TagFilterPicker onChange={setTags} />
                <h2>Formats</h2>
                <div className="soloFormats">
                    {FORMATS.map((f) => (
                        <button key={f.value} type="button" className="soloFormat" aria-pressed={formats.includes(f.value)} onClick={() => toggleFormat(f.value)}>
                            {f.label}
                        </button>
                    ))}
                </div>
                <div className="soloActions">
                    <Button className="Button" disabled={busy} onClick={start}>C'est parti !</Button>
                    <Link className="soloLink" to={ROUTES.playSolo}>Retour</Link>
                </div>
            </section>
        </div>
    );
}
