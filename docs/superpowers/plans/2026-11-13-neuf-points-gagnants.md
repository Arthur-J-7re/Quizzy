# « Les 9 points gagnants » Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer la manche LIST générique des « 9 points gagnants » (blueprint QPUC) par un moteur buzzer fidèle, avec un type de quizz dédié `NINE_POINTS`.

**Architecture:** Nouveau moteur serveur `NinePointsGame` (sur `PhaseTimerEngine`, calqué sur `ListGame`), choisi dans `_Thread.startList` quand le quizz chargé est `NINE_POINTS`. Buzzer arbitré côté serveur : premier événement `buzz` reçu en phase `open` gagne. Le runner d'émission apprend à conserver l'ordre de classement fourni par le moteur (ordre de qualification). Côté client : un board joueur + une vue présentateur, et l'éditeur d'étape réutilise `ListFamilyStepEditor`.

**Tech Stack:** TypeScript, Node + socket.io, Mongoose (discriminators), Vitest, React + MUI (client Vite).

**Spec:** `docs/superpowers/specs/2026-11-13-neuf-points-gagnants-design.md`

## Global Constraints

- Délai de réponse après buzz : **7000 ms**. Délai sans buzz après (ré)ouverture : **15000 ms**. Seuil de qualification : **9** points (≥ 9).
- Barème : avant toute qualification `(index % 3) + 1` (index 0-based de la question jouée) ; ≥ 1 qualifié → **2** ; ≤ 2 joueurs en lice → **3** (prioritaire). Aucun point négatif.
- Questions acceptées : FREE et DCC uniquement, DCC jouées de force en Cash → `forcedType: "CASH"`. Quizz `NINE_POINTS` : au moins **30** questions à la création/édition.
- Pas d'arbitre (`withRef`) sur ce moteur. Bascule présentateur sur `room.withPresentator`.
- Classement final : qualifiés dans l'ordre de qualification, puis non-qualifiés par score décroissant, égalité → le premier à avoir atteint ce score devant.
- Textes UI en français. Conventions du repo : commentaires en français, commits `feat(server|client|shared-types): …` en français.

## Review Focus

1. Double buzz quasi simultané (deux joueurs, ou double clic du même) → un seul détenteur de la main, les autres buzz ignorés. → test Task 2.
2. Présentateur qui ne juge jamais → au bout de 7 s, compté comme faux (exclusion + réouverture), la manche ne se fige pas. → test Task 2.
3. Tous les joueurs en lice exclus sur une question → révélation immédiate, sans attendre 15 s. → test Task 2.
4. Joueur qualifié, joueur sans la main, ou non-présentateur qui envoie `buzz` / `answer` / `hostJudge` → ignoré. → test Task 2.
5. Qualifié 2e avec plus de points que le 1er qualifié → reste 2e dans `lastRankingOrder` (ordre de passage du 4 à la suite). → test Task 3.

---

### Task 1: Types partagés

**Files:**
- Create: `shared-types/ninePoints.ts`
- Modify: `shared-types/index.ts` (ré-export, comme les autres modules)

**Interfaces:**
- Produces:
  ```ts
  export const NINE_POINTS_EVENTS = { state: "ninePoints:state", question: "ninePoints:question", reveal: "ninePoints:reveal", finished: "ninePoints:finished", error: "ninePoints:error" } as const;
  export const NINE_POINTS_ACTIONS = { buzz: "ninePoints:buzz", answer: "ninePoints:answer", hostJudge: "ninePoints:hostJudge" } as const;
  export type NinePointsPhase = "waiting" | "open" | "answering" | "reveal" | "finished";
  export type NinePointsHostVerdict = "correct" | "wrong";
  export interface NinePointsPlayerState { name: string; score: number; qualifiedRank: number | null }
  export interface NinePointsState {
    phase: NinePointsPhase; index: number; total: number;
    value: 1 | 2 | 3;                 // valeur de la question en cours
    players: NinePointsPlayerState[];
    buzzer: string | null;            // joueur qui a la main
    lockedOut: string[];              // exclus de la question en cours
    lastWrong: { player: string; given: unknown } | null;
    remainingMs?: number;
  }
  export interface NinePointsQuestionPayload { index: number; total: number; value: 1 | 2 | 3; question?: Question } // question absente pour les joueurs en mode présentateur
  export interface NinePointsRevealPayload { index: number; question: Question; winner: string | null; points: number }
  export interface NinePointsRanking { rank: number; name: string; score: number }
  export const NINE_POINTS_TARGET = 9;
  export const NINE_POINTS_MIN_QUESTIONS = 30;
  ```

