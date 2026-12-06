# Solo : entraînement et défis — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Page Solo avec un entraînement sans chrono et des défis (quizz Liste proposés, modérés, joués pour 1000 points max, classés dans l'onglet « Défis »).

**Architecture:** Parties solo par requêtes HTTP (approche A) : le serveur garde la session (en mémoire, plus la base pour une tentative classée), envoie chaque question sans sa réponse, mesure le temps et corrige avec `verify`. La modération d'un défi est un champ `challenge` sur le quizz Liste. Le classement additionne les points des tentatives classées des défis approuvés.

**Tech Stack:** Express + Mongoose + vitest (serveur), React 18 + MUI 6 + framer-motion (client), `shared-types/`.

**Spec:** `docs/superpowers/specs/2026-12-05-solo-entrainement-et-defis-design.md`

## Global Constraints

- Code, commentaires, UI et commits en français ; commits `type(portée): message`.
- Barème : part = `1000 / N` ; bonne réponse = `0,8 × part + 0,2 × part × (temps restant / temps total)` ; faux ou sans réponse = 0 ; total arrondi à l'entier.
- Temps par question d'un défi = `answerDurationMs` du quizz ; marge serveur `ANSWER_GRACE_MS` (600 ms, `server/Class/PhaseTimerEngine.ts`) : une réponse dans la marge est acceptée avec un bonus de 0.
- Proposer un défi : au moins **5 questions**, toutes `approved` (`getQuizzBlockingCount === 0`) ; la proposition passe le quizz en `private: false`.
- Seule la 1ʳᵉ tentative **classée** compte : compte connecté, pas le créateur, défi `approved`.
- Entraînement : sans chrono, sans fin, sans répétition, ouvert aux invités, rien en base, série oubliée après **1 h** d'inactivité.
- Le moteur `ListGame` n'est pas modifié.
- Client : routes dans `client/src/routes.ts`, toasts via `fx/toast`, icônes par chemin, kit `component/GameUI`, nouveaux raccourcis ajoutés à l'aide `?` (`fx/GlobalShortcuts.tsx`), framer-motion hors du chunk principal (pages sous `/jouer`, déjà en `lazy`).
- Tests serveur : `PORT=3999 npx vitest run <fichier>` (suite : `PORT=3999 npm test`).

## Review Focus

1. Deux requêtes `answer` simultanées sur la même question (double clic) : une seule réponse retenue, l'autre refusée (409) sans fausser les points.
2. Un joueur qui demande `next` sans avoir répondu, puis revient sur la question : la question passée compte 0, on ne peut pas y répondre après coup.
3. Un défi dont le quizz est modifié pendant qu'un joueur est en pleine tentative : la tentative continue sur la liste de questions figée au départ.
4. Une tentative classée reprise depuis un autre onglet ou après rechargement : elle reprend, elle ne recrée pas une 1ʳᵉ tentative (pas de deuxième chance).
5. Un `attemptId`/`sessionId` d'un autre joueur : refus (403/404), pas de fuite de réponse.

Chaque point est épinglé par un test dans la tâche 3 ou 4.

---

## File Structure

| Fichier | Rôle |
|---|---|
| `shared-types/solo.ts` | Types et constantes partagés (statut de défi, payloads des routes solo, classement). |
| `server/function/challengeScoring.ts` | Barème pur (`questionPoints`, `attemptPoints`, `SCORING_VERSION`). |
| `server/function/challengeManager.ts` | Proposer, approuver, refuser, remettre en attente un défi ; liste publique. |
| `server/Collection/challengeAttempt.ts` | Tentatives classées (données brutes). |
| `server/function/soloSessions.ts` | Sessions en mémoire (défi et entraînement) : question courante, `servedAt`, réponses. Pur (horloge injectable). |
| `server/function/challengePlay.ts` | Démarrer/reprendre une tentative, `next`, `answer` ; persistance des tentatives classées. |
| `server/function/trainingPlay.ts` | Série d'entraînement : tirage, `next`, `answer`, récap. |
| `server/function/challengeLeaderboard.ts` | Classement des défis. |
| `server/routes/soloRoutes.ts` | `/solo/*`. |
| `server/routes/adminChallengeRoutes.ts` | `/admin/challenges/*`. |
| `client/src/pages/Game/Solo/` | Page Solo, entraînement, liste des défis, plateau solo, fin de défi. |
| `client/src/pages/Admin/ChallengeBacklog.tsx` | Section « Défis » de la modération. |

