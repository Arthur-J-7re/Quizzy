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
}

const GamePlayersContext = createContext<GamePlayersValue>({
    avatars: {},
    displayName: (name) => name,
});

export const GamePlayersProvider = GamePlayersContext.Provider;

export function useGamePlayers() {
    return useContext(GamePlayersContext);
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
    const { avatars, displayName } = useGamePlayers();
    const label = displayName(name);
    return (
        <span className={`gPlayer${className ? " " + className : ""}`}>
            <Avatar config={avatars[name]} name={label} size={size} ring={ring} />
            <span className="gPlayerName" title={label}>{label}</span>
            {you && <span className="gYou">Toi</span>}
        </span>
    );
}