- [ ] **Step 1:** Créer le fichier ci-dessus (importer `Question` comme `shared-types/list.ts`), l'exporter depuis `shared-types/index.ts`.
- [ ] **Step 2:** `cd server && npx tsc --noEmit` → aucune nouvelle erreur.
- [ ] **Step 3:** Commit `feat(shared-types): types et événements du moteur « 9 points gagnants »`.

### Task 2: Moteur `NinePointsGame`

**Files:**
- Create: `server/Class/List/NinePointsGame.ts`
- Test: `server/Class/List/NinePointsGame.test.ts` (même faux `io` et `vi.useFakeTimers()` que `ListGame.test.ts`)

**Interfaces:**
- Consumes: Task 1 ; `PhaseTimerEngine`, `filterQuestionsByForcedType`, `verify` (`threadHelper`), `enforceDccMode`, `sanitizeQuestionForBroadcast` (`questionSanitizer`) — même usage que `ListGame`, avec `forcedType: "CASH"` codé en dur.
- Produces:
  ```ts
  export interface NinePointsConfig { questions: number[]; qualifyCount: number; hosted?: boolean; presentatorName?: string }
  export function questionValue(index: number, qualifiedCount: number, inContestCount: number): 1 | 2 | 3;
  export default class NinePointsGame extends PhaseTimerEngine<NinePointsPhase, NinePointsRanking> {
    constructor(roomId: string, io: Server, config: NinePointsConfig, loadQuestions: QuestionLoader);
    start(playerNames: string[]): Promise<void>;
    buzz(username: string): void;
    answer(username: string, given: unknown): void;               // ignoré si hosted
    hostJudge(username: string, verdict: NinePointsHostVerdict): void; // ignoré si !hosted ou username !== presentatorName
    broadcastState(): void; sendStateTo(username: string): void; sendPublicStateTo(socketId: string): void;
  }
  ```
  Constantes internes : `ANSWER_MS = 7000`, `OPEN_MS = 15000`, `REVEAL_MS = 4000`.

Comportement (spec § Règles) :
- `start` : mêmes erreurs que `ListGame.start` (aucun joueur / aucune question / aucune question exploitable après filtre `CASH`).
- Question : phase `open`, `lockedOut` vidé, `question` émis à tous sans présentateur ; en mode présentateur, payload sans `question` à la room + payload complet (`emitTo`) au présentateur. Timer `OPEN_MS` → `reveal` sans gagnant.
- `buzz` accepté seulement si `phase === "open"`, joueur en lice (non qualifié), non exclu → phase `answering`, `buzzer` posé, timer `ANSWER_MS` → traité comme faux.
- Faux : joueur ajouté à `lockedOut`, `lastWrong` posé (réponse donnée ou `null`), si plus aucun joueur en lice non exclu → `reveal`, sinon retour `open` avec un nouveau timer `OPEN_MS`.
- Juste : `+questionValue(...)` calculé **au moment de la question** (valeur figée dans le state), qualification si score ≥ 9 (rang = nb qualifiés + 1), puis `reveal`.
- `reveal` : émet `NINE_POINTS_EVENTS.reveal` avec la bonne réponse, puis après `REVEAL_MS` question suivante — ou `finish` si qualifiés === `qualifyCount` ou questions épuisées. Auto-avance aussi en mode présentateur (choix : pas de `hostAdvance` ici).
- Départage : chaque joueur garde `reachedAt` = compteur global incrémenté à chaque gain de points.
- `finish` : classement selon Global Constraints, `NINE_POINTS_EVENTS.finished`, `finishWith(ranking)`.

