# Équipes de salon — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Former des équipes (2 à 4, toute taille) dans le lobby d'un salon et faire jouer en équipe Quizz, Points, Grid, Pick & Ban, Timer, Joker et Cinq Étages.

**Architecture:** « L'équipe est un joueur » : le Thread traduit chaque action d'un membre en action de son équipe (`actorOf`) et démarre les moteurs avec des acteurs (`playingActors`). Les envois ciblés des moteurs atteignent tous les membres (résolveur qui renvoie plusieurs sockets). Côté client, `Room` passe aux plateaux concernés l'id d'équipe (`myActor`) à la place du pseudo ; un relais `team:draft` montre la sélection des coéquipiers dans `AnswerCard`. Timer garde ses manches par membre ; Pick & Ban sa config `teams`.

**Tech Stack:** Express + Socket.io + Vitest (serveur), React 18 + MUI 6 (client), `shared-types/`.

**Spec:** `docs/superpowers/specs/2026-12-07-equipes-salon-design.md`

## Global Constraints

- Code, commentaires, UI et commits en français ; commits `type(portée): message`.
- Le serveur est la seule source de vérité ; l'identité vient de `socket.data`, jamais du payload.
- Nombre d'équipes en salon : **2 à 4**. Couleurs, dans l'ordre : rouge `#ef4444`, bleu `#3b82f6`, vert `#16a34a`, jaune `#eab308` ; au-delà (duos de TEAM_FORMATION) : violet `#a855f7`, orange `#f97316`, puis on reboucle. Un motif par couleur (plein, rayures, pois, damier, vagues, croisillons). Nom par défaut : « Équipe rouge », etc.
- Modes **refusés** dans un salon en équipes : BR, PHAREOUEST, DUEL, FACE_A_FACE (étapes `faceAFaceStep`), NINE_POINTS (étapes `ninePointsStep`), MASQUEMOT, TEAM_FORMATION, et toute étape `dynamicThemeStep`.
- Timer : manches et thème **par joueur** même en équipe ; l'équipe additionne.
- Un salon sans équipes doit se comporter exactement comme aujourd'hui.
- Tests serveur : `cd server && PORT=3999 npx vitest run <fichier>` ; client : `npx tsc -b`, `npm run build`, lint sans nouveau problème.

## Review Focus

- Un membre déconnecté au milieu de la partie : son équipe joue encore tant qu'un membre est connecté ; elle est sautée (tour par tour) quand aucun ne l'est. → test Task 4.
- Deux membres valident en même temps : une seule réponse comptée, celle arrivée en premier. → test Task 4.
- Un joueur rejoint ou quitte le lobby après la répartition : placé dans l'équipe la moins nombreuse ; retiré de son équipe en partant ; une équipe vidée reste affichée vide. → tests Task 1.
- Le chef baisse le nombre d'équipes de 4 à 2 : les membres des équipes supprimées sont replacés dans les équipes restantes, sans perte. → test Task 1.
- Relancer l'émission terminée (`restart`) dans un salon en équipes : les équipes du lobby sont reformées, scores remis à zéro. → test Task 3.

---

### Task 1: Contrat commun et répartition du lobby (logique pure)

**Files:**
- Create: `shared-types/teams.ts` (exporté depuis `shared-types/index.ts`)
- Create: `server/function/lobbyTeams.ts`, `server/function/lobbyTeams.test.ts`

