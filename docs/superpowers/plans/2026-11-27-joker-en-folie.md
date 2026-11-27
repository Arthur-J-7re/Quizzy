# « Joker en folie » Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un nouveau mode de partie autonome « Joker en folie » : trois manches (QCM, QCM rapidité, buzzer en réponse libre) et des jokers block / steal / x2, sur un nouveau type de quizz `JOKER`.

**Architecture:**
- **Règles pures :** un module `jokerRules.ts`, sans timer, couvre la résolution des jokers, le calcul des points et la recharge. Il est testé à fond.
- **Moteur :** un moteur `JokerGame` (sur `PhaseTimerEngine`, squelette de `NinePointsGame`) gère les phases et les sockets en appelant ces règles. `_Thread.startList` le choisit quand le quizz est `JOKER`.
- **Client :**
  - un board dédié ;
  - un éditeur de quizz à deux colonnes ;
  - un mode de salon « Joker » qui crée une émission synthétique d'une étape `LIST`, comme Grid et Pick & Ban.

**Tech Stack:** TypeScript, Node + socket.io, Mongoose (discriminators), Vitest, React + MUI (Vite).

**Spec:** `docs/superpowers/specs/2026-11-27-joker-en-folie-design.md`

## Global Constraints

- **Délais :**
  - phase joker **8000 ms** ;
  - question QCM (manches 1-2) **15000 ms** max ;
  - buzzers ouverts sans buzz **15000 ms** ;
  - réponse après buzz **5000 ms** ;
  - reveal **3000 ms**.
- **Barème brut :**
  - manche 1 : +1 / 0 ;
  - manche 2 : +3 / +2 / +1 pour les 3 premières bonnes réponses dans l'ordre d'arrivée, puis 0 ; mauvaise réponse −1 ;
  - manche 3 : +4 pour la bonne réponse ; −1 par mauvaise réponse ou délai dépassé.
  - Sans réponse : 0, partout.
- **Jokers :**
  - au départ, 1 block, 1 steal et 1 x2 par joueur ;
  - au plus un joker par joueur et par question ;
  - un seul steal par question (le premier reçu) ;
  - pas de cible soi-même.
- **Ordre d'application :**
  1. x2 double le brut, bonus et malus compris ;
  2. steal : le voleur ajoute à **son propre résultat** le résultat final de sa cible (x2 et malus compris), et la cible passe à 0 ;
  3. block : la cible ne peut ni répondre ni buzzer, et son joker éventuel est annulé et rendu ; les blocks se résolvent dans l'ordre chronologique.
- **Recharge :** après les questions n° 5, 10, 15… (en 1-based), chaque joueur au score le plus bas (ex æquo compris) reçoit 1 joker tiré au hasard parmi les 3. Le cumul est autorisé.
- **Composition du quizz :**
  - `questions` = questions à choix d'abord, puis réponses libres, avec `choiceCount` ;
  - total ≥ **15**, multiple de 3, `choiceCount` = 2/3 du total ;
  - à choix : QCM, DCC (jouée de force en Carré), INTRUS (convertie en QCM) ;
  - libres : FREE, DCC (jouée de force en Cash) ;
  - VF et FACE_A_FACE refusées.
- **Manches :** manche 1 = 1re moitié des questions à choix, manche 2 = 2e moitié, manche 3 = les réponses libres.
- **Partie :**
  - partie autonome seulement ;
  - au moins 2 joueurs ;
  - ni présentateur, ni arbitre, ni équipes ;
  - classement par score décroissant, égalité = même rang.
- **Jokers cachés :** pendant la phase joker, les choix des autres sont cachés. Seul `stealTaken` est public.
- **Conventions :** textes UI en français, commentaires en français, commits `feat(server|client|shared-types): …` en français.

## Review Focus

1. **Cycle de blocks :**
   - B bloque A puis A bloque B → A bloqué, son block rendu, B libre ;
   - A bloque B puis C bloque A → A bloqué, son block annulé et rendu, B redevient libre.
   → tests Task 2.