- [ ] **Step 1: Tests `questionValue`**
  ```ts
  it("cycle 1-2-3 tant que personne n'est qualifié", () => {
    expect([0,1,2,3,4].map((i) => questionValue(i, 0, 4))).toEqual([1,2,3,1,2]);
  });
  it("vaut 2 dès un qualifié, 3 quand 2 joueurs en lice", () => {
    expect(questionValue(0, 1, 3)).toBe(2);
    expect(questionValue(0, 2, 2)).toBe(3);
  });
  ```
- [ ] **Step 2: Tests moteur** (4 joueurs A,B,C,D, `qualifyCount: 3`, questions FREE dont la réponse est `"ok"` ; helper qui fait buzz+answer juste pour un joueur) :
  - `"premier buzz gagne, le second est ignoré"` : `buzz("A"); buzz("B")` → `lastState().buzzer === "A"`, `phase === "answering"`.
  - `"mauvaise réponse exclut et rouvre"` : A buzz + faux → `lockedOut` contient A, `phase === "open"` ; `buzz("A")` ignoré.
  - `"7 s sans réponse = faux"` : A buzz, `vi.advanceTimersByTime(7000)` → A dans `lockedOut`.
  - `"15 s sans buzz → révélation"` : `advanceTimersByTime(15000)` → événement `ninePoints:reveal` avec `winner: null`.
  - `"tous exclus → révélation immédiate"` : A,B,C,D buzz+faux → reveal émis sans avancer le temps.
  - `"réponse ou buzz d'un joueur sans la main / qualifié ignorés"`.
  - `"qualification à 9 puis valeur 2, puis 3 à deux en lice"` : faire marquer A jusqu'à ≥ 9 → `qualifiedRank: 1`, buzz de A ignoré ensuite, `value === 2` ; qualifier B → `value === 3`.
  - `"fin à qualifyCount qualifiés"` → `ninePoints:finished`, ranking `[1er qualifié, 2e, 3e, reste]` même si le 2e a plus de points que le 1er.
  - `"questions épuisées : comblement par points, égalité au premier arrivé"`.
  - `"mode présentateur"` (`hosted: true, presentatorName: "host"`) : la question diffusée à la room n'a pas de `question`, l'`emitTo` au présentateur l'a ; `answer` ignoré ; `hostJudge("A", "correct")` ignoré ; `hostJudge("host", "correct")` crédite le buzzer ; sans verdict, 7 s → faux.
- [ ] **Step 3:** `cd server && npx vitest run Class/List/NinePointsGame` → FAIL (module absent).
- [ ] **Step 4:** Implémenter `questionValue` et `NinePointsGame` selon les Interfaces et le comportement ci-dessus.
- [ ] **Step 5:** `npx vitest run Class/List` → tout PASS (dont les 8 de `ListGame`).
- [ ] **Step 6:** Commit `feat(server): moteur NinePointsGame (buzzer, barème 1-2-3/2/3, qualification à 9)`.

### Task 3: Runner — conserver l'ordre fourni

**Files:**
- Modify: `server/Class/Thread/EmissionStepRunner.ts` (`finishStep` ≈L129, `confirmBonusMalus`, `finalizeStep` ≈L162, `applyStepElimination` ≈L226)
- Modify: `server/Class/Thread/_Thread.ts:145` (`finishStep`)
- Test: `server/Class/Thread/_Thread.test.ts` (ou un test du runner si un setup existe déjà)

**Interfaces:**
- Produces: `finishStep(ranking: { name: string; score: number }[], opts?: { keepOrder?: boolean }): void` sur `EmissionStepRunner` **et** `Thread`. En mode présentateur, `opts` est stocké avec `pendingStepRanking` et réappliqué par `confirmBonusMalus`.
- Avec `keepOrder` : `lastRankingOrder` = ordre reçu ; `applyStepElimination` élimine `ranking.slice(outputCount)` dans l'ordre reçu. Sans : comportement actuel inchangé.

