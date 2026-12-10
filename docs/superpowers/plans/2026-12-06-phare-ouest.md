# Phare Ouest : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un mode de salon multi « Phare Ouest ». Chaque bonne réponse permet de prendre le point, de tirer sur un adversaire ou de se protéger ; 3 vies, 10 points pour gagner.

**Architecture :**
- Les règles sont dans une fonction pure, `resolvePhareOuestRound`, testée cas par cas.
- Le moteur `PhareOuestGame`, sur `PhaseTimerEngine`, suit le déroulé de `BrGame`.
- L'étape `PHAREOUEST` est réservée à un salon à étape unique, sur le modèle du Masque-mot.
- Le client ajoute une carte de création, un plateau (visée dans un petit cercle, résolution mise en scène) et un écran de fin dédié.

**Tech Stack:** TypeScript, Express + Socket.io (serveur, vitest), React 18 + MUI + framer-motion (client).

**Spec:** `docs/superpowers/specs/2026-12-06-phare-ouest-design.md`

## Global Constraints

- Code, commentaires, UI et commits en français, au format `type(phare-ouest): …`.
- Règles (spec) :
  - 3 vies et 0 point au départ ;
  - les actions sont `point` (par défaut), `shoot` (avec une cible) et `protect`, et ne comptent que si la réponse est bonne ;
  - la résolution est simultanée ; un tireur touché tire quand même ;
  - touché sans protection : −1 vie, et pas de point même s'il l'avait pris ; plusieurs tirs coûtent **une seule** vie ;
  - protégé : rien perdu, pas de point ; tireur : pas de point ;
  - à 0 vie, le joueur est éliminé : il ne répond plus et ne peut plus être visé.
- Ordre des fins de partie :
  1. ≥ `target` points (10 par défaut) : ces joueurs gagnent ensemble ;
  2. 0 survivant : tout le monde perd ;
  3. 1 survivant : il gagne si ses points ≥ `lastStandMin` (5), sinon tout le monde perd.

  À court de questions : personne ne gagne.
- Réglages (défaut, bornes) :
  - `lives` : 3, de 1 à 5 ;
  - `target` : 10, de 5 à 20 ;
  - `lastStandMin` : 5, de 1 à `target` ;
  - `answerMs` : 20 000, de 10 000 à 60 000.
- Une cible invalide (soi, un éliminé, un nom inconnu, une forme invalide) vaut `point`.
- Questions : QCM, FREE, et INTRUS servi en QCM, tirées comme en Battle Royale (tags choisis ou bloqués).
- Pas de présentateur ni d'arbitre ; au moins 2 joueurs ; l'étape est refusée dans un salon à plusieurs étapes et dans `/emission/create|update`.
- Pause de résolution : `PHARE_OUEST_REVEAL_MS = 8000`. La mise en scène client dure environ 3 s, en n'animant que `transform` et `opacity`.
- Tant que `"hank"` est dans `HOST_IDS`, c'est Hank qui explique les règles de ce mode.
- Les tests serveur se lancent avec un port libre : `cd server && PORT=3999 npx vitest run <fichier>`.

## Review Focus

- Payload d'action malformé (`target` non-chaîne, `kind` inconnu, `null`) : il devient `point`, sans exception (tâche 1).
- Réponse envoyée deux fois, après la résolution, ou par un éliminé : ignorée (tâche 2).
- Dernière question qui termine la partie : le résultat (et sa mise en scène) part d'abord, `finished` seulement après `PHARE_OUEST_REVEAL_MS` (tâche 2).
- Aucune question dès la 1ʳᵉ manche : erreur « Aucune question ne correspond aux tags choisis. », comme en BR (tâche 2).
- Émission contenant `PHAREOUEST` avec une autre étape : refusée à la création du salon et par les routes d'émission (tâche 3).

---

### Task 1: Contrat et règles pures

**Files:**
- Create: `shared-types/phareOuest.ts`, `server/function/phareOuestRules.ts`
- Modify: `shared-types/index.ts` (export)
- Test: `server/function/phareOuestRules.test.ts`

