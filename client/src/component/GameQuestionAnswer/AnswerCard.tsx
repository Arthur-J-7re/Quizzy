import { Button } from "@mui/material";
import { useRef, useState, type CSSProperties } from "react";
import KeyboardReturnRounded from "@mui/icons-material/KeyboardReturnRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import { play } from "../../fx/sound";
import { vibrate } from "../../fx/celebrate";
import { useHotkey } from "../../fx/hooks";
import { useTeamDraft } from "../Teams/useTeamDraft";
import { PlayerAvatar, useGamePlayers } from "../GameUI/gamePlayers";
import "./GameQuestionAnswer.css";

export interface AnswerOption {
    key: number | string;
    label: string;
}

const LETTERS = ["a", "b", "c", "d"];
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * Socle commun aux composants de réponse (QCM/Carré/Duo/Cash/VF/Free) :
 * intitulé, une liste d'options cliquables OU un champ texte libre, bouton
 * d'envoi. Chaque mode de question reste un petit adaptateur au-dessus
 * (cf. QcmAnswer, CarreAnswer...) qui construit `options`/`freeText` et le
 * payload `socket.emit` propre à son mode.
 *
 * Clavier : 1-9 (ou A-D jusqu'à 4 options) pour choisir, Entrée pour valider.
 * Double-clic/double-tap sur une option = choisir et valider d'un coup.
 *
 * Monter avec `key={question.question_id}` côté appelant : le remontage React
 * remet `selected` à zéro à chaque nouvelle question, sans state ni effet
 * dédiés.
 */
export default function AnswerCard({
    title,
    options,
    freeText = false,
    canAnswer,
    onSubmit,
    onSelect,
}: {
    title: string;
    options?: AnswerOption[];
    freeText?: boolean;
    canAnswer: boolean;
    onSubmit: (value: string | number) => void;
    /** Sélection ou saisie en cours, pas encore envoyée (Phare Ouest l'envoie seul à la fin du chrono). */
    onSelect?: (value: string | number) => void;
}) {
    const [selected, setSelected] = useState<string | number>("");
    // Dernière valeur envoyée : évite de renvoyer deux fois la même réponse
    // (double Entrée, double clic) et affiche l'état « verrouillé ».
    const [locked, setLocked] = useState<string | number | null>(null);
    const lastTap = useRef<{ key: string | number; at: number } | null>(null);
    const list = options ?? [];
    // Salon en équipes : sélections des coéquipiers (réponse commune).
    const team = useTeamDraft(title);
    const { displayName } = useGamePlayers();

    const submit = (value: string | number = selected) => {
        if (!canAnswer || value === "" || value === locked) return;
        setLocked(value);
        play("submit");
        vibrate(25);
        onSubmit(value);
    };

    const choose = (key: string | number, index: number) => {
        if (!canAnswer) return;
        setSelected(key);
        onSelect?.(key);
        team.send(key);
        play("select", { pitch: 1 + index * 0.06 });
        vibrate(8);
    };

    const onTileClick = (key: string | number, index: number) => {
        const now = Date.now();
        const prev = lastTap.current;
        lastTap.current = { key, at: now };
        if (prev && prev.key === key && now - prev.at < 350) {
            submit(key);
            return;
        }
        choose(key, index);
    };

    const keys = !freeText ? [...DIGITS.slice(0, list.length), ...(list.length <= 4 ? LETTERS.slice(0, list.length) : [])] : [];
    useHotkey(
        keys,
        (e) => {
            const k = e.key.toLowerCase();
            const index = DIGITS.includes(k) ? DIGITS.indexOf(k) : LETTERS.indexOf(k);
            const opt = list[index];
            if (!opt) return;
            e.preventDefault();
            choose(opt.key, index);
        },
        { enabled: canAnswer && !freeText && list.length > 0 }
    );
    useHotkey("Enter", (e) => {
        e.preventDefault();
        submit();
    }, { enabled: canAnswer && !freeText });

    const isLocked = locked !== null && locked === selected;

    return (
        <div className="answerQcmContainer">
            <div className="intitulé">{title}</div>
            <div className="answerArea">
                {freeText ? (
                    <div className={isLocked ? "freeAnswerInputArea fxLocked" : "freeAnswerInputArea"}>
                        <input
                            className="freeAnswerInput"
                            value={selected as string}
                            autoFocus={canAnswer}
                            readOnly={!canAnswer}
                            placeholder={canAnswer ? "Votre réponse…" : ""}
                            onChange={(e) => {
                                setSelected(e.target.value);
                                onSelect?.(e.target.value);
                                team.send(e.target.value);
                                if (locked !== null) setLocked(null);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && canAnswer && selected !== "") {
                                    submit();
                                }
                            }}
                        />
                        {team.drafts.filter((d) => d.value !== "").map((d) => (
                            <div key={d.from} className="gaMateDraft">
                                <PlayerAvatar name={d.from} size={22} />
                                <span><strong>{displayName(d.from)}</strong> : {String(d.value)}</span>
                            </div>
                        ))}
                    </div>
                ) : (
                    list.map((opt, i) => {
                        const isSelected = selected === opt.key;
                        const classes = ["gameAnswerQcm"];
                        if (isSelected) classes.push("gaSelected");
                        if (isSelected && isLocked) classes.push("gaLocked");
                        if (!canAnswer) classes.push("gaReadonly");
                        return (
                            <div
                                key={opt.key}
                                className={classes.join(" ")}
                                style={{ "--i": i } as CSSProperties}
                                role="button"
                                tabIndex={canAnswer ? 0 : -1}
                                aria-pressed={isSelected}
                                onClick={() => onTileClick(opt.key, i)}
                                onKeyDown={(e) => {
                                    if (e.key === " ") {
                                        e.preventDefault();
                                        choose(opt.key, i);
                                    }
                                }}
                            >
                                {canAnswer && i < 9 && <span className="gaKey" aria-hidden>{i + 1}</span>}
                                <span className="gaLabel">{opt.label}</span>
                                {team.drafts.some((d) => d.value === opt.key) && (
                                    <span className="gaMates" aria-label="Choisi par ton équipe">
                                        {team.drafts.filter((d) => d.value === opt.key).map((d) => (
                                            <PlayerAvatar key={d.from} name={d.from} size={22} />
                                        ))}
                                    </span>
                                )}
                                {isSelected && isLocked && (
                                    <span className="gaLockBadge" aria-label="Réponse envoyée">
                                        <LockRounded fontSize="inherit" />
                                    </span>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
            {canAnswer && (
                <Button
                    className={`buttonSendAnswer${selected !== "" && !isLocked ? " fxPulse" : ""}${isLocked ? " sent" : ""}`}
                    disabled={selected === ""}
                    onClick={() => submit()}
                    data-sfx="off"
                >
                    {isLocked ? "Réponse envoyée !" : "Valider votre réponse"}
                    {!isLocked && (
                        <span className="fxKbdHint" aria-hidden>
                            <kbd className="fxKbd"><KeyboardReturnRounded sx={{ fontSize: "0.9rem" }} /></kbd>
                        </span>
                    )}
                </Button>
            )}
        </div>
    );
}
