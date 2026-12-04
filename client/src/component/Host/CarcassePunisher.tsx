import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Socket } from "socket.io-client";
import { RULES_EVENTS, sanitizeHost, type HostId } from "shared-types";
import { onOutcomes } from "../../fx/outcomes";
import { play, preloadSound } from "../../fx/sound";
import { shake, vibrate } from "../../fx/celebrate";
import { BodyPortal } from "../../fx/BodyPortal";
import { HOSTS } from "./hosts";
import "./CarcassePunisher.css";

/**
 * Kid Carcasse punit le joueur qui accumule les mauvaises réponses, sur son
 * écran à lui seulement, et seulement si c'est lui l'animateur de la partie :
 * 1 erreur : sa tête dépasse du bas de l'écran, puis repart lentement ;
 * 2 : aura sombre, et sa tête à nouveau ;
 * 3 : trois impacts de balle, vitre brisée autour de chacun ;
 * 4 et plus : autant d'impacts que d'erreurs, aura sombre, et il s'installe
 *    dans un coin jusqu'à la prochaine bonne réponse.
 * Purement décoratif, comme GameFx : rien ne bloque les clics.
 */
const ME = "carcasse" satisfies HostId;
// Au-delà, l'écran n'est plus qu'une vitre en miettes : on plafonne.
const MAX_IMPACTS = 20;
// Laisse passer le retour normal de GameFx (son « raté », toast) avant la punition.
const DELAY_MS = 650;
const PEEK_MS = 3400;
const AURA_MS = 3800;
const IMPACTS_MS = 4800;
// Vitre brisée (client/public), avec une ombre sombre intégrée : visible sur fond clair.
const GLASS_SRC = "/vitre-brisee.webp";

interface Impact {
    id: number;
    x: number;
    y: number;
    size: number;
    rotate: number;
    delay: number;
}

let nextId = 0;

// Écart minimal entre deux tirs : plus serrés, les détonations se mêlaient
// et on ne comptait plus les impacts. Un peu de jeu pour ne pas sonner mécanique.
const SHOT_GAP_MS = 300;
const SHOT_JITTER_MS = 60;

function makeImpacts(count: number): Impact[] {
    const n = Math.min(count, MAX_IMPACTS);
    let delay = 0;
    return Array.from({ length: n }, (_, i) => {
        if (i > 0) delay += SHOT_GAP_MS + Math.random() * SHOT_JITTER_MS;
        return {
            id: ++nextId,
            x: 8 + Math.random() * 84,
            y: 12 + Math.random() * 72,
            size: 170 + Math.random() * 90,
            rotate: Math.random() * 360,
            delay: Math.round(delay),
        };
    });
}