**Interfaces — Produces (dans `shared-types/phareOuest.ts`) :**

```ts
export type PhareOuestAction = { kind: "point" } | { kind: "protect" } | { kind: "shoot"; target: string };
export interface PhareOuestSettings { lives: number; target: number; lastStandMin: number; answerMs: number }
export const DEFAULT_PHARE_OUEST_SETTINGS: PhareOuestSettings; // { lives: 3, target: 10, lastStandMin: 5, answerMs: 20000 }
export const PHARE_OUEST_REVEAL_MS = 8000;
export function sanitizePhareOuestSettings(raw: unknown): PhareOuestSettings; // bornes ci-dessus, défaut sur valeur absente ou non numérique
export function sanitizePhareOuestAction(raw: unknown): PhareOuestAction;    // forme invalide → { kind: "point" }
export interface PhareOuestPlayer { name: string; lives: number; points: number; alive: boolean }
export type PhareOuestRoundEvent =
  | { type: "point"; player: string; kept: boolean }        // kept=false : il a été touché
  | { type: "protect"; player: string }
  | { type: "shot"; shooter: string; target: string; blocked: boolean }
  | { type: "lifeLost"; player: string; eliminated: boolean };
export type PhareOuestEnd =
  | { kind: "winners"; winners: string[] }
  | { kind: "nobody"; reason: "allDead" | "lastStandTooLow" | "noQuestions"; survivor?: string; points?: number };
export type PhareOuestPhase = "waiting" | "question" | "reveal" | "finished";
export interface PhareOuestState { phase: PhareOuestPhase; index: number; players: PhareOuestPlayer[]; answeredNames: string[]; remainingMs?: number; settings: PhareOuestSettings }
export interface PhareOuestQuestionPayload { index: number; durationMs: number; question: Question }
export interface PhareOuestResult { index: number; question: Question; answers: { player: string; given: unknown; correct: boolean }[]; events: PhareOuestRoundEvent[]; players: PhareOuestPlayer[]; end: PhareOuestEnd | null }
export interface PhareOuestFinished { end: PhareOuestEnd; players: PhareOuestPlayer[] }
export const PHARE_OUEST_EVENTS = { state: "phareouest:state", question: "phareouest:question", result: "phareouest:result", finished: "phareouest:finished", error: "phareouest:error" } as const;
export const PHARE_OUEST_ACTIONS = { answer: "phareouest:answer" } as const; // payload { answer: unknown, action: unknown }
export function emissionHasPhareOuest(steps: unknown): boolean;
export function phareOuestRoomError(emission: unknown): string | null; // ≠ 1 étape → « Phare Ouest se joue dans son propre salon. »
export function phareOuestEmission(settings: PhareOuestSettings, tags: { wanted: string[]; blocked: string[] }): object;
// étape unique : { title: "Phare Ouest", name: "Phare Ouest", mode: "PHAREOUEST", phareOuestLives, phareOuestTarget, phareOuestLastStand, phareOuestAnswerMs, phareOuestWantedTags, phareOuestBlockedTags }, options { hostModeEnabled: false }
```

`server/function/phareOuestRules.ts` :

```ts
export interface PhareOuestSubmission { correct: boolean; action: PhareOuestAction }
export function resolvePhareOuestRound(
  players: PhareOuestPlayer[], submissions: Record<string, PhareOuestSubmission>, settings: PhareOuestSettings,
): { players: PhareOuestPlayer[]; events: PhareOuestRoundEvent[]; end: PhareOuestEnd | null };
```

Fonction pure : elle ne modifie pas ses entrées. Ordre des `events`, pour la mise en scène :
1. les `point` et `protect`, dans l'ordre des joueurs ;
2. les `shot`, dans l'ordre des tireurs ;
3. les `lifeLost`.

Seuls les joueurs `alive` agissent ou peuvent être visés. Un joueur sans soumission n'a pas répondu.

