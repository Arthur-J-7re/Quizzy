import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { ChallengeStart, SoloAnswerResult, SoloQuestion } from "shared-types";
import { AuthContext } from "../../../context/authentContext";
import { GameHud } from "../../../component/GameUI/GameHud";
import { GameWaiting } from "../../../component/GameUI/GameWaiting";
import { AnimatedNumber } from "../../../fx/AnimatedNumber";
import { errorMessage, toast } from "../../../fx/toast";
import { play } from "../../../fx/sound";
import { burst } from "../../../fx/celebrate";
import { ROUTES } from "../../../routes";
import { SoloBoard } from "./SoloBoard";
import { soloRequest } from "./soloApi";
import "../../CommonCss.css";
import "../../Home/Home.css";
import "../../../component/GameUI/GameUI.css";
import "./Solo.css";

type Next = SoloQuestion | { finished: true; points: number; correct: number };

const BANNER: Record<string, string> = {
    guest: "Connecte-toi pour marquer des points : cette partie ne compte pas.",
    creator: "C'est ton défi : partie d'essai, sans points.",
    notApproved: "Ce défi attend la modération : partie d'essai, sans points.",
};

/** Partie d'un défi : chronométrée et corrigée par le serveur, 1000 points au maximum. */
export function ChallengePlay() {
    const { id } = useParams();
    const auth = useContext(AuthContext);
    const username = auth?.user?.Username || "Toi";
    const [start, setStart] = useState<ChallengeStart | null>(null);
    const [question, setQuestion] = useState<SoloQuestion | null>(null);
    const [result, setResult] = useState<SoloAnswerResult | null>(null);
    const [finished, setFinished] = useState<number | null>(null);
    const [correctCount, setCorrectCount] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [seconds, setSeconds] = useState<number | null>(null);
    const deadline = useRef<number | null>(null);
    const loading = useRef(false);

    const loadNext = useCallback(async (attemptId: string) => {
        if (loading.current) return;
        loading.current = true;
        try {
            const next = await soloRequest<Next>(`/attempt/${attemptId}/next`, {});
            setResult(null);
            if ("finished" in next) {
                deadline.current = null;
                setQuestion(null);
                setFinished(next.points);
                setCorrectCount(next.correct);
                play("fanfare");
                burst();
                return;
            }
            // Temps restant donné par le serveur : ne dépend pas de l'horloge de l'appareil.
            deadline.current = Date.now() + (next.remainingMs ?? next.durationMs ?? 0);
            play("whoosh");
            setQuestion(next);
        } catch (err) {
            toast.error(errorMessage(err));
        } finally {
            loading.current = false;
        }
    }, []);

    useEffect(() => {
        // StrictMode monte deux fois en dev : sans ce garde, deux parties non classées partaient et les réponses visaient la mauvaise.
        let cancelled = false;
        soloRequest<ChallengeStart>(`/challenge/${id}/start`, {})
            .then((s) => {
                if (cancelled) return;
                setStart(s);
                return loadNext(s.attemptId);
            })
            .catch((err) => { if (!cancelled) setError(errorMessage(err, "Ce défi n'est pas disponible.")); });
        return () => { cancelled = true; };
    }, [id, loadNext]);

    // Compte à rebours ; à zéro sans réponse, on passe à la suivante (la question compte 0).
    useEffect(() => {
        if (!question || result || !start) return;
        const tick = () => {
            if (deadline.current === null) return;
            const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
            setSeconds(left);
            if (left === 0) {
                toast.warning("Temps écoulé !");
                loadNext(start.attemptId);
            }
        };
        tick();
        const timer = window.setInterval(tick, 250);
        return () => window.clearInterval(timer);
    }, [question, result, start, loadNext]);

    const onAnswer = useCallback(async (given: unknown) => {
        if (!start) return;
        try {
            const r = await soloRequest<SoloAnswerResult>(`/attempt/${start.attemptId}/answer`, { given });
            play(r.correct ? "correct" : "wrong");
            setResult(r);
        } catch (err) {
            toast.error(errorMessage(err));
            loadNext(start.attemptId);
        }
    }, [start, loadNext]);

    const onNext = useCallback(() => {
        if (start) loadNext(start.attemptId);
    }, [start, loadNext]);

    if (error) {
        return (
            <div className="homeContainer soloPage">
                <section className="soloPanel">
                    <h1>{error}</h1>
                    <Link className="soloLink" to={ROUTES.playChallenges}>Retour aux défis</Link>
                </section>
            </div>
        );
    }

    if (finished !== null && start) {
        return (
            <div className="homeContainer soloPage">
                <section className="soloPanel soloEnd">
                    <span className="soloMuted">{start.title}</span>
                    <p className="soloBig"><AnimatedNumber value={finished} /> <small>/ 1000</small></p>
                    <p className="soloMuted">{correctCount} bonne{correctCount > 1 ? "s" : ""} réponse{correctCount > 1 ? "s" : ""} sur {start.total}</p>
                    {start.ranked && <p className="soloPoints">Tes points sur ce défi : {finished}</p>}
                    {start.unrankedReason === "alreadyPlayed" && <p className="soloPoints">Seul ton premier essai compte : tes points restent {start.myPoints}.</p>}
                    {start.unrankedReason && BANNER[start.unrankedReason] && <p className="soloMuted">{BANNER[start.unrankedReason]}</p>}
                    <div className="soloActions">
                        <Link className="soloLink" to={ROUTES.playChallenges}>Autres défis</Link>
                        <Link className="soloLink" to={`${ROUTES.leaderboard}?mode=DEFIS`}>Classement</Link>
                    </div>
                </section>
            </div>
        );
    }

    if (!start || !question) {
        return <div className="gBoard soloBoard"><GameWaiting username={username} title="Le défi se prépare…" /></div>;
    }

    const banner = start.unrankedReason === "alreadyPlayed"
        ? `Tu as déjà joué ce défi : tes points restent ${start.myPoints}. Cette partie est pour le plaisir.`
        : start.unrankedReason ? BANNER[start.unrankedReason] : null;

    return (
        <div className="gBoard soloBoard">
            {banner && <p className="soloBanner">{banner}</p>}
            <GameHud
                mode="List"
                title={start.title}
                subtitle={`Question ${question.index + 1} / ${start.total}`}
                progress={{ index: question.index + (result ? 1 : 0), total: start.total }}
                countdown={result ? null : seconds}
                countdownSound={!result}
                right={result ? <span className="gChip">{result.total} pts</span> : undefined}
            />
            <SoloBoard
                question={question}
                result={result}
                username={username}
                onAnswer={onAnswer}
                onNext={onNext}
                nextLabel={result?.finished ? "Voir mon score" : "Question suivante"}
            />
        </div>
    );
}