2. **Steal sur une cible bloquée, ou qui ne répond pas :** le voleur garde son propre résultat et vole 0. Le steal est consommé, pas rendu. → test Task 2.
3. **Second steal sur la même question :** refusé sur le moment, le joueur garde son joker et peut encore jouer x2 ou block dans les 8 s. → test Task 3.
4. **Tous les joueurs non bloqués ont répondu avant 15 s** (manches 1-2) → reveal immédiat. **Tous exclus ou bloqués** en manche 3 → reveal immédiat. → tests Task 3.
5. **Quizz devenu invalide après la suppression d'une question à choix** : `choiceCount` est décrémenté, puis le lancement est refusé avec un message visible au lieu d'une partie bloquée. → tests Task 4 et Task 5.

---

### Task 1: Types partagés et règle de composition

**Files:**
- Create: `shared-types/joker.ts` (+ export dans `shared-types/index.ts`)
- Test: `server/function/jokerCompatibility.test.ts`

**Interfaces:**
- Produces :
  - `JokerKind = "block" | "steal" | "x2"`.
  - `JokerRound = 1 | 2 | 3`.
  - `JokerPhase = "waiting" | "joker" | "question" | "answering" | "reveal" | "finished"`.
  - `JokerHand = Record<JokerKind, number>`.
  - `JokerPlay { player: string; joker: JokerKind; target?: string }`.
  - `JokerPlayerState { name; score; hand: JokerHand; blocked: boolean; answered: boolean }`.
  - `JokerState`, qui porte :
    - la partie : `phase`, `round`, `index`, `total`, `tag`, `remainingMs?` ;
    - les joueurs et les jokers : `players`, `stealTaken: boolean`, `plays: JokerPlay[]` (vide pendant la phase joker), `myPlay?: JokerPlay` ;
    - le buzzer : `buzzer: string | null`, `lockedOut: string[]` ;
    - la question : `question?: Question` (sans réponse).
  - `JokerPlayerResult`, qui détaille le calcul pour un joueur :
    - `name` ;
    - `raw` : le résultat brut ;
    - `afterX2` : le résultat après x2 ;
    - `stolenBy?` et `stoleFrom?` ;
    - `stolen` : les points volés (côté voleur) ;
    - `total` ;
    - `cancelled?: JokerKind`.
  - `JokerRevealPayload { index; question: Question; results: JokerPlayerResult[] }`.
  - `JokerRanking { rank; name; score }`.
  - Constantes : `JOKER_PHASE_MS = 8000`, `JOKER_QCM_MS = 15000`, `JOKER_BUZZ_OPEN_MS = 15000`, `JOKER_ANSWER_MS = 5000`, `JOKER_REVEAL_MS = 3000`, `JOKER_REFILL_EVERY = 5`, `JOKER_MIN_QUESTIONS = 15`, `JOKER_START_HAND: JokerHand = { block: 1, steal: 1, x2: 1 }`.
  - `JOKER_CHOICE_MODES = ["QCM", "DCC", "INTRUS"]`, `JOKER_FREE_MODES = ["FREE", "DCC"]`.
  - `JOKER_EVENTS = { state: "joker:state", question: "joker:question", reveal: "joker:reveal", finished: "joker:finished", error: "joker:error" }`.
  - `JOKER_ACTIONS = { useJoker: "joker:useJoker", answer: "joker:answer", buzz: "joker:buzz" }`.
  - `jokerCompatibilityError(questionIds: number[], modeById: Map<number, string>, choiceCount: number): string | null`, une fonction pure calquée sur `ninePointsCompatibilityError` dans `shared-types/ninePoints.ts`.

- [ ] **Step 1: Write the failing test** `jokerCompatibility.test.ts`, à partir de 10 QCM + 5 FREE :
  - valide → `null` ;
  - 14 questions → `"Un quizz Joker en folie doit contenir au moins 15 questions."` ;
  - 16 questions, ou 15 avec `choiceCount = 9` → `"Un quizz Joker en folie doit avoir exactement 2/3 de questions à choix et 1/3 de réponses libres (nombre total multiple de 3)."` ;
  - un FREE ou un VF en position « à choix » (id 3) → `"La question 3 n'est pas une question à choix (QCM, DCC ou Intrus)."` ;
  - un QCM en position libre (id 12) → `"La question 12 n'est pas une question à réponse libre (libre ou DCC)."` ;
  - une DCC acceptée dans les deux positions.