- [ ] **Step 1: Write the failing tests** (`phareOuestRules.test.ts`), avec les joueurs A, B, C, D à 3 vies et 0 point, et les réglages par défaut :
  - `prendre le point` : A juste + point → A.points 1, événement `point kept:true`, `end` null.
  - `tir réussi` : A juste + shoot B, B juste + point → B perd 1 vie, B.points 0, événements `point(B, kept:false)`, `shot(A→B, blocked:false)`, `lifeLost(B)`.
  - `tir bloqué` : A shoot B, B juste + protect → B intact, `shot blocked:true`, aucun `lifeLost`.
  - `double tir = une vie` : A et C shoot B → B.lives 2, un seul `lifeLost`.
  - `tirs croisés` : A shoot B, B shoot A, tous deux justes → les deux perdent 1 vie.
  - `mauvaise réponse sans action mais visable` : B faux + shoot A, A shoot B → seul B est touché ; A n'est pas touché.
  - `absent visable` : B sans soumission, A shoot B → B perd 1 vie.
  - `cible invalide = point` : A shoot A, puis A shoot « Zed », puis A shoot un éliminé → A.points +1 dans chaque cas, aucun `shot`.
  - `élimination` : B à 1 vie touché → `alive:false`, `lifeLost eliminated:true` ; un éliminé qui soumet est ignoré.
  - `fin à 10 points` : A et C à 9 points prennent le point → `end { kind:"winners", winners:["A","C"] }`.
  - `pas de fin sans 10 points ni survivant unique` : A à 9 points, juste et tire sur B ; B et C vivants → `end` null, A reste à 9 points.
  - `plus personne` : A et B à 1 vie, chacun tire sur l'autre → `end { kind:"nobody", reason:"allDead" }`.
  - `dernier survivant à 5` : A (5 points) tue B (1 vie), seuls survivants → `winners ["A"]`.
  - `dernier survivant à 4` : idem avec 4 points → `{ kind:"nobody", reason:"lastStandTooLow", survivor:"A", points:4 }`.
  - `entrées intactes` : le tableau `players` passé en entrée n'est pas modifié.
  - `sanitizePhareOuestAction` : `null`, `{kind:"shoot"}`, `{kind:"shoot",target:3}` et `{kind:"fly"}` donnent tous `{kind:"point"}` ; `{kind:"shoot",target:" B "}` donne `{kind:"shoot",target:"B"}`.
  - `sanitizePhareOuestSettings` : `{}` → défauts ; `{lives:9,target:2,lastStandMin:50,answerMs:1}` → `{lives:5,target:5,lastStandMin:5,answerMs:10000}`.
  - `phareOuestRoomError` : 1 étape PHAREOUEST → null ; 2 étapes dont une PHAREOUEST → le message ; aucune PHAREOUEST → null.

- [ ] **Step 2: Run** `cd server && PORT=3999 npx vitest run function/phareOuestRules.test.ts`. Expected: FAIL (modules absents).
- [ ] **Step 3: Implement** `shared-types/phareOuest.ts` et `server/function/phareOuestRules.ts`, avec les signatures ci-dessus. Exporter depuis `shared-types/index.ts`.
- [ ] **Step 4: Run** le test, puis `npm run typecheck`. Expected: PASS, 0 erreur.
- [ ] **Step 5: Commit** `feat(phare-ouest): contrat et règles de résolution`.

### Task 2: Moteur `PhareOuestGame`

**Files:**
- Create: `server/Class/PhareOuest/PhareOuestGame.ts`
- Test: `server/Class/PhareOuest/PhareOuestGame.test.ts` (même harnais que `server/Class/BR/BrGame.test.ts` : faux `io`, `vi.useFakeTimers`, `QuestionDrawer` scripté)

