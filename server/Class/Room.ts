import User from '../Interface/User';
import { Theme } from '../Interface/Theme';
import { teamColorOf, type LobbyTeams } from "../../shared-types/teams";
import * as lobby from "../function/lobbyTeams";
import Team from '../Interface/Team';
import RoomInterface from "../Interface/Room";
import Thread from './Thread/_Thread';
import { io } from '../index';
import { ROOM_IDLE, ROOM_IDLE_EVENTS } from "../../shared-types/roomIdle";
import type { DuelLobby } from '../GameFunction/duelLobby';

export default class Room implements RoomInterface {
    id: string;
    name: string;
    creator: number | string;
    /** Compte (JWT) qui a créé le salon ; absent pour un invité. Seule identité fiable côté serveur. */
    creatorUserId?: number;
    /** Socket qui a créé le salon : identifie un créateur invité lors de son premier join. */
    creatorSocketId?: string;
    isPrivate: boolean;
    password: string;
    emission: any; //type Emission à rajouter une fois créés
    withRef: boolean;
    withPresentator: boolean;
    numberOfParticipantMax: number;
    players: { [name: string]: User };
    /**
     * Comptes invités par le chef depuis la bulle d'amis : ils entrent dans le
     * salon privé sans mot de passe (l'invitation leur sert de laissez-passer).
     */
    invitedUserIds = new Set<number>();

    thread : Thread;
    /** Duel issu de la file d'attente : lobby « Prêt » sans chef, sièges réservés (cf. duelRoom.ts). */
    duel?: DuelLobby;
    /** Duel entre amis (salon ordinaire à 2 places) : rien n'y compte pour les succès. */
    friendDuel = false;
    onClose : (id : string) => void;
    private inactivityTimer?: NodeJS.Timeout;
    private idleWarned = false;

    /**
     * Thème associé à chaque joueur, par étape "dynamique" (Grid/Timer avec
     * `step.dynamicThemeStep`) : une même émission peut enchaîner 2 étapes à
     * thème avec des thèmes différents par joueur, donc keyed par index
     * d'étape plutôt qu'un thème unique pour toute la durée du salon. Alimenté
     * dans le lobby, avant que l'étape correspondante ne soit lancée ; lu par
     * EmissionGridGame/EmissionTimerGame pour savoir quel thème revient à quel
     * joueur encore en lice.
     */
    private playerThemes: Record<number, Record<string, Theme>> = {};

    /**
     * Joueurs éliminés au fil des épreuves (outputCount d'une étape, ou
     * présentateur) → index de l'étape qui les a éliminés, pour le
     * classement final. Ordre d'insertion = ordre d'élimination.
     */
    private eliminatedPlayers = new Map<string, number>();

    /**
     * Équipes formées dynamiquement en cours d'émission (étape
     * TEAM_FORMATION). Comme playerThemes/eliminatedPlayers : un état de
     * session, jamais persisté dans le document Emission. Vide tant qu'aucune
     * étape TEAM_FORMATION n'a tourné.
     */
    private teams: Team[] = [];
    private nextTeamId = 1;
    /** Équipes réglées dans le lobby (count 0 : salon sans équipes), formées au lancement. */
    public lobbyTeams: LobbyTeams = { count: 0, assignments: {} };

    constructor(id: string, name: string, creator: number | string, 
        isPrivate: boolean, password: string, emission: any, withRef: boolean, 
        withPresentator: boolean, numberOfParticipantMax: number, players: { [name: string]: User,},onClose: (id : string) => void) {
        this.id = id;
        this.name = name;
        this.creator = creator;
        this.isPrivate = isPrivate;
        this.password = password;
        this.emission = emission;
        this.withRef = withRef;
        this.withPresentator = withPresentator;
        this.numberOfParticipantMax = numberOfParticipantMax;
        this.players = players;
        this.thread = new Thread(this);
        this.resetInactivityTimer();
        this.onClose = onClose;
    }

    public getId(): number | string {
        return this.id;
    }
    
    public getThread(): Thread {
        return this.thread;
    }

    public getPlayers(): { [name: string]: User } {
        return this.players;
    }

    public getCreator(): number | string {
        return this.creator;
    }

    public touch() {
        // Un joueur a réagi à l'avertissement : on retire le compte à rebours chez tous.
        if (this.idleWarned) io.to(String(this.id)).emit(ROOM_IDLE_EVENTS.cleared);
        this.resetInactivityTimer();
    }

