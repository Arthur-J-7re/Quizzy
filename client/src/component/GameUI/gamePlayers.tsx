import { createContext, useContext } from "react";
import type { AvatarConfig } from "shared-types";
import { Avatar } from "../Avatar/Avatar";
import "./GameUI.css";

/**
 * Avatars et noms affichés des joueurs du salon, fournis par Room à tous les
 * plateaux : les événements de jeu ne transportent que des pseudos (ou des
 * ids d'équipe), c'est ici qu'on retrouve de quoi les dessiner.
 */
export interface GamePlayersValue {
    avatars: Record<string, AvatarConfig | null | undefined>;
    /** Nom lisible (ex : « Duo 1 » pour l'id d'équipe « team-1 »). */
    displayName: (name: string) => string;
    /** Équipes (mode duo) : un id d'équipe s'affiche avec les avatars de ses membres. */
    teams?: { id: string; members: string[]; color?: string }[];
}

const GamePlayersContext = createContext<GamePlayersValue>({
    avatars: {},
    displayName: (name) => name,
    teams: [],
});

export const GamePlayersProvider = GamePlayersContext.Provider;

export function useGamePlayers() {
    return useContext(GamePlayersContext);
}

/**
 * Avatar d'un joueur, ou d'une équipe (avatars des deux membres empilés) :
 * à utiliser partout où un nom venu du serveur peut être un id d'équipe
 * (classements Timer / Pick & Ban en duo, récap d'étape, classement final).
 */
export function PlayerAvatar({
    name,
    size = 32,
    ring,
    bounce,
}: {
    name: string;
    size?: number;
    ring?: string;
    bounce?: boolean;
}) {
    const { avatars, displayName, teams } = useGamePlayers();
    const team = teams?.find((t) => t.id === name);
    if (team && team.members.length > 0) {
        const sub = Math.round(size * 0.7);
        return (
            <span
                className="gTeamAvatar"
                style={{ width: size, height: size, boxShadow: (ring ?? team.color) ? `0 0 0 3px ${ring ?? team.color}` : undefined }}
                title={displayName(name)}
            >
                {team.members.slice(0, 2).map((m, i) => (
                    <span key={m} className={`gTeamAvatarMember m${i}`}>
                        <Avatar config={avatars[m]} name={m} size={sub} bounce={bounce} />
                    </span>
                ))}
            </span>
        );
    }
    return <Avatar config={avatars[name]} name={displayName(name)} size={size} ring={ring} bounce={bounce} />;
}

/** Avatar + nom d'un joueur (ou d'une équipe), avec la pastille « Toi ». */
export function PlayerTag({
    name,
    size = 32,
    you = false,
    ring,
    className,
}: {
    name: string;
    size?: number;
    you?: boolean;
    /** Contour de couleur (couleur de joueur en Grid…). */
    ring?: string;
    className?: string;
}) {
    const { displayName } = useGamePlayers();
    const label = displayName(name);
    return (
        <span className={`gPlayer${className ? " " + className : ""}`}>
            <PlayerAvatar name={name} size={size} ring={ring} />
            <span className="gPlayerName" title={label}>{label}</span>
            {you && <span className="gYou">Toi</span>}
        </span>
    );
}

/** « N joueurs ont répondu », ou « N équipes » quand les réponses viennent d'équipes (salon en équipes). */
export function AnsweredCount({ names }: { names: string[] }) {
    const { teams } = useGamePlayers();
    const n = names.length;
    const ofTeams = n > 0 && names.every((name) => teams?.some((t) => t.id === name));
    return <>{n} {ofTeams ? "équipe" : "joueur"}{n > 1 ? "s ont" : " a"} répondu</>;
}