- [ ] **Step 2:** `cd server && npx vitest run function/jokerCompatibility.test.ts` → FAIL (module introuvable).
- [ ] **Step 3:** Écrire `shared-types/joker.ts`. Les vérifications se font dans l'ordre des cas du test : nombre minimum, puis proportion, puis type de chaque question.
- [ ] **Step 4:** Relancer le test → PASS.
- [ ] **Step 5:** Commit `feat(shared-types): types, événements et composition du mode Joker en folie`.

### Task 2: Règles pures des jokers

**Files:**
- Create: `server/Class/List/jokerRules.ts`
- Test: `server/Class/List/jokerRules.test.ts`

**Interfaces:**
- Consumes : Task 1 (`JokerKind`, `JokerPlayerResult`).
- Produces :
  - `interface JokerChoice { player: string; joker: JokerKind; target?: string; at: number }` (`at` = ordre de réception).
  - `resolveJokers(choices: JokerChoice[]): { active: JokerChoice[]; cancelled: JokerChoice[]; blocked: Set<string> }`.
  - `questionResults(raw: Record<string, number>, active: JokerChoice[], cancelled: JokerChoice[]): JokerPlayerResult[]` (`raw` couvre tous les joueurs, 0 si pas de réponse).
  - `round2Raw(correctInArrivalOrder: string[], wrong: string[]): Record<string, number>` : les 3 premiers prennent 3, 2 puis 1 ; les mauvaises réponses −1.
  - `refillTargets(scores: Record<string, number>): string[]` : tous les joueurs au score minimal.
  - `drawJoker(random: () => number): JokerKind` : `["block", "steal", "x2"][Math.floor(random() * 3)]`.

Algorithme de `resolveJokers` (pas déterminé par les signatures) :

```
blocks triés par `at` :
  si l'auteur est déjà bloqué → cancelled
  sinon la cible est bloquée (blockers[cible] += c) ;
    si la cible avait un block actif → il passe dans cancelled et on le retire
    de blockers[sa cible] ; si cette liste devient vide, sa cible est débloquée
autres jokers (x2, steal) : auteur bloqué → cancelled, sinon active
```

- [ ] **Step 1: Write the failing tests** (`jokerRules.test.ts`) :
  - **x2 :** raw +3 → total 6 ; raw −1 → −2.
  - **Steal simple :** A vole B, raw A = 1, raw B = 3 → A `{ stolen: 3, total: 4, stoleFrom: "B" }`, B `{ total: 0, stolenBy: "A" }`.
  - **Steal sur un x2 :** B a joué x2 avec raw −1 → A `total = rawA − 2`, B 0.
  - **Steal sur une cible bloquée :** C bloque B, B ne répond pas (raw 0) → A garde son résultat, `stolen: 0`. Le steal est dans `active`, pas dans `cancelled`.
  - **Cycle de blocks :** B bloque A (`at` 1) puis A bloque B (`at` 2) → `blocked = {A}`, block de A dans `cancelled`.
  - **Annulation en chaîne :** A bloque B (1) puis C bloque A (2) → `blocked = {A}`, B libre, block de A dans `cancelled`.
  - **Block sur un joueur qui a joué x2 ou steal :** le joker de la cible est dans `cancelled`, et son `JokerPlayerResult.cancelled` vaut ce joker.
  - **Deux blocks sur la même cible :** les deux sont actifs.
  - **`round2Raw(["A","B","C","D"], ["E"])`** → A 3, B 2, C 1, D 0, E −1.
  - **`refillTargets({A:2, B:0, C:0})`** → `["B","C"]`.
  - **`drawJoker`** : `() => 0` → `"block"`, `() => 0.99` → `"x2"`.
