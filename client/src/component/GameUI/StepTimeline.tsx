import { useLayoutEffect, useRef } from "react";
import { MODE_ART, stepArtKey } from "./ModeArt";
import { MODE_LABEL } from "../Host/hostLines";
import { PlayerAvatar, useGamePlayers } from "./gamePlayers";
import { play } from "../../fx/sound";
import { reducedMotion } from "../../fx/celebrate";
import "./StepTimeline.css";

export type StepTimelineProps = {
    steps: { name: string; mode: string; outputCount?: number; ninePointsStep?: boolean }[];
    /** Étape qui vient de finir (= nextStepIndex - 1). */
    finishedIndex: number;
    ranking: { name: string; score: number }[];
    eliminated: string[];
    /** Acteur du joueur (pseudo ou id d'équipe) ; null pour le présentateur, qui n'a pas de pion. */
    me: string | null;
    /** Joueurs (ou équipes, cf. countsTeams) encore en lice. */
    playerCount: number;
    /** Étape en équipes : la coupe se fait sur les équipes. */
    countsTeams?: boolean;
    /** Joueur éliminé (à cette étape ou avant) : son pion reste grisé sur l'étape finie. Fourni par Room,
     *  car `eliminated` peut contenir des ids d'équipe (duos) que le client ne sait plus relier au joueur. */
    knockedOut: boolean;
    /** Frise sans animation (page rechargée entre deux étapes). */
    still?: boolean;
};

const DURATION = 8000;
const BIG = 1.55;
const EASE = "ease-in-out";
const PODIUM = ["#facc15", "#d4d4d8", "#fdba74"];

/**
 * Frise des étapes d'une émission, montrée entre deux étapes : la carte de
 * l'étape finie rétrécit, le pion avance, la frise glisse, puis la nouvelle
 * carte grossit. Web Animations plutôt que framer-motion : la séquence est une
 * suite de keyframes à offsets fixes, avec un easing par segment.
 */
