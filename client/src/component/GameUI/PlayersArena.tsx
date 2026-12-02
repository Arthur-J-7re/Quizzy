import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Socket } from "socket.io-client";
import { TAUNT_ACTIONS, TAUNT_COOLDOWN_MS, TAUNTS } from "shared-types";
import CampaignRounded from "@mui/icons-material/CampaignRounded";
import { Avatar } from "../Avatar/Avatar";
import { useGamePlayers } from "./gamePlayers";
import { isGood, onOutcomes, type Outcome, type Verdict } from "../../fx/outcomes";
import { play, TAUNT_SOUNDS, type SoundName } from "../../fx/sound";
import { useHotkey } from "../../fx/hooks";
import { BodyPortal } from "../../fx/BodyPortal";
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

interface Taunt {
    id: number;
    name: string;
    kind: number;
}

/** Durée de la bulle de taunt au-dessus de l'arène. */
const TAUNT_MS = 3200;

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
 * Bouton « Chambrer » (ou `T`) : envoie un taunt de la liste fixe TAUNTS,
 * relayé par le serveur à tout le salon. Tous les avatars sautillent, celui
 * du taunteur fait une pirouette, la phrase s'affiche au-dessus de l'arène et
 * un bruitage propre à la phrase (TAUNT_SOUNDS : kazoo, canard, klaxon…)
 * joue chez chacun.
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
    const [taunt, setTaunt] = useState<Taunt | null>(null);
    /** Position de la bulle de taunt (px dans l'arène) et décalage de sa pointe vers le taunteur. */
    const [tauntPos, setTauntPos] = useState<{ left: number; tail: number } | null>(null);
    const arenaRef = useRef<HTMLDivElement>(null);
    const bubbleRef = useRef<HTMLDivElement>(null);
    const chipRefs = useRef<Record<string, HTMLLIElement | null>>({});
    const [cooldown, setCooldown] = useState(false);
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

        const onTaunt = ({ name, kind }: { name: string; kind: number }) => {
            if (!TAUNTS[kind]) return;
            const id = ++seq.current;
            setTaunt({ id, name, kind });
            const fromMe = ctx.current.aliases.includes(name);
            play(TAUNT_SOUNDS[kind % TAUNT_SOUNDS.length], { volume: fromMe ? 0.7 : 0.45 });
            // Les autres avatars sautillent en cascade : deux petits « pop » suffisent.
            later(260, () => play("pop", { volume: 0.25, pitch: 1.2 }));
            later(420, () => play("pop", { volume: 0.2, pitch: 1.4 }));
            later(TAUNT_MS, () => setTaunt((cur) => (cur?.id === id ? null : cur)));
        };
        socket.on(TAUNT_ACTIONS.received, onTaunt);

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
            socket.off(TAUNT_ACTIONS.received, onTaunt);
            timers.current.forEach((t) => window.clearTimeout(t));
            timers.current = [];
        };
    }, [socket]);

    const canTaunt = Boolean(socket && players.includes(me)) && !hidden;
    const sendTaunt = () => {
        if (!socket || cooldown) return;
        // Le serveur limite aussi la cadence (TAUNT_COOLDOWN_MS) : ceci n'est que l'affichage.
        socket.emit(TAUNT_ACTIONS.send, { kind: Math.floor(Math.random() * TAUNTS.length) });
        setCooldown(true);
        timers.current.push(window.setTimeout(() => setCooldown(false), TAUNT_COOLDOWN_MS));
    };
    useHotkey("t", sendTaunt, { enabled: canTaunt && !cooldown });

    // La bulle se place au-dessus du taunteur (et non au centre de l'arène),
    // en restant dans l'écran ; sa pointe vise toujours l'avatar.
    useLayoutEffect(() => {
        if (!taunt) return setTauntPos(null);
        const arena = arenaRef.current;
        const chip = chipRefs.current[taunt.name];
        const bubble = bubbleRef.current;
        if (!arena || !chip || !bubble) return setTauntPos(null);
        const a = arena.getBoundingClientRect();
        const c = chip.getBoundingClientRect();
        const half = bubble.offsetWidth / 2;
        const x = c.left + c.width / 2 - a.left;
        const min = half + 8 - a.left;
        const max = window.innerWidth - 8 - half - a.left;
        const left = Math.min(Math.max(x, min), Math.max(min, max));
        const tail = Math.max(-(half - 18), Math.min(half - 18, x - left));
        setTauntPos({ left, tail });
    }, [taunt]);

    if (hidden || players.length === 0) return null;
    const size = players.length > 10 ? 36 : players.length > 6 ? 42 : 48;

    return (
        <BodyPortal>
        <div className="gArena" aria-label="Joueurs de la partie" ref={arenaRef}>
            {taunt && (
                <div
                    key={taunt.id}
                    ref={bubbleRef}
                    className="gArenaTaunt"
                    role="status"
                    style={tauntPos ? ({ left: tauntPos.left, "--tail": `${tauntPos.tail}px` } as CSSProperties) : { visibility: "hidden" }}
                >
                    <Avatar config={avatars[taunt.name]} name={taunt.name} size={26} />
                    <span><strong>{taunt.name === me ? "Toi" : taunt.name}</strong> {TAUNTS[taunt.kind]}</span>
                </div>
            )}
            <ul className={`gArenaList${taunt ? " taunting" : ""}`}>
                {players.map((name, i) => {
                    const st = status[name];
                    const isYou = name === me;
                    const isOut = out.has(name);
                    const tone = st ? (isGood(st.verdict) ? "good" : st.verdict === "late" ? "late" : "bad") : "";
                    return (
                        <li
                            key={name}
                            ref={(el) => { chipRefs.current[name] = el; }}
                            className={`gArenaPlayer${isYou ? " you" : ""}${isOut ? " out" : ""}${tone ? ` ${tone}` : ""}`}
                            style={{ "--i": i } as CSSProperties}
                            title={name}
                        >
                            {/* Les clés relancent les animations à chaque taunt et à chaque nouveau résultat. */}
                            <span key={taunt ? `t${taunt.id}` : "calm"} className={`gArenaHop${taunt?.name === name ? " taunter" : ""}`}>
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
                            </span>
                            <span className="gArenaName">{isYou ? "Toi" : name}</span>
                        </li>
                    );
                })}
            </ul>
            {canTaunt && (
                <button
                    type="button"
                    className={`gArenaTauntButton${cooldown ? " cooling" : ""}`}
                    onClick={sendTaunt}
                    disabled={cooldown}
                    title="Chambrer les autres (T)"
                    aria-label="Chambrer les autres"
                    data-sfx="off"
                    style={{ "--cooldown": `${TAUNT_COOLDOWN_MS}ms` } as CSSProperties}
                >
                    <CampaignRounded fontSize="small" />
                    <kbd className="fxKbd">T</kbd>
                </button>
            )}
        </div>
        </BodyPortal>
    );
}