**Interfaces:**
- Consumes: tout le contrat de la tâche 1 ; `QuestionDrawer` exporté par `server/Class/BR/BrGame.ts` ; `PhaseTimerEngine` et `ANSWER_GRACE_MS` ; `verify`, `sanitizeQuestionForBroadcast` et `revealQuestionForBroadcast`.
- Produces: `class PhareOuestGame extends PhaseTimerEngine<PhareOuestPhase, { rank: number; name: string; score: number }>` :
  - `constructor(roomId, io, settings: PhareOuestSettings, drawQuestion: QuestionDrawer)` ;
  - `start(names: string[]): Promise<void>` ;
  - `answer(username: string, payload: unknown): void`, avec `payload = { answer, action }` ;
  - `sendStateTo(username)` et `sendPublicStateTo(socketId)`.
  - Le classement de `finishWith` met les gagnants au rang 1, score 1 ; les autres suivent, triés par points puis vies décroissants, score 0.

- [ ] **Step 1: Write the failing tests:**
  - `diffuse la question sans réponse` : après `start(["A","B"])`, `phareouest:question` sans `answer`, avec `durationMs = settings.answerMs`.
  - `résout dès que tous les vivants ont répondu` : A et B répondent juste → `phareouest:result` émis, avec `events` et `players` mis à jour (A.points 1).
  - `résout au chrono` : seul A répond ; après `answerMs + ANSWER_GRACE_MS`, résultat émis ; B sans réponse.
  - `une seule soumission` : A répond juste + point, puis faux + shoot → la 2ᵉ est ignorée.
  - `ignore éliminés et réponses hors phase` : une réponse pendant `reveal` ne change rien.
  - `action ignorée si réponse fausse` : A faux + shoot B → B intact.
  - `enchaîne après PHARE_OUEST_REVEAL_MS` : 2ᵉ `phareouest:question` après 8000 ms.
  - `fin : résultat puis finished` : la fin est atteinte (2 joueurs à 1 vie qui se tirent dessus) → `result.end` est non null, aucun `finished` avant 8000 ms, puis `phareouest:finished { end: { kind:"nobody", reason:"allDead" } }` et `onFinished` appelé.
  - `plus de questions` : le tirage renvoie `null` à la 2ᵉ manche → `finished` avec `reason:"noQuestions"`.
  - `aucune question au départ` : `null` dès la 1ʳᵉ → `phareouest:error` « Aucune question ne correspond aux tags choisis. ».
  - `classement` : `winners ["A"]` → A au rang 1, score 1 ; les autres sont triés par points.

- [ ] **Step 2: Run** `PORT=3999 npx vitest run Class/PhareOuest`. Expected: FAIL.
- [ ] **Step 3: Implement** à partir du déroulé de `BrGame` (sans hosted ni referee). La réponse est vérifiée par `verify`, l'action passe par `sanitizePhareOuestAction`, la résolution par `resolvePhareOuestRound`.
- [ ] **Step 4: Run** le test, puis `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(phare-ouest): moteur de partie`.

### Task 3: Branchement serveur