- [ ] **Step 2:** `npx vitest run Class/List/jokerRules.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter `jokerRules.ts`.
- [ ] **Step 4:** Relancer → PASS.
- [ ] **Step 5:** Commit `feat(server): règles pures des jokers (résolution, points, recharge)`.

### Task 3: Moteur `JokerGame`

**Files:**
- Create: `server/Class/List/JokerGame.ts`
- Test: `server/Class/List/JokerGame.test.ts` (même harnais que `NinePointsGame.test.ts` : `makeIo`, faux timers, loader en mémoire)

**Interfaces:**
- Consumes : Task 1 (constantes, événements, types), Task 2 (toutes les fonctions).
- Produces :
  - `interface JokerConfig { questions: number[]; choiceCount: number; random?: () => number }`.
  - `class JokerGame extends PhaseTimerEngine<JokerPhase, JokerRanking>`, avec :
    - `constructor(roomId: string, io: Server, config: JokerConfig, loadQuestions: (ids: number[]) => Promise<any[]>)` ;
    - `start(players: string[]): Promise<void>` ;
    - `useJoker(username: string, joker: JokerKind, target?: string): void` ;
    - `answer(username: string, given: unknown): void` ;
    - `buzz(username: string): void` ;
    - `sendStateTo(username: string): void` ;
    - `onFinished` et `dispose`, hérités.
- **Préparation des questions :**
  - questions à choix : les INTRUS passent par `resolveIntrusAsQcm(q, \`${roomId}:${id}:intrusAsQcm\`)`, puis `forcedType` vaut `"QCM"` ;
  - réponses libres : `forcedType` vaut `"CASH"` ;
  - diffusion avec `sanitizeQuestionForBroadcast`, vérification avec `enforceDccMode` puis `verify` (comme `ListGame`).
- **Phases :**
  - `joker` : le 1er tag est diffusé, sans la question. L'état d'un joueur qui a joué un joker lui est renvoyé avec `myPlay` par `emitTo`.
  - `question` : manches 1-2, une réponse par joueur non bloqué ; manche 3, buzzers ouverts.
  - `answering` : manche 3 seulement.
  - `reveal` : `JOKER_EVENTS.reveal` avec `questionResults`, puis les scores sont mis à jour, la recharge a lieu, et on passe à la question suivante.
  - Questions épuisées : `finishWith(ranking)` et `JOKER_EVENTS.finished`.

- [ ] **Step 1: Write the failing tests**, avec 2 QCM par manche à choix (`choiceCount = 4`) et 2 FREE, et un `random` injecté :
  - **Démarrage :**
    - `start` avec 1 joueur → `JOKER_EVENTS.error` `{ message: "Il faut au moins 2 joueurs pour Joker en folie." }`, phase `finished` non atteinte, aucun timer.
    - Phase joker → l'état a `tag` = 1er tag (ou `"Sans thème"`), pas de `question`, mains `{1,1,1}`. Au bout de 8000 ms → phase `question`, `round: 1`.
  - **Choix des jokers :**
    - Un 2e joker du même joueur sur la même question est ignoré.
    - Un joker absent de la main ou visant soi-même est ignoré.
    - Steal de A accepté, puis steal de C refusé : la main de C est inchangée, `stealTaken: true`, et C peut encore jouer x2.
  - **Manches 1 et 2 :**
    - Manche 1 : A répond juste, B faux → au reveal A +1, B 0. Le reveal arrive dès que tout le monde a répondu, sans attendre 15 s.
    - Manche 2 : A juste puis B juste, C faux → A +3, B +2, C −1.
  - **Block :** A bloque B → `answer` et `buzz` de B ignorés, et le x2 que B avait joué est rendu (`hand.x2` de nouveau à 1).
  - **Manche 3 :**
    - B buzze et se trompe → −1, B exclu, buzzers rouverts.
    - A buzze puis laisse filer 5000 ms → −1.
    - Tous exclus → reveal immédiat.
    - Bonne réponse → +4 et reveal.
  - **Recharge :** après la question n° 5 (passer à `questions` de 6 : 4 à choix, 2 libres), le joueur le plus bas a un joker de plus, celui que désigne `random`.
  - **Fin :** classement final trié, égalité = même rang, `onFinished` appelé.
- [ ] **Step 2:** `npx vitest run Class/List/JokerGame.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter `JokerGame.ts`. Timers : `startPhaseTimer` / `clearPhaseTimer` uniquement. `remainingMs()` dans l'état.
- [ ] **Step 4:** Relancer → PASS.
- [ ] **Step 5:** Commit `feat(server): moteur JokerGame (3 manches, jokers, recharge)`.

### Task 4: Type de quizz `JOKER`

**Files:**
- Modify: `server/Interface/Quizz.ts` (`QuizzMode.JOKER = "JOKER"` + interface `JokerQuizz extends Quizz { questions: number[]; choiceCount: number }`)
- Modify: `server/Collection/quizz.ts` (discriminator `JokerQuizzModel` : `questions: [Number]`, `choiceCount: Number`)
- Modify: `server/function/quizzManager.ts` :
  - `createQuizz` (switch ≈L30) et `updateByMode` (≈L609) ;
  - `handleDeletedQuestion` (≈L661) ;
  - `getListFamilyQuizz` (≈L734) ;
  - nouvelles fonctions `assertOnlyJokerCompatible`, `createJokerQuizz`, `updateJokerQuizzObj`, `getJokerQuizz`, `jokerQuizzPlayabilityError` ;
  - export.
- Test: `server/function/quizzManager.joker.test.ts` si le repo a déjà un harnais Mongo pour les managers. Sinon, extraire `nextChoiceCount(questions: number[], choiceCount: number, deletedId: number): number` (pur) dans `quizzManager.ts` et le tester.

**Interfaces:**
- Consumes : Task 1 (`jokerCompatibilityError`, `JOKER_MIN_QUESTIONS`).
- Produces :
  - `assertOnlyJokerCompatible(questionIds: number[], choiceCount: number): Promise<string | null>` (requête des modes puis `jokerCompatibilityError`).
  - `jokerQuizzPlayabilityError(quizz: { questions: number[]; choiceCount: number }): Promise<string | null>`, qui renvoie l'erreur de composition préfixée par `"Ce quizz Joker ne respecte plus la composition : "`.
  - `getListFamilyQuizz` renvoie `{ mode: "JOKER", questions, choiceCount, ... }`.
  - **Suppression d'une question :** `handleDeletedQuestion` traite aussi les quizz `JOKER` avec `JokerQuizzModel`. Si l'index de la question supprimée est inférieur à `choiceCount`, `choiceCount` est décrémenté, puis l'id est retiré par `$pull`.
  - `nextChoiceCount(questions, choiceCount, deletedId)` : `choiceCount − 1` si `questions.indexOf(deletedId)` est entre 0 et `choiceCount − 1`, sinon inchangé.

- [ ] **Step 1: Write the failing test** sur `nextChoiceCount` :
  - `([1,2,3,4], 2, 1)` → 1 ;
  - `([1,2,3,4], 2, 4)` → 2 ;
  - `([1,2,3,4], 2, 9)` → 2.
- [ ] **Step 2:** Lancer le test → FAIL.
- [ ] **Step 3:** Implémenter en calquant `NINE_POINTS` : create et update appellent l'assert, puis `questionManager.addQuizzToQuestion`. Le refus renvoie `{ success: false, error }`.
- [ ] **Step 4:** `cd server && npx tsc --noEmit && npx vitest run` → PASS.
- [ ] **Step 5:** Commit `feat(server): type de quizz JOKER (2/3 à choix, 1/3 libres, 15 min)`.

### Task 5: Branchement Thread + websocket

**Files:**
- Modify: `server/Class/Thread/_Thread.ts`, en suivant le chemin `ninePoints` (≈L51, L170, L195) :
  - champ `joker: JokerGame | null` ;
  - branche `if (quizz.mode === "JOKER")` dans `startList`, avant la branche `NINE_POINTS` ;
  - `dispose`, `answer`, `sendStateTo` / `sendPublicStateTo` ;
  - nouvelles méthodes `jokerUse(username, joker, target?)` et `jokerBuzz(username)`.
- Modify: `server/GameFunction/room.ts` : `jokerUse`, `jokerBuzz` + export, comme `ninePointsBuzz`.
- Modify: `server/GameFunction/ThreadFunction.ts` :
  - `JOKER_ACTIONS.useJoker` : valide `joker ∈ {"block","steal","x2"}` et `target` de type `string | undefined` ;
  - `.answer` : passthrough comme `NINE_POINTS_ACTIONS.answer` ;
  - `.buzz`.
- Test: `server/Class/Thread/_Thread.test.ts`

**Interfaces:**
- Consumes : Task 3 (`JokerGame`), Task 4 (`jokerQuizzPlayabilityError`).
- **Branche `startList` :**
  1. `const err = await quizzManager.jokerQuizzPlayabilityError(quizz)`. En cas d'erreur, émettre `"list:error"` `{ message: err }`, remettre `this.started = false`, et arrêter là (même forme que « Quizz introuvable. »).
  2. Sinon :
     - `new JokerGame(roomId, io, { questions, choiceCount: Number(quizz.choiceCount) }, (ids) => questionManager.getQuestionsByIds(ids))` ;
     - `setSocketIdResolver` ;
     - `onFinished((r) => this.finishStep(r))` ;
     - `start(this.stepRunner.playingPlayerNames())`.

- [ ] **Step 1: Write the failing tests** dans `_Thread.test.ts`, avec un `quizzManager` mocké comme les tests existants :
  - un quizz `mode: "JOKER"` valide émet `joker:state` (phase `joker`), pas `list:question` ;
  - un quizz `JOKER` à 14 questions émet `list:error` avec un message qui commence par `"Ce quizz Joker ne respecte plus la composition"`.
- [ ] **Step 2:** Lancer → FAIL.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npx tsc --noEmit && npx vitest run` → PASS.
- [ ] **Step 5:** Commit `feat(server): branche JokerGame sur le thread et les sockets`.

### Task 6: Client — board de jeu

**Files:**
- Create: `client/src/component/Joker/JokerBoard.tsx`, `JokerBoard.css`
- Modify: `client/src/pages/Game/RoomPage/Room.tsx` (≈L99-111 et L468), sur le modèle de `ninePointsActive` / `ninePointsLast`.

**Interfaces:**
- Consumes : Task 1.
- **Props de `JokerBoard` :** `{ socket, username, buffered: React.MutableRefObject<{ state: JokerState | null }> }`. Il écoute `state`, `question`, `reveal`, `finished` et `error`. Il rattrape l'état bufferisé après s'être abonné : `setState(cur => cur ?? buffered.current.state)`, le même correctif que `NinePointsBoard`.
- **Affichage :**
  - **En-tête :** « Manche N/3 — QCM », « QCM rapidité » ou « Buzzer », question N / total, barème de la manche.
  - **Scores :** chaque joueur avec ses jokers en main (🛡 block, 🦊 steal, ×2, avec le nombre) et un badge « bloqué ».
  - **Phase joker :**
    - le tag en grand et le compte à rebours ;
    - 3 boutons de joker, désactivés si `hand[k] === 0`, si `myPlay` est défini, ou pour steal si `stealTaken` ;
    - block et steal ouvrent la liste des autres joueurs ;
    - émission de `JOKER_ACTIONS.useJoker { joker, target }`.
  - **Phase question :**
    - manches 1-2 : `GameQuestionAnswer` avec `answerEvent={JOKER_ACTIONS.answer}` ;
    - manche 3 : le bouton BUZZ (classe `npBuzzer`) puis `AnswerCard freeText`, titre « Votre réponse (5 s) » ;
    - si bloqué : « Vous êtes bloqué par X » à la place.
  - **Reveal :** la réponse attendue, puis une ligne par joueur : brut, ×2, volé / volé par, joker annulé, total.
  - **Fin :** `FinalRanking`.
- **`Room.tsx` :**
  - `jokerActive` passe à `true` à la réception de `joker:state` et à `false` quand le mode change ;
  - `mode === "LIST" && jokerActive` → `JokerBoard`.

- [ ] **Step 1:** Implémenter.
- [ ] **Step 2:** `cd client && npx tsc -b && npm run lint` → aucune nouvelle erreur (18 problèmes préexistants dans Room/ShowPage).
- [ ] **Step 3:** Commit `feat(client): board Joker en folie`.

### Task 7: Client — éditeur de quizz et mode de salon

**Files:**
- Create: `client/src/pages/QuizzForm/JokerQuizzCreation.tsx` (+ `JokerQuizzForm.css`)
- Modify: `client/src/main.tsx` : routes `/create-a-joker-quizz`, `/modify-a-joker-quizz` et `/modify-a-joker-quizz/:quizz_id`, comme Timer (≈L55-57).
- Modify: `client/src/component/QuizzModeNav/QuizzModeNav.tsx` : `{ path: "/create-a-joker-quizz", label: "Joker en folie" }`.
- Modify: `client/src/pages/Library/MyQuizzes.tsx` : `MODIFY_ROUTE_BY_QUIZZ_MODE.JOKER = "/modify-a-joker-quizz"`.
- Modify: `client/src/component/CreateRoom/CreateRoom.tsx` :
  - ajouter `"Joker"` au tableau `Mode` (L15) ;
  - un `case "Joker"` dans `renderMore`, comme `"Grid"`, filtré sur `q.mode === "JOKER"`, avec le lien « Créez-en un » vers `/create-a-joker-quizz` ;
  - une branche dans `createEmission` qui renvoie une étape `{ title: "Joker en folie", mode: "LIST", quizz }`.

**Interfaces:**
- Consumes : Task 1 (`jokerCompatibilityError`, `JOKER_CHOICE_MODES`, `JOKER_FREE_MODES`), Task 4 (routes `/quizz/create` et `/quizz/update` avec `mode: "JOKER"`).
- **`JokerQuizzCreation` :**
  - champs titre, privé et tags, comme `QuizzCreation` ;
  - deux colonnes « Questions à choix » et « Réponses libres », chacune avec `useQuestionPicker` + `QuestionPicker`, et un filtre de type qui n'affiche que les modes autorisés pour la colonne ;
  - une même question ne peut pas être dans les deux colonnes ;
  - un compteur « N à choix / M libres » ;
  - le rappel « 2/3 de questions à choix, 1/3 de réponses libres, au moins 15 questions ; une DCC est jouée en Carré dans la colonne à choix, en Cash dans la colonne libre » ;
  - l'erreur de `jokerCompatibilityError` est affichée en direct, et l'envoi est désactivé tant qu'elle existe ;
  - envoi : `{ mode: "JOKER", title, private, tags, questions: [...choix, ...libres], choiceCount: choix.length }` ;
  - en modification, on charge le quizz via `useEntityByIdResolver` (comme `TimerQuizzCreation`) et on découpe `questions` selon `choiceCount`.

- [ ] **Step 1:** Implémenter.
- [ ] **Step 2:** `cd client && npx tsc -b && npm run lint && npm run build` → aucune nouvelle erreur.
- [ ] **Step 3:** Commit `feat(client): éditeur de quizz et mode de salon Joker en folie`.

### Task 8: Vérification de bout en bout

- [ ] **Step 1:** Mongo démarré (`docker compose up -d`), `cd server && npm run dev`, `cd client && npm run dev`.
- [ ] **Step 2:** Créer via l'éditeur un quizz `JOKER` de 15 questions : 10 à choix, dont une DCC et une INTRUS ; 5 libres, dont une DCC. Vérifier aussi que l'éditeur refuse 14 questions et refuse un VF.
- [ ] **Step 3:** Jouer à 3 joueurs (3 onglets, Playwright) en mode de salon « Joker ». Vérifier :
  - le tag affiché pendant les 8 s ;
  - un steal refusé au second joueur ;
  - un block qui annule et rend un x2 ;
  - x2 sur un malus ;
  - steal avec le x2 de la cible ;
  - l'ordre d'arrivée en manche 2 ;
  - le buzz, la mauvaise réponse et le délai de 5 s en manche 3 ;
  - la recharge après la question 5 ;
  - le classement final.

  Prendre des captures d'écran.
- [ ] **Step 4:** Supprimer une question à choix du quizz, puis vérifier le refus de lancement avec son message.
- [ ] **Step 5:** Rapporter ce qui a été vu ; corriger et recommiter si besoin.