- [ ] **Step 1: Test** `"keepOrder conserve l'ordre de qualification"` : étape `outputCount: 3`, `finishStep([{name:"A",score:9},{name:"B",score:11},{name:"C",score:10},{name:"D",score:4}], { keepOrder: true })` → `activePlayersInLastRankingOrder()` vaut `["A","B","C"]`, D éliminé. Et le même appel sans `keepOrder` → ordre `["B","C","A"]` (non-régression).
- [ ] **Step 2:** `npx vitest run Class/Thread` → FAIL.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npx vitest run` (toute la suite serveur) → PASS.
- [ ] **Step 5:** Commit `feat(server): option keepOrder du runner d'émission (ordre de qualification)`.

### Task 4: Type de quizz `NINE_POINTS`

**Files:**
- Modify: `server/Interface/Quizz.ts` (`QuizzMode.NINE_POINTS = "NINE_POINTS"` + docstring sur le modèle de `COUP_PAR_COUP`)
- Modify: `server/Collection/quizz.ts` (discriminator `NinePointsQuizzModel` : `questions: [Number]` seulement)
- Modify: `server/function/quizzManager.ts` : `createQuizz` (switch ≈L39), `updateByMode` (≈L554), `getListFamilyQuizz` (≈L670), + `createNinePointsQuizz`, `updateNinePointsQuizzObj`, `getNinePointsQuizz`, `assertOnlyNinePointsCompatible`, export.

**Interfaces:**
- Produces: `assertOnlyNinePointsCompatible(questionIds: number[]): Promise<string | null>` — erreur si `< NINE_POINTS_MIN_QUESTIONS` ids (« Un quizz 9 points gagnants doit contenir au moins 30 questions. ») ou si une question n'est ni `FREE` ni `DCC` (« La question {id} n'est pas une question à réponse libre. »). `getListFamilyQuizz` renvoie `{ mode: "NINE_POINTS", questions, ... }` pour ce type.
- Cascade : vérifier si `questionManager` permet de changer le `mode` d'une question existante ; si non (discriminator figé), rien à cascader — l'écrire en commentaire. Si oui, retirer la question des quizz `NINE_POINTS` comme `cascadeIntrusEntryCountChange`.