**Files:**
- Modify :
  - `server/Class/Thread/_Thread.ts` (champ `phareOuest`, `case "PHAREOUEST"`, `startPhareOuest`, `preflightError`, `dispose`, `sendStateTo`, `sendPublicStateTo`, `answer`) ;
  - `buildQuestionDrawer`, qui reçoit un 4ᵉ paramètre optionnel `allowedModesOverride?: Mode[]` ;
  - `server/GameFunction/ThreadFunction.ts` (socket `PHARE_OUEST_ACTIONS.answer` → `room.gridAnswer(room_id, username, data)`, payload entier) ;
  - `server/GameFunction/room.ts` (`phareOuestRoomError` à côté de `masqueMotRoomError`) ;
  - `server/routes/emissionRoutes.ts` (refus « Phare Ouest ne peut pas faire partie d'une émission. »).
- Test : ajouts dans `server/Class/Thread/_Thread.test.ts` et `server/GameFunction/room.test.ts` (sur le modèle des cas MASQUEMOT).

**Interfaces:**
- Consumes: `PhareOuestGame` (tâche 2) ; `sanitizePhareOuestSettings` (lit `phareOuestLives`, `phareOuestTarget`, `phareOuestLastStand` et `phareOuestAnswerMs` de l'étape) ; `phareOuestRoomError` ; `emissionHasPhareOuest`.
- Produces: côté socket, `phareouest:answer { answer, action }` est relayé jusqu'au moteur.

- [ ] **Step 1: Write the failing tests:**
  - `preflight refuse 1 joueur` : « Phare Ouest se joue à 2 joueurs ou plus. »
  - `le tirage n'offre que QCM, FREE et INTRUS` : le `getRandomDocWithTags` espionné reçoit `allowedModes` `["QCM","FREE","INTRUS"]`.
  - `room.create refuse PHAREOUEST avec une 2ᵉ étape`.
  - `routes d'émission refusent PHAREOUEST`, si un test de routes existe ; sinon ce cas est vérifié à la tâche 6.
- [ ] **Step 2: Run** les fichiers modifiés. Expected: FAIL.
- [ ] **Step 3: Implement** les branchements listés.
- [ ] **Step 4: Run** `PORT=3999 npm test` (suite complète), puis `npm run typecheck`. Expected: tout passe.
- [ ] **Step 5: Commit** `feat(phare-ouest): étape branchée au salon`.

### Task 4: Création de salon, règles, sons, effets

**Files:**
- Modify :
  - `client/src/component/CreateRoom/CreateRoom.tsx` : 8ᵉ carte `{ key: "PhareOuest", title: "Phare Ouest", tagline: "Prends le point, tire ou protège-toi. Dernier debout… s'il a 5 points.", accent: "#b45309" }`, touche 8 ;
    - les réglages Vies, Points pour gagner, Seuil du dernier survivant et Temps par question, avec `Stepper` et les bornes globales ;
    - les tags, comme BR ;
    - l'émission par `phareOuestEmission` ;
    - les cases Présentateur et Arbitre masquées pour ce mode.
  - `client/src/component/Host/hostLines.ts` : `PHAREOUEST: "regles_phare_ouest"`, `MODE_LABEL` « Phare Ouest ».
  - `client/src/component/Host/repliques.txt` : section `[regles_phare_ouest]`, 4 à 6 lignes qui reprennent les règles.
  - `client/src/pages/Game/RoomPage/Room.tsx` (`requestStart`) : `mode === "PHAREOUEST" && HOST_IDS.includes("hank") ? "hank" : pickHostId()`.
  - `client/src/fx/sound.ts` : sons synthétisés `bang` (coup de revolver : bruit blanc court et filtré, avec une attaque sèche) et `ricochet` (glissando aigu descendant).
  - `client/src/fx/outcomes.ts` : `phareouest:result` → par joueur :
    - `correct`, avec `points: 1`, s'il a gardé son point ;
    - `survived` s'il s'est protégé ou a tiré sans être touché ;
    - `wrong`, avec `detail: "-1 vie"`, s'il est touché ;
    - `eliminated` à 0 vie ;
    - `wrong` sur une mauvaise réponse ou une absence de réponse.
- Create: `client/src/component/GameUI/modes/PhareOuest.svg` (style des autres illustrations : étoile de shérif et revolver).

- [ ] **Step 1: Implement** les modifications ci-dessus.
- [ ] **Step 2: Run** `cd client && npx tsc -b && npm run lint`. Expected: 0 erreur nouvelle.
- [ ] **Step 3: Commit** `feat(phare-ouest): carte de création, règles de Hank, sons`.

### Task 5: Plateau et écran de fin

**Files:**
- Create :
  - `client/src/component/PhareOuest/PhareOuestBoard.tsx` et `PhareOuest.css` (préfixe `po`) ;
  - `PhareOuestCircle.tsx` : le cercle SVG calculé en JSX, partagé par les deux écrans ;
  - `PhareOuestEnd.tsx`.
- Modify :
  - `client/src/component/GameQuestionAnswer/AnswerCard.tsx` : prop optionnelle `onSelect?: (value: string | number) => void`, appelée à chaque changement de sélection ou de texte libre ;
  - `client/src/pages/Game/RoomPage/Room.tsx` : montage `mode === "PHAREOUEST"`, écoute `phareouest:finished` et `PhareOuestEnd` dans `renderFinalRanking`, comme `MasqueMotEnd` ;
  - l'aide `?` (raccourci `P`).

**Interfaces:**
- Consumes: `PHARE_OUEST_EVENTS`, `PHARE_OUEST_ACTIONS`, les types de la tâche 1 ; le kit `GameUI` (`GameHud`, `PlayerAvatar`, `GameWaiting`) ; `CountdownBadge` ; `play("bang" | "ricochet")`.
- Produces: `PhareOuestCircle({ players, me, size, aim?, onAim?, events?, step? })`. `aim` est l'action en cours de choix. `events` et `step` pilotent la mise en scène : l'index du dernier événement affiché.

- [ ] **Step 1: Écran de question :**
  - `AnswerCard` à gauche : les options construites comme dans `QcmAnswer.tsx`, ou `freeText` pour FREE ;
  - à droite, `PhareOuestCircle` petit :
    - clic sur un adversaire vivant = `shoot`, avec un trait pointillé rouge ;
    - clic sur soi = `protect`, avec un anneau bleu ;
  - un bouton « Prendre le point » (touche `P`) remet `point` ;
  - Valider émet `phareouest:answer { answer, action }`.
  - **Envoi automatique** : quand le compte à rebours atteint 0 et qu'une sélection non envoyée existe (via `onSelect`), elle part avec l'action.
  - Après l'envoi, la carte est verrouillée, avec « Réponse verrouillée ».
- [ ] **Step 2: Résolution :** le cercle en grand, la bonne réponse au centre (`correctAnswerText`). Les `events` sont rejoués en environ 3 s :
  1. anneaux verts et bleus d'un coup ;
  2. un tir toutes les 350 ms environ : trait rouge fléché et `bang`, ou trait bleu en pointillés et `ricochet` ;
  3. les cœurs perdus tombent et les points s'affichent.

  Le tireur non touché a un anneau gris avec 🎯 ; un joueur qui s'est trompé est grisé avec ✗ ; un éliminé est en transparence. Avec `prefers-reduced-motion`, l'état final s'affiche directement.
- [ ] **Step 3: `PhareOuestEnd` :** titre selon `end` :
  - « Victoire de X » ou « Victoire de X et Y » ;
  - « Tout le monde a perdu », avec la raison : « Plus personne debout », « X n'avait que N points » ou « Plus de questions » ;
  - le cercle final, puis « Revenir au salon » (Entrée).
- [ ] **Step 4: Run** `cd client && npx tsc -b && npm run lint && npm run build`. Expected: 0 erreur nouvelle.
- [ ] **Step 5: Commit** `feat(phare-ouest): plateau, visée et résolution mise en scène`.

### Task 6: Vérification en vrai et documentation

**Files:**
- Modify: `CLAUDE.md` (une sous-section « Phare Ouest », sur le modèle du Masque-mot), `README.md` (liste des modes de jeu).

- [ ] **Step 1: Partie réelle en local.** Serveur et client lancés, base avec des questions approuvées. Un salon Phare Ouest à 2 joueurs (2 onglets Playwright ou un bot socket). Vérifier :
  - Hank explique les règles ;
  - la visée et l'annulation par « Prendre le point » ;
  - l'envoi automatique à 0 s ;
  - la résolution animée ;
  - une fin de partie et l'écran de fin ;
  - le refus d'émission par les routes, avec `curl` (`POST /emission/create`, une étape PHAREOUEST → 400).
- [ ] **Step 2: Documentation** dans `CLAUDE.md`, en 8 à 12 lignes : règles, fichiers, réservé au salon, Hank imposé, envoi automatique.
- [ ] **Step 3: Run** `cd server && PORT=3999 npm test && npm run typecheck` et `cd client && npx tsc -b && npm run build`. Expected: tout passe.
- [ ] **Step 4: Commit** `docs(phare-ouest): mode Phare Ouest dans CLAUDE.md`.
