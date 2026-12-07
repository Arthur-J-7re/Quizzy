import type { CSSProperties } from "react";
import type { Socket } from "socket.io-client";
import { motion } from "framer-motion";
import ShuffleRounded from "@mui/icons-material/ShuffleRounded";
import { TEAM_ACTIONS, TEAM_COUNT_BOUNDS, teamColorOf, teamNameOf, type LobbyTeams as LobbyTeamsState } from "shared-types";
import { Avatar } from "../Avatar/Avatar";
import type { AvatarConfig } from "shared-types";
import { useHotkey } from "../../fx/hooks";
import { teamInk, teamSwatch } from "./teamStyle";
import "./Teams.css";

interface LobbyPlayer {
    avatar?: AvatarConfig | null;
    connected?: boolean;
}

/** Réglages du chef : nombre d'équipes (ou sans équipes) et répartition au hasard. */
export function TeamSetupBar({ lobby, socket, locked }: { lobby: LobbyTeamsState; socket: Socket; locked: boolean }) {
    const counts = [0, ...Array.from({ length: TEAM_COUNT_BOUNDS.max - TEAM_COUNT_BOUNDS.min + 1 }, (_, i) => TEAM_COUNT_BOUNDS.min + i)];
    useHotkey(["r", "R"], () => socket.emit(TEAM_ACTIONS.shuffle), { enabled: !locked && lobby.count > 0 });
    if (locked) return null;
    return (
        <div className="tmSetup">
            <span className="tmSetupLabel">Équipes</span>
            <div className="tmSegmented" role="radiogroup" aria-label="Nombre d'équipes">
                {counts.map((n) => (
                    <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={lobby.count === n}
                        className={lobby.count === n ? "active" : ""}
                        onClick={() => socket.emit(TEAM_ACTIONS.setup, { count: n })}
                    >
                        {n === 0 ? "Sans" : n}
                    </button>
                ))}
            </div>
            {lobby.count > 0 && (
                <button type="button" className="tmShuffle" onClick={() => socket.emit(TEAM_ACTIONS.shuffle)}>
                    <ShuffleRounded fontSize="small" /> Répartir au hasard
                    <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">R</kbd></span>
                </button>
            )}
        </div>
    );
}

/** Une colonne par équipe : ses joueurs, et « Rejoindre » pour changer d'équipe. */
export function LobbyTeams({ lobby, players, me, canJoin, socket, locked }: {
    lobby: LobbyTeamsState;
    players: Record<string, LobbyPlayer>;
    me: string;
    /** Faux pour le présentateur, qui ne joue pas. */
    canJoin: boolean;
    socket: Socket;
    locked: boolean;
}) {
    const join = (index: number) => {
        if (index < lobby.count && lobby.assignments[me] !== index) socket.emit(TEAM_ACTIONS.join, { index });
    };
    useHotkey(["1", "2", "3", "4"], (e) => join(Number(e.key) - 1), { enabled: canJoin && !locked });

    return (
        <div className={`tmColumns${lobby.count > 2 ? " many" : ""}`} style={{ "--tm-cols": lobby.count } as CSSProperties}>
            {Array.from({ length: lobby.count }, (_, index) => {
                const color = teamColorOf(index);
                const members = Object.keys(lobby.assignments).filter((name) => lobby.assignments[name] === index && players[name]);
                const mine = lobby.assignments[me] === index;
                return (
                    <section key={index} className={`tmColumn${mine ? " mine" : ""}`} style={{ "--tm-color": color, "--tm-ink": teamInk(color) } as CSSProperties}>
                        <header className="tmColumnHead">
                            <span className="tmSwatch" style={teamSwatch(color)} aria-hidden />
                            <h3>{teamNameOf(index)}</h3>
                            <span className="tmCount">{members.length}</span>
                        </header>
                        <ul className="tmMembers">
                            {members.map((name) => (
                                <motion.li layout key={name} className={`tmMember${name === me ? " me" : ""}${players[name]?.connected === false ? " off" : ""}`}>
                                    <Avatar config={players[name]?.avatar ?? undefined} name={name} size={44} ring={name === me ? color : undefined} />
                                    <span className="tmMemberName" title={name}>{name}</span>
                                    {name === me && <span className="roomTag me">Toi</span>}
                                </motion.li>
                            ))}
                            {members.length === 0 && <li className="tmEmpty">Personne pour l'instant</li>}
                        </ul>
                        {canJoin && !locked && !mine && (
                            <button type="button" className="tmJoin" onClick={() => join(index)}>
                                Rejoindre
                                <span className="fxKbdHint" aria-hidden><kbd className="fxKbd">{index + 1}</kbd></span>
                            </button>
                        )}
                    </section>
                );
            })}
        </div>
    );
}