**Interfaces:**
- Produces (`shared-types/teams.ts`):
  - `TEAM_COLORS: { key: string; label: string; color: string; pattern: "solid"|"stripes"|"dots"|"checks"|"waves"|"cross" }[]` (6 entrées, ordre ci-dessus ; `label` : « rouge », « bleu »…).
  - `TEAM_COUNT_BOUNDS = { min: 2, max: 4 }`.
  - `teamIdOf(index: number): string` → `` `team-${TEAM_COLORS[index % 6].key}` `` (si index ≥ 6, suffixe `-${Math.floor(index / 6) + 1}`) ; `teamColorOf(index)` ; `teamNameOf(index)` → `` `Équipe ${label}` ``.
  - `LobbyTeams { count: number; assignments: Record<string, number> }` (pseudo → index d'équipe) ; `count === 0` = salon sans équipes.
  - `TEAM_ACTIONS = { setup: "team:setup", join: "team:join", shuffle: "team:shuffle", draft: "team:draft" }`, `TEAM_EVENTS = { draft: "team:draft" }`.
  - `TeamDraft { title: string; value: string | number }` (envoyé) et `TeamDraftRelay extends TeamDraft { from: string }` (reçu).
  - `TEAM_BLOCKED_STEP_MODES = ["BR","PHAREOUEST","DUEL","MASQUEMOT","TEAM_FORMATION"]` et `teamStepError(step: { mode: string; faceAFaceStep?: boolean; ninePointsStep?: boolean; dynamicThemeStep?: boolean }): string | null` → « Ce mode ne se joue pas en équipes. » ou null.
- Produces (`server/function/lobbyTeams.ts`, fonctions pures, renvoient un nouvel objet) :
  - `setTeamCount(lobby: LobbyTeams, count: number, players: string[]): LobbyTeams` — borne à 0 ou [2,4] ; les membres d'équipes supprimées sont replacés un par un dans la moins nombreuse ; passer de 0 à n place tout le monde.
  - `joinTeam(lobby, player, index): LobbyTeams` — ignore un index hors [0, count).
  - `addPlayer(lobby, player): LobbyTeams` — dans la moins nombreuse (plus petit index à égalité) ; no-op si count = 0 ou déjà placé.
  - `removePlayer(lobby, player): LobbyTeams`.
  - `shuffleTeams(lobby, players: string[], random = Math.random): LobbyTeams` — équilibré à ±1.
  - `teamsFromLobby(lobby, players: string[]): { id: string; name: string; color: string; members: string[] }[]` — équipes non vides seulement, ordre des index, ids `teamIdOf(index)`.

- [ ] **Step 1: Write the failing tests** (`lobbyTeams.test.ts`)
  - `setTeamCount` de 0 à 2 avec `["a","b","c"]` → répartition 2/1 ; de 4 à 2 avec une personne par équipe → 4 joueurs répartis 2/2, aucun perdu ; count 7 → borné à 4 ; count 1 → borné à 2 ; count 0 → assignments vide.
  - `addPlayer` va dans la moins nombreuse ; `removePlayer` retire ; `joinTeam(…, 9)` ignoré.
  - `shuffleTeams` avec 5 joueurs et 2 équipes → tailles {2,3}, tous placés.
  - `teamsFromLobby` omet une équipe vide et garde `team-rouge`/`team-vert` si bleu est vide.
  - `teamStepError({ mode: "BR" })` non nul ; `({ mode: "LIST", dynamicThemeStep: true })` non nul ; `({ mode: "GRID", ninePointsStep: true })` non nul ; `({ mode: "POINTS" })` null.
- [ ] **Step 2:** `cd server && PORT=3999 npx vitest run function/lobbyTeams.test.ts` → FAIL (module introuvable).
- [ ] **Step 3:** Implémenter `shared-types/teams.ts` et `lobbyTeams.ts`.
- [ ] **Step 4:** Relancer → PASS.
- [ ] **Step 5:** Commit `feat(équipes): contrat commun et répartition du lobby`.

### Task 2: Équipes de toute taille (Team, Pick & Ban, Timer)

**Files:**
- Modify: `server/Interface/Team.ts` (`members: string[]`, `color: string`), `server/Class/Room.ts` (`formTeams`), `server/Class/Thread/EmissionStepRunner.ts` (duos de TEAM_FORMATION : couleur et nom via `teamColorOf`/`teamNameOf` de leur index ; le nom reste « A & B »), `server/Class/PickBan/PickBanGame.ts` (`PickBanTeamInput.members: string[]`), `server/Class/Timer/TimerGame.ts`
- Test: `server/Class/Timer/TimerGame.test.ts` (ajouts), `server/Class/Room.test.ts` ou `GameFunction/room.test.ts` selon l'existant

**Interfaces:**
- Produces: `Room.formTeams(teams: { id?: string; name?: string; color?: string; members: string[] }[]): void` (id/nom/couleur par défaut depuis l'index si absents). `TimerTeamInput.members: string[]`.

- [ ] **Step 1: Write the failing tests**
  - Timer, équipes `[A1,A2,A3]` et `[B1]` : `turnOrder` contient 4 créneaux, A1 et B1 en manche 1 (ordre des équipes mélangé), puis A2, puis A3 ; le score des 4 tours va aux équipes.
  - Timer, `claimTurn` en manche 1 par A3 (équipe de 3) : A3 prend le créneau courant, le membre prévu prend celui de A3 ; un adversaire ne peut pas réclamer.
  - Les tests duo existants de Timer passent inchangés.
  - `formTeams([{ members: ["x","y","z"] }])` → une équipe de 3, couleur rouge.
- [ ] **Step 2:** Lancer → FAIL.
- [ ] **Step 3:** `buildTeamTurnOrder` : manche k = membres d'indice k des équipes qui en ont un, ordre des équipes mélangé une fois ; `isUnresolvedTeamStart` reste limité aux `teams.length` premiers créneaux ; `claimTurn` échange le créneau courant avec le créneau ultérieur du réclamant dans la même équipe.
- [ ] **Step 4:** `PORT=3999 npx vitest run Class/Timer Class/PickBan` puis suite complète → PASS ; `npm run typecheck` → 0.
- [ ] **Step 5:** Commit `feat(équipes): équipes de toute taille (Pick & Ban, Timer)`.

### Task 3: Équipes dans le salon (serveur)

**Files:**
- Modify: `server/Class/Room.ts` (champ `lobbyTeams: LobbyTeams`, méthodes ci-dessous, `getInfo()` expose `lobbyTeams` et `teams` avec `color`), `server/GameFunction/room.ts` (création : `data.teamCount` → `setTeamCount` ; ajout/retrait de joueur → `addPlayer`/`removePlayer` ; fonctions `teamSetup`, `teamJoin`, `teamShuffle` exportées), `server/GameFunction/ThreadFunction.ts` ou `RoomFunction.ts` (sockets `team:setup|join|shuffle`, identité depuis `socket.data`), `server/Class/Thread/_Thread.ts` (`start`, `preflightError`), `server/Class/Thread/EmissionStepRunner.ts` (`restart` reforme les équipes)
- Test: `server/GameFunction/room.test.ts`, `server/Class/Thread/_Thread.test.ts`

**Interfaces:**
- Consumes: Task 1 (`setTeamCount`, `joinTeam`, `addPlayer`, `removePlayer`, `shuffleTeams`, `teamsFromLobby`, `teamStepError`), Task 2 (`formTeams`).
- Produces: `Room.setTeamCount(by: string, count: number)`, `Room.joinTeam(player: string, index: number)`, `Room.shuffleTeams(by: string)` — refusés si `by` n'est pas le créateur (sauf `joinTeam`) ou si la partie a commencé ; chacun diffuse `infoRoom`. `Room.isTeamRoom(): boolean` (= `lobbyTeams.count > 0`).

- [ ] **Step 1: Write the failing tests**
  - Un non-créateur qui envoie `team:setup` ou `team:shuffle` ne change rien ; après `start`, `joinTeam` est ignoré.
  - `preflightError` d'un salon en équipes : une seule équipe non vide → « Il faut au moins 2 équipes avec des joueurs. » ; étape BR → message de `teamStepError`.
  - `Thread.start` d'un salon en équipes appelle `formTeams(teamsFromLobby(...))` ; `getTeams()` renvoie les équipes non vides avec leurs couleurs.
  - `restart` d'une émission terminée reforme les équipes du lobby (scores à 0).
  - Un salon sans équipes : `getInfo().lobbyTeams.count === 0`, `getTeams()` vide après `start`.
- [ ] **Step 2:** Lancer → FAIL.
- [ ] **Step 3:** Implémenter. La vérification des 2 équipes et de `teamStepError` (sur chaque étape de l'émission) va dans `preflightError`, avant les autres contrôles.
- [ ] **Step 4:** Tests ciblés puis suite complète → PASS ; typecheck → 0.
- [ ] **Step 5:** Commit `feat(équipes): formation des équipes dans le salon (serveur)`.

### Task 4: L'équipe joue comme un joueur (serveur)

**Files:**
- Modify: `server/Class/PhaseTimerEngine.ts` (résolveur `(name) => string | string[] | undefined` ; `emitTo` ne fait rien sur tableau vide), `server/Class/Thread/_Thread.ts`, `server/GameFunction/ThreadFunction.ts` (relais `team:draft`)
- Test: `server/Class/Thread/_Thread.test.ts`, `server/Class/PhaseTimerEngine.test.ts` (créer si absent)

**Interfaces:**
- Produces (Thread): `actorOf(username: string): string` (id d'équipe ou pseudo) ; `playingActors(): string[]` (ids des équipes ayant au moins un membre dans `playingPlayerNames()`, sinon `playingPlayerNames()`) ; `socketsOf(actor: string): string[]` ; `isActorConnected(actor: string): boolean` (un membre connecté).
- Les moteurs LIST, POINTS, GRID (non dynamique), PICKANDBAN (inchangé : déjà `teams`), JOKER, CINQETAGES démarrent avec `playingActors()` ; tous les `setSocketIdResolver` utilisent `socketsOf`. Timer, Duel, BR, Phare Ouest, Masque-mot, 9 points gardent `playingPlayerNames()`.
- Routage : `pick`, `answer` (sauf `this.timer`, qui garde le pseudo), `jokerUse` (la cible est déjà un acteur), `jokerBuzz` → `actorOf(username)`. `sendStateTo(username)` envoie l'état de l'acteur (sauf Timer).
- Relais : `team:draft { title, value }` d'un joueur en équipe → `team:draft { from: username, title, value }` aux **autres** membres de son équipe seulement ; ignoré hors partie ou hors équipe ; `title` ≤ 300 caractères, `value` chaîne ≤ 200 ou nombre entier.

- [ ] **Step 1: Write the failing tests**
  - `emitTo` avec un résolveur qui renvoie `["s1","s2"]` → `io.to(["s1","s2"])`.
  - Salon en équipes rouge {a,b} / bleu {c} en Points : la réponse de `b` arrive au moteur comme `team-rouge` ; une seconde réponse de `a` sur la même question est ignorée (une seule réponse comptée).
  - Cinq Étages : `isConnected("team-rouge")` vrai si seul `b` est connecté, faux si aucun.
  - Le classement final porte `team-rouge`/`team-bleu` et `finalizeStep` crédite les équipes.
  - Timer en équipes : la réponse de `a` arrive au moteur Timer comme `a`.
  - Relais : `team:draft` de `a` est reçu par `b` seulement (ni `a`, ni `c`) ; une valeur objet est rejetée.
  - Salon sans équipes : `actorOf("a") === "a"` et `playingActors()` égale `playingPlayerNames()`.
- [ ] **Step 2:** Lancer → FAIL.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** Suite complète → PASS ; typecheck et build → 0.
- [ ] **Step 5:** Commit `feat(équipes): l'équipe joue comme un joueur (serveur)`.

### Task 5: Lobby en équipes (client)

**Files:**
- Modify: `client/src/component/CreateRoom/CreateRoom.tsx` (étape « Options du salon » : interrupteur « Jouer en équipes » + `Stepper` 2–4 ; masqué pour BR et Phare Ouest et pour les cartes Duel ; envoie `teamCount` à la création), `client/src/pages/Game/RoomPage/Room.tsx` (lobby), `client/src/pages/CommonCss.css` et `client/src/theme.ts` (jetons `--team-rouge`…), `client/src/fx/GlobalShortcuts.tsx` (aide)
- Create: `client/src/component/Teams/LobbyTeams.tsx`, `client/src/component/Teams/Teams.css` (préfixe `tm`), `client/src/component/Teams/teamStyle.ts` (`teamSwatch(color, pattern): CSSProperties` : fond + motif en `repeating-linear-gradient`/`radial-gradient`)

**Interfaces:**
- Consumes: `infoRoom.lobbyTeams`, `infoRoom.teams` (Task 3), `TEAM_COLORS`, `TEAM_ACTIONS`.
- Produces: `<LobbyTeams lobby players me isCreator socket />` : une colonne par équipe (pastille couleur + motif, nom, cartes joueurs avec avatar), bouton « Rejoindre » sur les autres colonnes ; pour le chef : `Stepper` du nombre d'équipes (avec « Sans équipes ») et « Répartir au hasard ». Touches : `1`–`4` rejoindre l'équipe n (hors champ de saisie), `R` répartir (chef). Ajoutées à l'aide `?`.

- [ ] **Step 1:** Implémenter ; le lobby sans équipes reste la scène actuelle.
- [ ] **Step 2:** `npx tsc -b` → 0 ; lint sans nouveau problème ; `npm run build` → OK.
- [ ] **Step 3:** Vérifier en navigateur (bot socket) : création avec 2 équipes, le bot est placé dans l'équipe la moins nombreuse, « Rejoindre », « Répartir au hasard », passage à 3 équipes puis « Sans équipes », largeur 390 px.
- [ ] **Step 4:** Commit `feat(équipes): formation des équipes dans le lobby`.

### Task 6: Jouer en équipe (client)

**Files:**
- Modify: `client/src/pages/Game/RoomPage/Room.tsx` (`myActor` = `room.teams.find(membre)?.id ?? username` ; passé comme `username` à `ListBoard`, `PointsBoard`, `GridBoard`, `JokerBoard`, `CinqEtagesBoard` et à `FinalRanking` ; Timer et Pick & Ban inchangés), `client/src/component/GameUI/gamePlayers.tsx` (équipes avec `name`/`color` ; `displayName(teamId)` = nom d'équipe), `client/src/component/GameUI/LiveScoreboard.tsx` (anneau à la couleur d'équipe), `client/src/component/GameQuestionAnswer/AnswerCard.tsx`
- Create: `client/src/component/Teams/teamDraft.tsx` (`TeamDraftProvider` monté par `Room` en jeu, `useTeamDraft(title)` → `{ drafts: { from: string; value: string | number }[]; send(value) }`, brouillons vidés à chaque nouvel intitulé)

**Interfaces:**
- Consumes: Task 4 (`team:draft` relayé), `PlayerAvatar`.
- `AnswerCard` : à chaque sélection, `send(value)` (si en équipe) ; sur une tuile choisie par un coéquipier, son petit avatar dans l'angle ; en réponse libre, la ligne « Pseudo : texte » sous le champ. Le verrouillage vient du plateau (`canAnswer` faux dès que l'état compte l'équipe comme ayant répondu).

- [ ] **Step 1:** Implémenter.
- [ ] **Step 2:** `npx tsc -b` → 0 ; lint ; build.
- [ ] **Step 3:** Commit `feat(équipes): plateaux, scores et réponse commune en équipe`.

### Task 7: Parties réelles et documentation

**Files:**
- Modify: `CLAUDE.md` (section « Équipes de salon »), `README.md`
- Script de test (hors dépôt, scratchpad) : deux bots socket (`Bot1` dans l'équipe du joueur, `Bot2` adverse) ; Bot1 sélectionne une option puis laisse valider le joueur, Bot2 répond faux.

- [ ] **Step 1:** Partie réelle par mode (Points, Quizz via émission, Grid, Pick & Ban, Timer, Joker, Cinq Étages) en salon de 2 équipes : sélection du coéquipier visible, validation par un membre qui verrouille l'équipe, score et podium par équipe, couleurs. Puis un salon sans équipes en Points (régression). Puis 390 px.
- [ ] **Step 2:** Corriger ce qui casse (test d'abord côté serveur).
- [ ] **Step 3:** Documentation ; vérifications complètes (serveur typecheck/build/tests, client tsc/build/lint).
- [ ] **Step 4:** Commit `docs(équipes): équipes de salon`.