export default function StepTimeline({ steps, finishedIndex, ranking, eliminated, me, playerCount, countsTeams = false, knockedOut, still = false }: StepTimelineProps) {
    const { displayName, teams } = useGamePlayers();
    const viewport = useRef<HTMLDivElement>(null);
    const track = useRef<HTMLDivElement>(null);
    const pawn = useRef<HTMLDivElement>(null);
    const cards = useRef<(HTMLDivElement | null)[]>([]);
    const next = finishedIndex + 1;

    useLayoutEffect(() => {
        const vp = viewport.current, tr = track.current;
        const done = cards.current[finishedIndex], upcoming = cards.current[next];
        if (!vp || !tr || !done || !upcoming) return;
        const center = (el: HTMLElement) => (el.parentElement as HTMLElement).offsetLeft + (el.parentElement as HTMLElement).offsetWidth / 2;
        const shift = (el: HTMLElement) => `translateX(${vp.clientWidth / 2 - center(el)}px)`;
        const small = { transform: "scale(1)" }, big = { transform: `scale(${BIG})` };
        // Pion posé sur le bord haut de la carte, qui monte avec elle quand elle grossit.
        const pawnSize = pawn.current?.offsetWidth ?? 0;
        const edge = (scale: number) => `${tr.offsetHeight / 2 - (done.offsetHeight * scale) / 2 - pawnSize / 2}px`;
        const at = (el: HTMLElement) => `${center(el) - pawnSize / 2}px`;
        const target = knockedOut ? done : upcoming;
        const final = () => {
            tr.style.transform = shift(upcoming);
            upcoming.style.transform = big.transform;
            if (pawn.current) Object.assign(pawn.current.style, { left: at(target), top: edge(knockedOut ? 1 : BIG) });
        };
        // Une fois l'animation finie, la frise suit les changements de taille (rotation d'un téléphone,
        // passage sous 600 px) : les positions figées en px ne centraient plus la carte.
        let settled = false;
        const settle = () => { settled = true; final(); };
        const resize = new ResizeObserver(() => { if (settled) final(); });
        resize.observe(vp);
        if (still || reducedMotion()) {
            settle();
            return () => resize.disconnect();
        }

        const opts: KeyframeAnimationOptions = { duration: DURATION, fill: "forwards" };
        const kf = (frames: Keyframe[]) => frames.map((f) => ({ easing: EASE, ...f }));
        const anims = [
            tr.animate(kf([{ transform: shift(done), offset: 0 }, { transform: shift(done), offset: 0.6 }, { transform: shift(upcoming), offset: 0.76 }, { transform: shift(upcoming), offset: 1 }]), opts),
            done.animate(kf([{ ...big, offset: 0 }, { ...big, offset: 0.18 }, { ...small, offset: 0.32 }, { ...small, offset: 1 }]), opts),
            upcoming.animate(kf([{ ...small, offset: 0 }, { ...small, offset: 0.78 }, { ...big, offset: 0.94 }, { ...big, offset: 1 }]), opts),
        ];
        if (pawn.current) {
            const from = at(done), to = at(target);
            const endTop = edge(knockedOut ? 1 : BIG);
            anims.push(pawn.current.animate(kf([
                { left: from, top: edge(BIG), offset: 0 },
                { left: from, top: edge(BIG), offset: 0.18 },
                { left: from, top: edge(1), offset: 0.32 },
                { left: from, top: edge(1), offset: 0.34 },
                { left: to, top: edge(1), offset: 0.58 },
                { left: to, top: edge(1), offset: 0.78 },
                { left: to, top: endTop, offset: 0.94 },
                { left: to, top: endTop, offset: 1 },
            ]), opts));
        }
        const timers = [
            window.setTimeout(() => play("whoosh"), DURATION * 0.6),
            window.setTimeout(() => play("pop"), DURATION * 0.78),
        ];
        // Fin : l'état final passe en style inline et les animations sont libérées.
        anims[0].onfinish = () => { settle(); anims.forEach((a) => a.cancel()); };
        return () => {
            timers.forEach(clearTimeout);
            anims.forEach((a) => a.cancel());
            resize.disconnect();
        };
        // Joué une fois par fin d'étape : Room remonte le composant (clé) à chaque nouvelle étape.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const podium = [...ranking].sort((a, b) => b.score - a.score).slice(0, 3);
    const out = eliminated.map(displayName);
    const outTeams = eliminated.length > 0 && eliminated.every((n) => teams?.some((t) => t.id === n));
    const qualified = steps[next]?.outputCount ?? 0;

    return (
        <div className="stViewport" ref={viewport} aria-label={`Étape ${next + 1} sur ${steps.length}`}>
            <div className="stTrack" ref={track}>
                {steps.map((step, i) => {
                    const state = i <= finishedIndex ? "done" : i === next ? "next" : "todo";
                    const key = stepArtKey(step);
                    const Art = key ? MODE_ART[key] : undefined;
                    return (
                        <div key={i} className={`stStep ${state}`}>
                            {i < steps.length - 1 && <div className={`stRoad${i < next ? " on" : ""}`} />}
                            <div className="stCard" ref={(el) => { cards.current[i] = el; }}>
                                <span className="stNum">{i === steps.length - 1 && steps.length > 2 ? "Finale" : `Étape ${i + 1}`}</span>
                                {Art && <span className="stArt"><Art /></span>}
                                <strong className="stName">{step.name || MODE_LABEL[step.mode] || step.mode}</strong>
                                <span className="stMode">{MODE_LABEL[step.mode] ?? step.mode}</span>
                                {i === finishedIndex && out.length > 0 && (
                                    <span className="stOut">✗ {out.slice(0, 3).join(", ")}{out.length > 3 ? ` +${out.length - 3}` : ""} {`éliminé${outTeams ? "e" : ""}${out.length > 1 ? "s" : ""}`}</span>
                                )}
                                {i === finishedIndex && podium.length > 0 && (
                                    <span className="stPodium" aria-hidden>
                                        {[1, 0, 2].filter((r) => podium[r]).map((r) => (
                                            <span key={r} className={`stStand r${r}`}>
                                                <PlayerAvatar name={podium[r].name} size={20} />
                                                <i style={{ background: PODIUM[r] }} />
                                            </span>
                                        ))}
                                    </span>
                                )}
                                {state === "next" && (
                                    <span className="stInfo">
                                        {playerCount} {countsTeams ? "équipe" : "joueur"}{playerCount > 1 ? "s" : ""}
                                        {qualified > 0 && qualified < playerCount ? ` · ${qualified} qualifié${countsTeams ? "e" : ""}${qualified > 1 ? "s" : ""}` : ""}
                                    </span>
                                )}
                            </div>
                        </div>
                    );
                })}
                {me !== null && (
                    <div className={`stPawn${knockedOut ? " out" : ""}`} ref={pawn}>
                        <PlayerAvatar name={me} size={36} />
                    </div>
                )}
            </div>
        </div>
    );
}