    /**
     * Sans activité pendant 3 min : avertissement au salon, puis fermeture une
     * minute plus tard si personne ne réagit (avant, le salon disparaissait
     * sans prévenir et les joueurs restaient sur un lobby mort).
     */
    private resetInactivityTimer() {
        clearTimeout(this.inactivityTimer);
        this.idleWarned = false;
        this.inactivityTimer = setTimeout(() => {
            this.idleWarned = true;
            io.to(String(this.id)).emit(ROOM_IDLE_EVENTS.warning, { closesInMs: ROOM_IDLE.closeAfterWarningMs });
            this.inactivityTimer = setTimeout(() => {
                io.to(String(this.id)).emit(ROOM_IDLE_EVENTS.closed);
                this.onClose(this.id);
            }, ROOM_IDLE.closeAfterWarningMs);
        }, ROOM_IDLE.warnAfterMs);
    }

    public dispose() {
        clearTimeout(this.inactivityTimer);
    }

    public addPlayer(user: User): void {
        this.players[user.name] = user;
        if (!this.isTeamCandidate(user.name)) return;
        this.lobbyTeams = lobby.addPlayer(this.lobbyTeams, user.name);
        // Arrivé en cours d'émission : rejoint l'équipe formée la moins nombreuse.
        if (this.isTeamRoom() && this.teams.length > 0 && !this.teamOf(user.name)) {
            const smallest = this.teams.reduce((a, b) => (b.members.length < a.members.length ? b : a));
            smallest.members.push(user.name);
        }
    }

    public isTeamRoom(): boolean {
        return this.lobbyTeams.count > 0;
    }

    /** Le présentateur ne joue pas, donc n'a pas d'équipe. */
    private isTeamCandidate(name: string): boolean {
        const p = this.players[name];
        return Boolean(p) && (p.role === "player" || (p.role === "creator" && !this.withPresentator));
    }

    private teamCandidates(): string[] {
        return Object.keys(this.players).filter((name) => this.isTeamCandidate(name));
    }

    /** Partie lancée ou émission en cours (entre deux étapes) : les équipes sont figées. */
    private teamsLocked(): boolean {
        const total = Array.isArray(this.emission?.steps) ? this.emission.steps.length : 0;
        const step = this.thread.currentStep;
        return this.thread.started || (step > 0 && step < total);
    }

    private isCreatorName(name: string): boolean {
        return this.players[name]?.role === "creator";
    }

    /** Réglage du chef : nombre d'équipes (0 = sans équipes). Renvoie true si quelque chose a changé. */
    public setTeamCount(by: string, count: number): boolean {
        if (!this.isCreatorName(by) || this.teamsLocked()) return false;
        this.lobbyTeams = lobby.setTeamCount(this.lobbyTeams, count, this.teamCandidates());
        return true;
    }

    public joinTeam(player: string, index: number): boolean {
        if (!this.isTeamCandidate(player) || this.teamsLocked()) return false;
        const next = lobby.joinTeam(this.lobbyTeams, player, index);
        if (next === this.lobbyTeams) return false;
        this.lobbyTeams = next;
        return true;
    }

    public shuffleTeams(by: string): boolean {
        if (!this.isCreatorName(by) || this.teamsLocked() || !this.isTeamRoom()) return false;
        this.lobbyTeams = lobby.shuffleTeams(this.lobbyTeams, this.teamCandidates());
        return true;
    }

    /** Équipes du lobby à former pour ces joueurs (non vides). */
    public lobbyTeamsFor(players: string[]) {
        return lobby.teamsFromLobby(this.lobbyTeams, players);
    }

    /** Associe un thème à un joueur pour une étape "dynamique" précise. */
    public assignPlayerTheme(stepIndex: number, username: string, theme: Theme): void {
        if (!this.playerThemes[stepIndex]) this.playerThemes[stepIndex] = {};
        this.playerThemes[stepIndex][username] = theme;
    }

    public getPlayerTheme(stepIndex: number, username: string): Theme | undefined {
        return this.playerThemes[stepIndex]?.[username];
    }

    /** Marque un joueur éliminé : son thème rejoint le pool des cases neutres des futures épreuves Grid. */
    public eliminatePlayer(username: string, stepIndex = -1): void {
        if (!this.eliminatedPlayers.has(username)) this.eliminatedPlayers.set(username, stepIndex);
    }

    /** [joueur, index de l'étape qui l'a éliminé (-1 si inconnue)], dans l'ordre d'élimination. */
    public getEliminations(): [string, number][] {
        return [...this.eliminatedPlayers];
    }

