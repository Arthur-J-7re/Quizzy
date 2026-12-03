import type { AvatarConfig } from "../../shared-types/avatar";

export default interface User {
    name:string,
    role : string,
    socketId:string,
    /** Compte (JWT) du joueur, absent pour un invité. */
    userId?:number,
    /** Secret remis au joueur à son arrivée, exigé pour reprendre sa place. Jamais diffusé. */
    resumeToken?:string,
    hasAnswered:boolean,
    answer:any,
    score:number,
    life : number,
    connected: boolean,
    /** Avatar choisi par le joueur (validé par sanitizeAvatar), diffusé au salon. */
    avatar?: AvatarConfig
}
