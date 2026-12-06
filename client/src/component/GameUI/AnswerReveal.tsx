import type { CSSProperties, ReactNode } from "react";
import type { Question } from "shared-types";
import CheckRounded from "@mui/icons-material/CheckRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import { PlayerAvatar, useGamePlayers } from "./gamePlayers";
import "../GameQuestionAnswer/GameQuestionAnswer.css";
import "./GameUI.css";

/** Réponse brute d'un joueur, telle que l'envoie le serveur dans `<mode>:result`. */
export interface RevealAnswer {
    player: string;
    given: unknown;
    correct: boolean;
}

interface RevealTile {
    key: string | number;
    label: string;
    correct: boolean;
    voters: string[];
}

type Layout =
    | { kind: "choices"; tiles: RevealTile[] }
    | { kind: "free"; correctText: string }
    | null;

// Au-delà, « +N » : la case reste lisible même à 20 joueurs.
const MAX_VOTERS = 4;

const answered = (given: unknown) => given !== null && given !== undefined && given !== "";
const sameIndex = (given: unknown, key: number) => answered(given) && Number(given) === key;

function dccPick(given: unknown): { mode?: string; value?: unknown } {
    return given && typeof given === "object" ? (given as { mode?: string; value?: unknown }) : {};
}

/**
 * Cases à remontrer, dans l'ordre où les joueurs les ont vues (`choiceOrder`,
 * `entryOrder`, `duoChoices`, ajoutés par le serveur à la question révélée),
 * avec la bonne et les joueurs qui ont choisi chacune.
 */
function buildLayout(question: Question, answers: RevealAnswer[], username: string): Layout {
    const q = question as Question & Record<string, unknown>;
    const votersOf = (match: (given: unknown) => boolean) => answers.filter((a) => match(a.given)).map((a) => a.player);

    switch (question.mode) {
        case "QCM": {
            const order = question.choiceOrder ?? [1, 2, 3, 4];
            const good = Number(question.answer);
            return {
                kind: "choices",
                tiles: order.map((idx) => ({
                    key: idx,
                    label: question.choices[`ans${idx}` as keyof typeof question.choices],
                    correct: idx === good,
                    voters: votersOf((g) => sameIndex(g, idx)),
                })),
            };
        }
        case "VF": {
            const good = question.truth ? "vrai" : "faux";
            return {
                kind: "choices",
                tiles: (["vrai", "faux"] as const).map((key) => ({
                    key,
                    label: key === "vrai" ? "Vrai" : "Faux",
                    correct: key === good,
                    voters: votersOf((g) => g === key),
                })),
            };
        }
        case "INTRUS": {
            const order = question.entryOrder ?? question.entries.map((_, i) => i);
            return {
                kind: "choices",
                tiles: order.map((idx) => ({
                    key: idx,
                    label: question.entries[idx],
                    correct: idx === question.intrusIndex,
                    voters: votersOf((g) => sameIndex(g, idx)),
                })),
            };
        }
        case "DCC": {
            // Sous-mode montré : celui imposé, sinon celui du joueur, sinon le plus joué.
            const modes = answers.map((a) => dccPick(a.given).mode).filter(Boolean) as string[];
            const mostPlayed = modes.sort((a, b) => modes.filter((m) => m === b).length - modes.filter((m) => m === a).length)[0];
            const mine = dccPick(answers.find((a) => a.player === username)?.given).mode;
            const sub = question.forcedDccMode ?? mine ?? mostPlayed;
            const good = Number(question.answer);
            const voters = (mode: string, idx: number) =>
                votersOf((g) => dccPick(g).mode === mode && sameIndex(dccPick(g).value, idx));
            if (sub === "CARRE") {
                const order = question.choiceOrder ?? [1, 2, 3, 4];
                return {
                    kind: "choices",
                    tiles: order.map((idx) => ({
                        key: idx,
                        label: question.carre[`ans${idx}` as keyof typeof question.carre],
                        correct: idx === good,
                        voters: voters("CARRE", idx),
                    })),
                };
            }
            if (sub === "DUO") {
                const pair = question.duoChoices ?? [good, question.duo].map((id) => ({ id, value: question.carre[`ans${id}` as keyof typeof question.carre] }));
                return {
                    kind: "choices",
                    tiles: pair.map((c) => ({ key: c.id, label: c.value, correct: c.id === good, voters: voters("DUO", c.id) })),
                };
            }
            return { kind: "free", correctText: Array.isArray(q.cash) ? String(q.cash[0] ?? "") : "" };
        }
        case "FREE":
        case "FACE_A_FACE":
            return { kind: "free", correctText: Array.isArray(q.answers) ? String(q.answers[0] ?? "") : "" };
        default:
            return null;
    }
}