    public isEliminated(username: string): boolean {
        return this.eliminatedPlayers.has(username);
    }

    /** Thèmes des joueurs qui ont un thème assigné pour cette étape et sont encore en lice. */
    public getActivePlayerThemes(stepIndex: number): { username: string; theme: Theme }[] {
        return Object.entries(this.playerThemes[stepIndex] ?? {})
            .filter(([username]) => !this.eliminatedPlayers.has(username))
            .map(([username, theme]) => ({ username, theme }));
    }

    /** Thèmes des joueurs déjà éliminés pour cette étape : source des cases neutres du Grid "émission". */
    public getEliminatedPlayerThemes(stepIndex: number): Theme[] {
        return Object.entries(this.playerThemes[stepIndex] ?? {})
            .filter(([username]) => this.eliminatedPlayers.has(username))
            .map(([, theme]) => theme);
    }

    /**
     * Remplace les équipes courantes par ces paires. Appelé une fois par
     * l'étape TEAM_FORMATION (classement automatique) — n'importe quelle
     * étape ultérieure qui consulte `getTeams()`/`teamOf()` bascule alors en
     * jeu par équipe (Timer, Pick & Ban). Aussi appelé au lancement d'un
     * salon en équipes, avec id, nom et couleur fixés par le lobby.
     */
    public formTeams(teams: { id?: string; name?: string; color?: string; members: string[] }[]): void {
        this.teams = teams.map((team, index) => ({
            // Ids numérotés par défaut, jamais réutilisés d'une formation à l'autre.
            id: team.id ?? `team-${this.nextTeamId++}`,
            name: team.name ?? team.members.join(" & "),
            color: team.color ?? teamColorOf(index),
            members: [...team.members],
            score: 0,
        }));
    }

    public getTeams(): Team[] {
        return this.teams;
    }

    public teamOf(username: string): Team | undefined {
        return this.teams.find((t) => t.members.includes(username));
    }

    public addTeamScore(teamId: string, points: number): void {
        const team = this.teams.find((t) => t.id === teamId);
        if (team) team.score += points;
    }

    public resetTeamScore(teamId: string): void {
        const team = this.teams.find((t) => t.id === teamId);
        if (team) team.score = 0;
    }

    /** Dissout les équipes courantes : les étapes suivantes rejouent en individuel. */
    public clearTeams(): void {
        this.teams = [];
    }

    /**
     * Rejouer l'émission depuis le début : éliminations et équipes formées en
     * cours de route sont un état de session, on les oublie. Les thèmes
     * assignés par le MJ restent valables (même déroulé).
     */
    public resetSession(): void {
        this.eliminatedPlayers.clear();
        this.teams = [];
    }



    /**
     * Vue du salon envoyée au client (écran de salon et reprise de partie).
     * Renvoyait `undefined` : RoomHub plantait sur `data.name`.
     * Le mot de passe n'est évidemment jamais inclus.
     */
    public getInfo() {
        return {
            room_id: this.id,
            name: this.name,
            creator: this.creator,
            isPrivate: this.isPrivate,
            withRef: this.withRef,
            withPresentator: this.withPresentator,
            numberOfParticipantMax: this.numberOfParticipantMax,
            emission: this.emission,
            mode: this.thread.getMode(),
            started: this.thread.started,
            currentStep: this.thread.currentStep,
            totalSteps: Array.isArray(this.emission?.steps) ? this.emission.steps.length : 0,
            teams: this.teams,
            lobbyTeams: this.lobbyTeams,
            duel: this.duel?.toInfo() ?? null,
            player: Object.fromEntries(
                Object.entries(this.players).map(([name, user]) => [
                    name,
                    {
                        name: user.name,
                        role: user.role,
                        connected: user.connected,
                        score: user.score,
                        avatar: user.avatar ?? null,
                        // Thèmes assignés à ce joueur pour chaque étape
                        // "dynamique" (Grid/Timer à thème par joueur), keyed
                        // par index d'étape.
                        themes: Object.fromEntries(
                            Object.entries(this.playerThemes)
                                .filter(([, byUsername]) => byUsername[name])
                                .map(([stepIndex, byUsername]) => [
                                    stepIndex,
                                    { theme_id: byUsername[name].theme_id, title: byUsername[name].title },
                                ])
                        ),
                        eliminated: this.eliminatedPlayers.has(name),
                        // Équipe formée en cours d'émission (TEAM_FORMATION), si applicable.
                        teamId: this.teamOf(name)?.id ?? null,
                    },
                ])
            ),
        };
    }
}