---

### Task 1: Contrat et barème

**Files:**
- Create: `shared-types/solo.ts` (export depuis `shared-types/index.ts`), `server/function/challengeScoring.ts`
- Test: `server/function/challengeScoring.test.ts`

**Interfaces:**
- Produces (`shared-types/solo.ts`):
  - `type ChallengeStatus = "none" | "pending" | "approved" | "rejected"`
  - `CHALLENGE_MIN_QUESTIONS = 5`, `CHALLENGE_MAX_POINTS = 1000`, `CHALLENGE_SPEED_SHARE = 0.2`, `TRAINING_IDLE_MS = 3_600_000`
  - `interface SoloQuestion { index: number; total: number; question: unknown /* sans réponse */; durationMs: number | null /* null = entraînement */; endsAt: number | null }`
  - `interface SoloAnswerResult { correct: boolean; correctAnswer: unknown; given: unknown; points: number; total: number; finished: boolean }`
  - `interface ChallengeStart { attemptId: string; total: number; durationMs: number; ranked: boolean; unrankedReason: "guest" | "creator" | "alreadyPlayed" | "notApproved" | null; myPoints: number | null }`
  - `interface ChallengeCard { quizzId: number; title: string; creator: { username: string; avatar: AvatarConfig | null }; questionCount: number; players: number; myPoints: number | null; approvedAt: string }`
  - `interface TrainingStart { sessionId: string } ; interface TrainingRecap { answered: number; correct: number; byTag: { tag: string; answered: number; correct: number }[] }`
  - `interface ChallengeLeaderboardRow { rank: number; userId: number; username: string; avatar: AvatarConfig | null; points: number; challenges: number }`, `interface ChallengeLeaderboard { rows: ChallengeLeaderboardRow[]; me: ChallengeLeaderboardRow | null }`
- Produces (`challengeScoring.ts`): `SCORING_VERSION = 1`, `questionPoints(n: number, correct: boolean, remainingMs: number, durationMs: number): number` (non arrondi, `remainingMs` borné à `[0, durationMs]`), `attemptPoints(n: number, answers: { correct: boolean; remainingMs: number; durationMs: number }[]): number` (somme arrondie).

- [ ] **Step 1: Write the failing test** — `challengeScoring.test.ts` :
  - `attemptPoints(10, dix réponses justes à remainingMs = durationMs)` → `1000`
  - `attemptPoints(10, dix justes à remainingMs = 0)` → `800`
  - `attemptPoints(4, [juste à mi-temps, faux, juste instantané, absent])` → `round(250×0.9 + 0 + 250 + 0)` = `475`
  - `questionPoints(10, true, -500, 20000)` → `80` (marge réseau : bonus 0) ; `questionPoints(10, false, 20000, 20000)` → `0`
  - Un défi de 40 questions sans faute instantané vaut aussi `1000`.
- [ ] **Step 2: Run** `PORT=3999 npx vitest run function/challengeScoring.test.ts` — Expected: FAIL (module introuvable).
- [ ] **Step 3: Implement** `shared-types/solo.ts` et `challengeScoring.ts` selon les interfaces.
- [ ] **Step 4: Run** le même test — Expected: PASS. `npm run typecheck` — Expected: aucune erreur.
- [ ] **Step 5: Commit** `feat(solo): contrat et barème des défis (1000 pts, 80/20)`

---

### Task 2: Modération des défis