export function CarcassePunisher({
    socket,
    aliases,
    active,
}: {
    socket: Socket | null;
    /** Noms sous lesquels le serveur peut désigner ce joueur (pseudo, id d'équipe). */
    aliases: (string | null | undefined)[];
    /** En partie : hors partie (retour au salon), tout est remis à zéro. */
    active: boolean;
}) {
    const [peek, setPeek] = useState<number | null>(null);
    const [aura, setAura] = useState<{ id: number; ms: number } | null>(null);
    const [impacts, setImpacts] = useState<Impact[]>([]);
    const [lurking, setLurking] = useState(false);

    const host = useRef<HostId | null>(null);
    const wrongs = useRef(0);
    const timers = useRef<number[]>([]);
    const me = useRef(new Set<string>());
    me.current = new Set(aliases.filter((a): a is string => Boolean(a)));

    const later = (fn: () => void, ms: number) => {
        timers.current.push(window.setTimeout(fn, ms));
    };
    const reset = () => {
        timers.current.forEach(clearTimeout);
        timers.current = [];
        wrongs.current = 0;
        setPeek(null);
        setAura(null);
        setImpacts([]);
        setLurking(false);
    };

    useEffect(() => {
        if (!active) reset();
    }, [active]);

    useEffect(() => {
        if (!socket) return;
        // L'animateur de la partie est annoncé par l'écran des règles ;
        // une nouvelle annonce = une nouvelle partie, les erreurs repartent de zéro.
        const onShow = (payload?: { host?: unknown }) => {
            reset();
            host.current = sanitizeHost(payload?.host);
            // Préchargée : le premier tir ne doit pas attendre l'image.
            if (host.current === ME) {
                new Image().src = GLASS_SRC;
                preloadSound("gunshot");
            }
        };

        const showPeek = () => {
            const id = ++nextId;
            setPeek(id);
            later(() => setPeek((cur) => (cur === id ? null : cur)), PEEK_MS);
        };
        const showAura = (ms: number) => {
            const id = ++nextId;
            setAura({ id, ms });
            later(() => setAura((cur) => (cur?.id === id ? null : cur)), ms);
        };
        /** Lance la rafale ; renvoie sa durée totale, fondu de sortie compris. */
        const shoot = (count: number) => {
            const list = makeImpacts(count);
            setImpacts(list);
            list.forEach((impact, i) =>
                later(() => {
                    play("gunshot", { volume: i === 0 ? 1 : 0.8 });
                    if (i === 0) {
                        shake();
                        vibrate([60, 40, 60]);
                    }
                    if (i < 3) later(() => play("glass", { volume: 0.7 }), 60);
                }, impact.delay),
            );
            const ids = new Set(list.map((l) => l.id));
            const total = IMPACTS_MS + list[list.length - 1].delay;
            later(() => setImpacts((cur) => (cur.some((l) => ids.has(l.id)) ? [] : cur)), total);
            return total;
        };

        const punish = (level: number) => {
            if (level === 1) showPeek();
            else if (level === 2) {
                showAura(AURA_MS);
                showPeek();
            } else if (level === 3) shoot(3);
            else {
                // L'aura couvre toute la rafale, si longue soit-elle.
                showAura(shoot(level));
                setLurking(true);
            }
        };

        const off = onOutcomes(socket, (outcomes) => {
            if (host.current !== ME) return;
            const mine = outcomes.find((o) => me.current.has(o.player));
            if (!mine) return;
            if (mine.verdict === "correct" || mine.verdict === "survived") {
                // Une bonne réponse le chasse de son coin (les erreurs restent comptées).
                setLurking(false);
                return;
            }
            // Seule une vraie mauvaise réponse compte : pas l'absence de réponse.
            if (mine.verdict !== "wrong") return;
            const level = ++wrongs.current;
            later(() => punish(level), DELAY_MS);
        });

        socket.on(RULES_EVENTS.show, onShow);
        return () => {
            off();
            socket.off(RULES_EVENTS.show, onShow);
            timers.current.forEach(clearTimeout);
            timers.current = [];
        };
    }, [socket]);

    if (peek === null && aura === null && !impacts.length && !lurking) return null;
    const image = HOSTS[ME].image!;

    return (
        <BodyPortal>
            <div className="cpLayer" aria-hidden>
                {aura !== null && <div key={aura.id} className="cpAura" style={{ animationDuration: `${aura.ms}ms` }} />}
                {impacts.map((impact) => (
                    <div
                        key={impact.id}
                        className="cpImpact"
                        style={{
                            left: `${impact.x}%`,
                            top: `${impact.y}%`,
                            width: impact.size,
                            height: impact.size,
                            "--cp-rotate": `${impact.rotate}deg`,
                            animationDelay: `${impact.delay}ms, ${impact.delay + IMPACTS_MS - 700}ms`,
                        } as CSSProperties}
                    >
                        <img className="cpGlass" src={GLASS_SRC} alt="" />
                        <span className="cpHole" />
                    </div>
                ))}
                {peek !== null && (
                    <div key={peek} className="cpPeek">
                        <div className="cpHead" style={{ backgroundImage: `url(${image.src})` }} />
                    </div>
                )}
                {lurking && <img className="cpLurker" src={image.src} alt="" />}
            </div>
        </BodyPortal>
    );
}
