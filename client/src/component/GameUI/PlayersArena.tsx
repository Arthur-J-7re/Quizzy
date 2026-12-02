import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Socket } from "socket.io-client";
import { Avatar } from "../Avatar/Avatar";
import { useGamePlayers } from "./gamePlayers";
import { isGood, onOutcomes, type Outcome, type Verdict } from "../../fx/outcomes";
import { play, type SoundName } from "../../fx/sound";
import "./GameUI.css";

interface Status {
    id: number;
    verdict: Verdict;
    points?: number;
}

/** Durée d'affichage de l'aura après un résultat. */
const STATUS_MS = 2400;
/** Les sons des autres partent après le nôtre (GameFx), pour ne pas le couvrir. */
const OTHERS_SOUND_DELAY = 380;
const OTHERS_VOLUME = 0.32;
const COMIC: SoundName[] = ["boing", "honk", "boing"];

const BUBBLE: Partial<Record<Verdict, string>> = {
    wrong: "✗",
    late: "zzz",
    eliminated: "KO",
};

/**
 * Arène des joueurs, montée une fois par Room pendant la partie : tous les
 * avatars (le sien compris) restent visibles en bas d'écran, quel que soit le
 * mode. Chaque résultat les fait réagir — aura verte et saut pour une bonne
 * réponse, aura rouge et secousse pour un raté, « KO » pour un éliminé — et
 * les ratés des AUTRES font un petit bruit comique, plus discret que le son
 * du joueur lui-même (celui-là reste à GameFx).
 *
 * Purement décoratif, comme GameFx : alimenté par `onOutcomes`.
 */
export function PlayersArena({
    socket,
    players,
    aliases,
    teams = [],
}: {
    socket: Socket | null;
    /** Joueurs qui jouent (sans présentateur/arbitre ni éliminés de l'émission). */
    players: string[];
    /** Noms sous lesquels le joueur courant peut apparaître (pseudo, id d'équipe). */
    aliases: (string | null | undefined)[];
    teams?: { id: string; members: string[] }[];
}) {
    const { avatars } = useGamePlayers();
    const [status, setStatus] = useState<Record<string, Status>>({});
    const [out, setOut] = useState<Set<string>>(new Set());
    const [hidden, setHidden] = useState(false);
    const seq = useRef(0);
    const timers = useRef<number[]>([]);

    // Lus depuis les écouteurs socket sans s'y réabonner à chaque rendu.
    const ctx = useRef({ aliases, teams });
    ctx.current = { aliases, teams };
    const me = aliases.find((a): a is string => Boolean(a)) ?? "";

    useEffect(() => {
        if (!socket) return;
        const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));

        const offOutcomes = onOutcomes(socket, (outcomes: Outcome[]) => {
            const { aliases: mine, teams: tms } = ctx.current;
            const isMe = (n: string) => mine.includes(n);
            // En duo, le serveur désigne l'équipe : on fait réagir ses membres.
            const expanded = outcomes.flatMap((o) => {
                const team = tms.find((t) => t.id === o.player);
                const mineToo = isMe(o.player);
                return (team ? team.members.map((m) => ({ ...o, player: m })) : [o]).map((x) => ({ ...x, mineToo: mineToo || isMe(x.player) }));
            });

            const next: Record<string, Status> = {};
            const eliminated: string[] = [];
            for (const o of expanded) {
                next[o.player] = { id: ++seq.current, verdict: o.verdict, points: o.points };
                if (o.verdict === "eliminated") eliminated.push(o.player);
            }
            setStatus((cur) => ({ ...cur, ...next }));
            if (eliminated.length) setOut((cur) => new Set([...cur, ...eliminated]));
            later(STATUS_MS, () =>
                setStatus((cur) => {
                    const copy = { ...cur };
                    for (const [name, st] of Object.entries(next)) if (copy[name]?.id === st.id) delete copy[name];
                    return copy;
                })
            );

            // Sons des autres : au plus deux ratés comiques (au-delà, c'est la
            // cacophonie en mode List à 10 joueurs), un « pop » discret pour
            // leurs bonnes réponses.
            // (Un coéquipier de duo partage notre résultat : GameFx l'a déjà joué.)
            const others = expanded.filter((o) => !o.mineToo);
            const othersBad = others.filter((o) => !isGood(o.verdict));
            const othersGood = others.filter((o) => isGood(o.verdict));
            othersBad.slice(0, 2).forEach((o, i) => {
                const sound: SoundName = o.verdict === "eliminated" ? "wahwah" : COMIC[(seq.current + i) % COMIC.length];
                later(OTHERS_SOUND_DELAY + i * 220, () =>
                    play(sound, { volume: OTHERS_VOLUME, pitch: 0.9 + Math.random() * 0.3, duration: 1.4 })
                );
            });
            if (othersGood.length && !othersBad.length) {
                later(OTHERS_SOUND_DELAY, () => play("pop", { volume: 0.25 }));
            }
        });

        // Masquée pendant le classement final (qui a sa propre mise en scène),
        // réinitialisée à chaque lancement d'étape.
        const onAny = (event: string) => {
            if (event === "Starting game") {
                setHidden(false);
                setOut(new Set());
                setStatus({});
            } else if (/:finished$/.test(event) || event === "emission:stepFinished") {
                setHidden(true);
            }
        };
        socket.onAny(onAny);

        return () => {
            offOutcomes();
            socket.offAny(onAny);
            timers.current.forEach((t) => window.clearTimeout(t));
            timers.current = [];
        };
    }, [socket]);

    if (hidden || players.length === 0) return null;
    const size = players.length > 10 ? 36 : players.length > 6 ? 42 : 48;

    return (
        <div className="gArena" aria-label="Joueurs de la partie">
            <ul className="gArenaList">
                {players.map((name, i) => {
                    const st = status[name];
                    const isYou = name === me;
                    const isOut = out.has(name);
                    const tone = st ? (isGood(st.verdict) ? "good" : st.verdict === "late" ? "late" : "bad") : "";
                    return (
                        <li
                            key={name}
                            className={`gArenaPlayer${isYou ? " you" : ""}${isOut ? " out" : ""}${tone ? ` ${tone}` : ""}`}
                            style={{ "--i": i } as CSSProperties}
                            title={name}
                        >
                            {/* La clé relance les animations à chaque nouveau résultat. */}
                            <span key={st?.id ?? "idle"} className="gArenaAura">
                                <Avatar config={avatars[name]} name={name} size={size} ring={isYou ? "var(--primary)" : undefined} />
                                {st && (
                                    <span className="gArenaBubble">
                                        {isGood(st.verdict)
                                            ? typeof st.points === "number" && st.points !== 0 ? `${st.points > 0 ? "+" : ""}${st.points}` : "✓"
                                            : BUBBLE[st.verdict]}
                                    </span>
                                )}
                            </span>
                            <span className="gArenaName">{isYou ? "Toi" : name}</span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