**Files:**
- Modify: `server/Collection/quizz.ts` (discriminateur `LIST` : `challenge: { type: String, enum: [...], default: "none" }`, `challengeRejectReason: String`, `challengeApprovedAt: Date`), `server/Collection/notification.ts` (enum + `challenge_approved`, `challenge_rejected`), `server/routes/quizzRoutes.ts` (route proposer + remise en attente à l'update), `server/function/questionManager.ts` (`resolveStatusOnEdit`), `server/function/publicationCascade.ts` (`cascadeAfterQuestionsDeleted`), `server/routes/appRoutes.ts`
- Create: `server/function/challengeManager.ts`, `server/routes/adminChallengeRoutes.ts`
- Test: `server/function/challengeManager.test.ts` (collections mockées avec `vi.mock`, comme `duelRatingManager.test.ts`)

**Interfaces:**
- Produces (`challengeManager.ts`):
  - `proposeChallenge(quizzId: number, userId: number): Promise<void>` — lève `HttpError(400, …)` : « Seul un quizz Liste peut devenir un défi. », « Un défi doit compter au moins 5 questions. », « N question(s) ne sont pas encore publiques. » ; sinon `challenge: "pending"`, `private: false`, `$unset challengeRejectReason`.
  - `markChallengeEdited(quizzId: number): Promise<void>` — `challenge` ≠ `none` → `pending`.
  - `requeueChallengesWithQuestions(questionIds: number[]): Promise<void>` — tout quizz Liste `approved` contenant une de ces questions → `pending`.
  - `approveChallenge(quizzId: number): Promise<void>` (`challengeApprovedAt: now`, notification `challenge_approved` « Ton défi "titre" est en ligne ! »), `rejectChallenge(quizzId: number, reason?: string): Promise<void>` (notification `challenge_rejected` avec le motif).
  - `pendingChallenges(): Promise<{ quizzId; title; creator: string; questions: unknown[] /* complètes, admin */; answerDurationMs }[]>`
- Routes : `POST /quizz/:id/propose-challenge` (`verifyToken` + `ownsQuizz`) ; dans `PUT /quizz/update`, appeler `markChallengeEdited(quizz_id)` après un update réussi ; `/admin/challenges` (`verifyToken` + `requireRole(["admin","superadmin"])`) : `GET /pending`, `PUT /:id/approve`, `PUT /:id/reject { reason? }` (réutiliser `rejectQuestionSchema`). Monter avant `routes.use("/admin", adminRoutes)`.
- Hooks : `resolveStatusOnEdit` appelle `requeueChallengesWithQuestions([question_id])` quand la question était `approved` ; `cascadeAfterQuestionsDeleted(ids)` l'appelle aussi.

- [ ] **Step 1: Write the failing tests** :
  - `proposeChallenge` refuse 4 questions (« au moins 5 »), refuse si 2 questions non approuvées (« 2 question(s) ne sont pas encore publiques. »), refuse un quizz GRID ; accepte 5 approuvées → `updateOne` avec `{ challenge: "pending", private: false }`.
  - `markChallengeEdited` : `approved` → `pending` ; `none` reste `none` (aucun `updateOne`).
  - `requeueChallengesWithQuestions([7])` filtre `{ mode: "LIST", challenge: "approved", questions: { $in: [7] } }` et passe en `pending`.
  - `approveChallenge` crée la notification `challenge_approved` pour le créateur.
- [ ] **Step 2: Run** `PORT=3999 npx vitest run function/challengeManager.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** schéma, manager, routes et hooks.
- [ ] **Step 4: Run** le test, puis `PORT=3999 npm test` — Expected: tout PASS (les tests existants de `questionManager`/`publicationCascade` restent verts).
- [ ] **Step 5: Commit** `feat(solo): proposer et modérer un défi`

---

### Task 3: Tentatives de défi

**Files:**
- Create: `server/Collection/challengeAttempt.ts`, `server/function/soloSessions.ts`, `server/function/challengePlay.ts`, `server/routes/soloRoutes.ts` (monté `routes.use("/solo", soloRoutes)`)
- Test: `server/function/soloSessions.test.ts`, `server/function/challengePlay.test.ts`

**Interfaces:**
- `challengeAttempt` : `attempt_id: String (uuid, unique)`, `user_id: Number`, `quizz_id: Number`, `questionIds: [Number]` (figés au départ), `durationMs: Number`, `startedAt`, `finishedAt`, `answers: [{ question_id, servedAt, answeredAt, given: Mixed, correct, durationMs }]`, `points: Number`, `scoringVersion: Number`. Index unique `{ user_id, quizz_id }` : une seule tentative classée par compte et par défi.
- `soloSessions.ts` (pur, `now` injectable) : `class SoloSessions` avec `create(owner: string, questionIds: number[], durationMs: number | null): Session`, `get(id, owner): Session` (lève 404 si inconnue, 403 si `owner` différent), `serve(session): { index; servedAt }` (resservir la question en cours ne remet pas `servedAt` à zéro ; si la question en cours est expirée ou déjà répondue, passe à la suivante en notant « sans réponse »), `recordAnswer(session, given, correct): { remainingMs }` (lève 409 si déjà répondue ou aucune question servie ; lève 409 « Trop tard » si `now > servedAt + durationMs + ANSWER_GRACE_MS`), `sweep(idleMs)`. `owner` = `user:<id>` ou `guest:<uuid>` (en-tête `X-Solo-Guest`, généré et gardé en `sessionStorage` côté client).
- `challengePlay.ts` :
  - `startChallenge(quizzId: number, owner: string, userId?: number): Promise<ChallengeStart>` — défi non `approved` → 404 sauf pour son créateur (test) ; tentative classée existante non terminée → reprise (même `attemptId`, session recréée depuis la base si absente de la mémoire) ; terminée → partie libre `unrankedReason: "alreadyPlayed"`, `myPoints` renseigné.
  - `nextQuestion(attemptId, owner): Promise<SoloQuestion | { finished: true; points: number }>`
  - `answerQuestion(attemptId, owner, given): Promise<SoloAnswerResult>` — `verify(owner, question, enforceDccMode(question, given, ctx))`, points via `questionPoints`, `$push` dans `answers` si classée ; dernière question → `points = attemptPoints(...)`, `finishedAt`, `scoringVersion`.
- Routes `/solo/challenge/:id/start`, `/solo/attempt/:id/next`, `/solo/attempt/:id/answer` (POST) ; identité via le JWT facultatif (`userIdFromToken`, comme `duelRoutes.ts`) ou `X-Solo-Guest` ; limiteur `createLimiter({ max: 120, windowMs: 60_000 })` par IP.

- [ ] **Step 1: Write the failing tests** (`soloSessions.test.ts`, horloge simulée) :
  - répondre à 5 s sur 20 s → `remainingMs = 15000` ; répondre deux fois → 409 (Review Focus 1) ;
  - à `servedAt + 20 400` → accepté, `remainingMs ≤ 0` ; à `servedAt + 20 700` → 409 « Trop tard » ;
  - `serve` deux fois sans répondre avant expiration → même index, même `servedAt` ; après expiration → index suivant, l'ancienne question notée sans réponse et plus répondable (Review Focus 2) ;
  - `get(id, "user:2")` sur une session de `user:1` → 403 (Review Focus 5) ; `sweep(3_600_000)` retire une session inactive depuis 1 h.
- [ ] **Step 2: Write the failing tests** (`challengePlay.test.ts`, collections mockées) :
  - créateur → `ranked: false, unrankedReason: "creator"` ; invité → `"guest"` ; compte avec tentative terminée → `"alreadyPlayed"` et `myPoints` ;
  - compte avec tentative classée non terminée → même `attemptId`, pas de `create` en base (Review Focus 4) ;
  - les `questionIds` de la tentative sont ceux du départ même si le quizz change ensuite (Review Focus 3) ;
  - la question renvoyée par `nextQuestion` n'a ni `answer` ni champs de réponse (`stripAnswerFields`) ;
  - dernière réponse → `finished: true` et `points` = `attemptPoints` des réponses.
- [ ] **Step 3: Run** `PORT=3999 npx vitest run function/soloSessions.test.ts function/challengePlay.test.ts` — Expected: FAIL.
- [ ] **Step 4: Implement** collection, sessions, `challengePlay`, routes.
- [ ] **Step 5: Run** les deux tests puis `PORT=3999 npm test` — Expected: PASS.
- [ ] **Step 6: Commit** `feat(solo): tentatives de défi corrigées et chronométrées par le serveur`

---

### Task 4: Entraînement et classement des défis (serveur)

**Files:**
- Create: `server/function/trainingPlay.ts`, `server/function/challengeLeaderboard.ts`
- Modify: `server/routes/soloRoutes.ts`
- Test: `server/function/trainingPlay.test.ts`, `server/function/challengeLeaderboard.test.ts`

**Interfaces:**
- `trainingPlay.ts` : `startTraining(owner, { tags: number[] | null /* null = tous */, formats: string[] /* Mode */ }): Promise<TrainingStart>` — refus 400 « Aucune question ne correspond à ces thèmes. » si aucun tirage ; `nextTraining(sessionId, owner): Promise<SoloQuestion | { exhausted: true; recap: TrainingRecap }>` — `getRandomDocWithTags({ wantedTags, allowedModes: formats, excludedQuestionIds: vues })`, `durationMs: null` ; `answerTraining(sessionId, owner, given): Promise<SoloAnswerResult>` (`points: 0`) ; `stopTraining(sessionId, owner): TrainingRecap` (session supprimée). Sessions dans `SoloSessions` (durée `null` = pas d'expiration de question).
- `challengeManager.ts` (ajout) : `listApprovedChallenges(userId?: number, opts: { search?: string; notPlayed?: boolean }): Promise<ChallengeCard[]>` — tri `challengeApprovedAt` décroissant ; `myPoints` et `players` lus dans `challengeAttempts` (classées, terminées).
- `challengeLeaderboard.ts` : `challengeLeaderboard(userId?: number): Promise<ChallengeLeaderboard>` — agrégation `challengeAttempts` terminées, jointure sur les quizz `challenge: "approved"`, somme de `points`, compte de défis ; top 50 (`LEADERBOARD_SIZE` de `duelMatch.ts`), minimum 1 défi, ligne `me` si hors top ; pseudos/avatars comme `duelRatingManager.leaderboard`.
- Routes : `POST /solo/training/start`, `POST /solo/training/:id/next`, `/answer`, `/stop` ; `GET /solo/challenges?search=&notPlayed=1` (`listApprovedChallenges`) ; `GET /solo/leaderboard`. Balayage `sweep(TRAINING_IDLE_MS)` toutes les 10 min (`setInterval(...).unref()`).

- [ ] **Step 1: Write the failing tests** :
  - `trainingPlay` : deux `next` ne tirent jamais la même question (le 2ᵉ appel passe `excludedQuestionIds` contenant la 1ʳᵉ) ; tirage vide → `exhausted: true` avec le récap ; `formats: ["QCM"]` → `allowedModes: ["QCM"]` ; récap par tag (`answered`, `correct`).
  - `listApprovedChallenges` : seuls les défis `approved`, plus récents d'abord ; `notPlayed` exclut ceux où le compte a une tentative terminée ; `myPoints` renseigné.
  - `challengeLeaderboard` : un défi repassé `pending` ne compte plus, et recompte une fois `approved` (le pipeline filtre sur le statut, rien n'est effacé) ; ligne `me` hors top 50.
- [ ] **Step 2: Run** `PORT=3999 npx vitest run function/trainingPlay.test.ts function/challengeLeaderboard.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** puis `PORT=3999 npm test` et `npm run build` — Expected: PASS, build OK.
- [ ] **Step 5: Commit** `feat(solo): entraînement et classement des défis (serveur)`

---

### Task 5: Page Solo et entraînement (client)

**Files:**
- Modify: `client/src/routes.ts` (`playSolo: "/jouer/solo"`, `playTraining: "/jouer/solo/entrainement"`, `playChallenges: "/jouer/solo/defis"`, `playChallenge(id)`), `client/src/PlayRoutes.tsx`, `client/src/pages/Game/HomeGame/GameHomePage.tsx` (carte Solo active)
- Create: `client/src/pages/Game/Solo/SoloPage.tsx`, `TrainingPage.tsx`, `SoloBoard.tsx`, `soloApi.ts`, `Solo.css`

**Interfaces:**
- `soloApi.ts` : `soloRequest<T>(path: string, body?: object): Promise<T>` — `makeRequest` + en-tête `X-Solo-Guest` (uuid en `sessionStorage` `quizzy:soloGuest`) pour un invité.
- `SoloBoard` (partagé avec Task 6) : props `{ question: SoloQuestion; result: SoloAnswerResult | null; onAnswer(given: unknown): void; onNext(): void; hud: ReactNode }` — `AnswerCard` pour répondre, `ResultReveal` (bonne réponse en grand) après, bouton « Question suivante » (`Entrée`).
- `TrainingPage` : réglages (tags comme le tirage Points/BR de `CreateRoom`, formats QCM/VF/Libre/DCC/Intrus en `Segmented`/cases, tous cochés), puis série ; « Arrêter » → récap ; épuisement → « Tu as fait le tour de ces thèmes ! » + récap. Sons `fx/sound` (`correct`/`wrong`), pas de confettis.

- [ ] **Step 1: Implement** routes, page Solo (2 cartes), `soloApi`, `SoloBoard`, `TrainingPage` ; ajouter `Entrée` « Entraînement : question suivante » à l'aide `?`.
- [ ] **Step 2: Verify** `npx tsc -b && npm run lint` (aucune nouvelle erreur dans les fichiers touchés) ; à la main : `/jouer` → Solo → Entraînement, 3 questions, Arrêter, récap correct ; en invité aussi.
- [ ] **Step 3: Commit** `feat(client): page Solo et entraînement sans chrono`

---

### Task 6: Défis côté joueur (client)

**Files:**
- Create: `client/src/pages/Game/Solo/ChallengeList.tsx`, `ChallengePlay.tsx`
- Modify: `client/src/PlayRoutes.tsx`

**Interfaces:**
- `ChallengeList` : `GET /solo/challenges` ; cartes (titre, avatar + pseudo du créateur, nombre de questions, joueurs, badge « Fait · N pts ») ; recherche par titre (`/` la focalise déjà via `GlobalShortcuts`), filtre « Pas encore joués ».
- `ChallengePlay` : `start` → bandeau selon `unrankedReason` (« Connecte-toi pour marquer des points », « C'est ton défi : partie d'essai, sans points », « Tu as déjà joué ce défi : tes points restent N ») ; `SoloBoard` avec `GameHud` + `CountdownBadge` (`seconds` dérivé de `endsAt`, son seulement tant que pas répondu) ; temps écoulé → `next` ; fin : score `/ 1000` (`AnimatedNumber`), détail juste/faux, « Tes points sur ce défi », liens Défis et Classements (`?mode=DEFIS`).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify** `npx tsc -b && npm run lint` ; à la main avec un défi approuvé (Task 7 ou en base) : jouer jusqu'au bout, recharger en cours (reprise), rejouer (« déjà joué »), invité.
- [ ] **Step 3: Commit** `feat(client): liste des défis et partie de défi`

---

### Task 7: Proposer, modérer, classer (client) et documentation

**Files:**
- Modify: `client/src/pages/QuizzForm/QuizzCreation.tsx` (bouton « Créer et proposer en défi » / « Enregistrer et proposer en défi » dans la `SaveCard`, statut du défi affiché, avertissement « Modifier un défi le renvoie en modération » si `challenge !== "none"`), `client/src/pages/Admin/AdminShell.tsx` + `client/src/main.tsx` (sous-onglet ou section Défis de la Modération), `client/src/component/NotificationBell/NotificationBell.tsx` (icônes `challenge_approved` / `challenge_rejected`), `client/src/pages/Game/Duo/Leaderboard.tsx` (onglet « Défis », `?mode=DEFIS`, `GET /solo/leaderboard`, colonnes points et défis), `CLAUDE.md` (section Solo), `docs/superpowers/idees/2026-12-03-prochaines-features.md` (chantier 6 fait)
- Create: `client/src/pages/Admin/ChallengeBacklog.tsx`

**Interfaces:**
- « Proposer » = enregistrer (create/update) puis `POST /quizz/:id/propose-challenge` ; refus serveur → toast d'erreur avec le message, le quizz reste enregistré.
- `ChallengeBacklog` : `GET /admin/challenges/pending` ; aperçu (questions + réponses, temps par question) ; Approuver / Refuser (motif facultatif, `confirmDialog`).
- Classements : état vide « Personne n'a encore marqué de points en défi. »

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify** `npx tsc -b && npm run lint && npm run build` (client), `npm run build` et `PORT=3999 npm test` (serveur) ; à la main : créer un quizz Liste de 5 questions publiques → proposer → approuver dans l'espace admin (notification reçue) → le jouer avec un autre compte → onglet Défis du classement.
- [ ] **Step 3: Commit** `feat(client): proposer et modérer les défis, onglet Défis du classement`