- [ ] **Step 1:** Implémenter en calquant Coup par Coup (create/update appellent l'assert puis `questionManager.addQuizzToQuestion`).
- [ ] **Step 2:** `cd server && npx tsc --noEmit` → OK ; `npx vitest run` → PASS.
- [ ] **Step 3:** Commit `feat(server): type de quizz NINE_POINTS (réponse libre, 30 questions min)`.

### Task 5: Branchement Thread + websocket

**Files:**
- Modify: `server/Class/Thread/_Thread.ts` : champ `ninePoints: NinePointsGame | null`, dispatch en tête de `startList` (`if (quizz.mode === "NINE_POINTS")` → config `{ questions, qualifyCount: Number(step.outputCount), hosted: this.room.withPresentator, presentatorName: this.stepRunner.presentatorName() }`, `onFinished((r) => this.finishStep(r, { keepOrder: true }))`, `start(this.stepRunner.playingPlayerNames())`), `dispose` (≈L165), `answer` (≈L595), `sendStateTo` / `sendPublicStateTo` (≈L568-586), nouvelles méthodes `ninePointsBuzz(username)` et `ninePointsHostJudge(username, verdict)`.
- Modify: `server/GameFunction/room.ts` : `ninePointsBuzz(room_id, username)`, `ninePointsHostJudge(room_id, username, verdict)` + export (≈L439).
- Modify: `server/GameFunction/ThreadFunction.ts` : `socket.on(NINE_POINTS_ACTIONS.buzz)`, `.answer` (passthrough `room.gridAnswer` comme LIST), `.hostJudge` (valide `verdict ∈ {"correct","wrong"}`).

- [ ] **Step 1: Test** dans `_Thread.test.ts` (si le setup y mocke `quizzManager`) : un quizz `mode: "NINE_POINTS"` instancie le nouveau moteur (émet `ninePoints:question`), pas `ListGame`. Sinon, couvrir via `npx tsc --noEmit` + smoke test Task 7.
- [ ] **Step 2:** Implémenter.
- [ ] **Step 3:** `npx tsc --noEmit && npx vitest run` → PASS.
- [ ] **Step 4:** Commit `feat(server): branche NinePointsGame sur le thread et les sockets`.

### Task 6: Client — boards, éditeur d'étape, blueprint

**Files:**
- Create: `client/src/component/NinePoints/NinePointsBoard.tsx`, `NinePointsBoard.css`
- Create: `client/src/component/NinePoints/NinePointsHostView.tsx`
- Modify: `client/src/pages/Game/RoomPage/Room.tsx:435` (routage)
- Modify: `client/src/component/StepForm/ListFamilyStepEditor.tsx` (`questionMode: string | string[]`)
- Modify: `client/src/component/StepForm/StepForm.tsx` (≈L21 type, ≈L95 `requiredQuizzMode`, ≈L269 branche d'éditeur)
- Modify: `shared-types/emission.ts` (`ninePointsStep?: boolean` + docstring ; étape « Les 9 points gagnants » → `ninePointsStep: true`, garder `minQuestionsRequired: 30`)

**Interfaces:**
- Consumes: Task 1 (événements, `NinePointsState`).
- `NinePointsBoard` props : `{ socket, username, isPresentator, withPresentator }` (comme `ListBoard`). Écoute `state`/`question`/`reveal`/`finished`. Affiche : valeur en jeu, compte à rebours (`remainingMs`), scores avec jauge /9 et badge « Qualifié n°X », bouton **BUZZ** (désactivé si pas `open`, exclu ou qualifié ; touche Espace aussi), champ texte + envoyer quand `buzzer === username` et `!withPresentator`, dernière mauvaise réponse, corrigé au reveal. Rend `NinePointsHostView` si `isPresentator`.
- `NinePointsHostView` : texte + réponse attendue de la question, joueur qui a la main, boutons **Correct** / **Faux** (`NINE_POINTS_ACTIONS.hostJudge`) actifs seulement en `answering`.
- `Room.tsx` : état `ninePointsActive` mis à `true` à la réception de `ninePoints:state`, remis à `false` quand `mode` change ; `mode === "LIST" && ninePointsActive` → `NinePointsBoard`, sinon `ListBoard`.
- `ListFamilyStepEditor` : si `questionMode` est un tableau, ne pas forcer `filter.type` et filtrer `eligible` avec `includes(q.mode)`. Nouvelle prop optionnelle `hint?: string` affichée au-dessus du picker.
- `StepForm` : `step.ninePointsStep` → `requiredQuizzMode = "NINE_POINTS"` et `<ListFamilyStepEditor targetQuizzMode="NINE_POINTS" questionMode={["FREE","DCC"]} label="9 points gagnants" hint="Ordonnez vos questions facile → moyenne → difficile : elles valent 1, 2 puis 3 points en boucle." />`.

- [ ] **Step 1:** Implémenter.
- [ ] **Step 2:** `cd client && npx tsc -b && npm run lint` → aucune nouvelle erreur.
- [ ] **Step 3:** Commit `feat(client,shared-types): board buzzer et éditeur d'étape « 9 points gagnants »`.

### Task 7: Vérification de bout en bout

- [ ] **Step 1:** Mongo démarré (`docker compose up -d mongo`, Docker Desktop requis), `cd server && npm run dev`, `cd client && npm run dev`.
- [ ] **Step 2:** Créer un quizz `NINE_POINTS` de 30 questions FREE/DCC via l'émission QPUC (vérifier le refus à 29 et avec un QCM).
- [ ] **Step 3:** Jouer la manche à 4 joueurs (4 onglets, Playwright) sans présentateur puis avec : double buzz, exclusion, 7 s, 15 s, qualification, ordre de passage au 4 à la suite. Captures d'écran.
- [ ] **Step 4:** Rapporter ce qui a été vu ; corriger et recommiter si besoin.
