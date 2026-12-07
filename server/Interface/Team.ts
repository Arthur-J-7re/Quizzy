/**
 * Équipe de session (étape TEAM_FORMATION ou équipes du lobby), jamais
 * persistée dans le document Emission — au même titre que les thèmes par
 * joueur (Room.playerThemes).
 */
export default interface Team {
    id: string;
    name: string;
    members: string[];
    color: string;
    score: number;
}
