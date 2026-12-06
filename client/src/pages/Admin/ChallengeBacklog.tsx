import { useEffect, useState } from "react";
import { Button, TextField } from "@mui/material";
import type { Question } from "shared-types";
import makeRequest from "../../tools/requestScheme";
import { confirmDialog, errorMessage, toast } from "../../fx/toast";
import { correctAnswerText } from "../../component/GameUI/correctAnswer";
import { AdminShell } from "./AdminShell";
import "./Admin.css";

interface PendingChallenge {
    quizzId: number;
    title: string;
    creator: string;
    answerDurationMs: number;
    questions: (Question & { question_id: number; title: string })[];
}

/** Modération des défis : un quizz Liste proposé, approuvé ou refusé d'un bloc. */
export function ChallengeBacklog() {
    const [items, setItems] = useState<PendingChallenge[] | null>(null);
    const [reasons, setReasons] = useState<Record<number, string>>({});

    const load = () => makeRequest("/admin/challenges/pending").then(setItems).catch((err) => {
        toast.error(errorMessage(err, "Impossible de charger les défis."));
        setItems([]);
    });
    useEffect(() => { load(); }, []);

    const decide = async (item: PendingChallenge, approve: boolean) => {
        const reason = reasons[item.quizzId]?.trim();
        const ok = await confirmDialog({
            title: approve ? "Approuver ce défi ?" : "Refuser ce défi ?",
            message: approve ? `« ${item.title} » sera jouable par tous et rapportera des points.` : `« ${item.title} » sera renvoyé à ${item.creator}${reason ? ` avec le motif : ${reason}` : ""}.`,
            danger: !approve,
            confirmLabel: approve ? "Approuver" : "Refuser",
        });
        if (!ok) return;
        try {
            await makeRequest(`/admin/challenges/${item.quizzId}/${approve ? "approve" : "reject"}`, "PUT", approve ? {} : { reason });
            toast.success(approve ? "Défi approuvé" : "Défi refusé");
            setItems((list) => list?.filter((i) => i.quizzId !== item.quizzId) ?? null);
        } catch (err) {
            toast.error(errorMessage(err));
        }
    };

    return (
        <AdminShell title="Défis à modérer" subtitle="Les quizz Liste proposés en défi par les joueurs.">
            <div className="adminChallenges">
                {!items && <p>Chargement…</p>}
                {items && items.length === 0 && <p className="adminChallengeEmpty">Aucun défi en attente.</p>}
                {items?.map((item) => (
                    <article key={item.quizzId} className="adminChallenge">
                        <header>
                            <h2>{item.title}</h2>
                            <span>par {item.creator} · {item.questions.length} questions · {Math.round(item.answerDurationMs / 1000)} s par question</span>
                        </header>
                        <ol>
                            {item.questions.map((q) => (
                                <li key={q.question_id}>
                                    <span>{q.title}</span>
                                    <strong>{correctAnswerText(q)}</strong>
                                </li>
                            ))}
                        </ol>
                        <div className="adminChallengeActions">
                            <TextField size="small" label="Motif de refus (facultatif)" value={reasons[item.quizzId] ?? ""}
                                onChange={(e) => setReasons((r) => ({ ...r, [item.quizzId]: e.target.value }))} />
                            <Button className="Button outline" onClick={() => decide(item, false)}>Refuser</Button>
                            <Button className="Button" onClick={() => decide(item, true)}>Approuver</Button>
                        </div>
                    </article>
                ))}
            </div>
        </AdminShell>
    );
}