/** Vrai si la question peut être remontrée case par case (sinon : bloc de révélation classique seul). */
export function hasAnswerReveal(question: Question | null | undefined): boolean {
    return Boolean(question && buildLayout(question, [], ""));
}

function Voters({ names, username }: { names: string[]; username: string }) {
    const { displayName } = useGamePlayers();
    if (names.length === 0) return null;
    // Le joueur courant d'abord : il se retrouve tout de suite.
    const sorted = [...names].sort((a, b) => Number(b === username) - Number(a === username));
    const shown = sorted.slice(0, MAX_VOTERS);
    return (
        <span className="gaVoters" title={sorted.map(displayName).join(", ")}>
            {shown.map((name, i) => (
                <span key={name} className="gaVoter" style={{ "--i": i } as CSSProperties}>
                    <PlayerAvatar name={name} size={26} ring={name === username ? "#5850e0" : undefined} />
                </span>
            ))}
            {sorted.length > MAX_VOTERS && <span className="gaVotersMore">+{sorted.length - MAX_VOTERS}</span>}
        </span>
    );
}

/**
 * Révélation d'une question dans la carte où on l'a jouée : mêmes cases, même
 * ordre. La bonne réponse passe au vert, celle du joueur au rouge s'il s'est
 * trompé, et chaque case montre dans son angle les joueurs qui l'ont choisie.
 * Une question à réponse libre montre la réponse du joueur et la bonne.
 * `next` : l'attente de la suite, en pied de carte (même rendu que ResultReveal).
 */
export function AnswerReveal({
    question,
    answers,
    username,
    next,
}: {
    question: Question;
    answers: RevealAnswer[];
    username: string;
    next?: ReactNode;
}) {
    const layout = buildLayout(question, answers, username);
    if (!layout) return null;
    const mine = answers.find((a) => a.player === username);

    let tiles: RevealTile[];
    if (layout.kind === "choices") {
        tiles = layout.tiles;
    } else {
        const winners = answers.filter((a) => a.correct).map((a) => a.player);
        const myText = mine && answered(mine.given) ? String(dccPick(mine.given).value ?? mine.given) : "";
        tiles = mine?.correct
            ? [{ key: "mine", label: myText, correct: true, voters: winners }]
            : [
                ...(myText ? [{ key: "mine", label: myText, correct: false, voters: [username] }] : []),
                { key: "good", label: layout.correctText, correct: true, voters: winners },
            ];
    }

    return (
        <div className="answerQcmContainer answerReveal">
            <div className="intitulé">{question.title}</div>
            <div className="answerArea">
                {tiles.map((tile, i) => {
                    const wrongPick = !tile.correct && (tile.key === "mine" || (mine && !mine.correct && tile.voters.includes(username)));
                    const classes = ["gameAnswerQcm", "gaReadonly", "gaReveal", tile.correct ? "gaCorrect" : wrongPick ? "gaWrong" : "gaOther"];
                    return (
                        <div key={tile.key} className={classes.join(" ")} style={{ "--i": i } as CSSProperties}>
                            {(tile.correct || wrongPick) && (
                                <span className="gaVerdict" aria-label={tile.correct ? "Bonne réponse" : "Ta réponse, fausse"}>
                                    {tile.correct ? <CheckRounded fontSize="inherit" /> : <CloseRounded fontSize="inherit" />}
                                </span>
                            )}
                            {layout.kind === "free" && (
                                <span className="gaRevealKicker">{tile.key === "mine" ? "Ta réponse" : "La bonne réponse"}</span>
                            )}
                            <span className="gaLabel">{tile.label}</span>
                            <Voters names={tile.voters} username={username} />
                        </div>
                    );
                })}
            </div>
            {next && (
                <footer className="gRevealNext" role="status">
                    <span className="gRevealNextBar" aria-hidden />
                    <span>
                        {next}
                        <span className="gDots" aria-hidden><i /><i /><i /></span>
                    </span>
                </footer>
            )}
        </div>
    );
}
