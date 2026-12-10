# Cinq Étages : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** un mode multi « Cinq Étages ». Plusieurs thèmes, chacun une échelle de 5 barreaux (1 à 5 points). Chacun son tour, dans un ordre fixe, un joueur choisit un barreau et répond seul. Le type de quizz `BIGBUCKET` est remplacé par `CINQETAGES`.

**Architecture :**
- Les règles (score, ordre de passage, fin, choix automatique, tranches de niveau) sont des fonctions pures dans `cinqEtagesRules.ts`.
- Le tirage d'un plateau généré est dans `cinqEtagesBoard.ts`, avec ses dépendances injectées.
- Le moteur `CinqEtagesGame` repose sur `PhaseTimerEngine`. L'étape `CINQETAGES` passe par le Thread comme Pick & Ban : quizz de la bibliothèque ou plateau généré pendant `preflightError`.
- Côté client : un éditeur de quizz (sur le modèle de Pick & Ban), une 9ᵉ carte de salon, une option dans l'éditeur d'émission, et un plateau d'échelles dessinées en JSX.

**Tech Stack :** TypeScript, Express + Socket.io + Mongoose (serveur, vitest), React 18 + MUI + framer-motion (client).

**Spec :** `docs/superpowers/specs/2026-12-07-cinq-etages-design.md`

## Global Constraints

- Français partout ; commits `type(cinq-etages): …`.
- Plateau : N thèmes × 5 barreaux, valeur = index + 1 (barreau 0 = 1 point, barreau 4 = 5 points).
- Ordre de passage fixe : l'ordre des joueurs au départ, sans présentateur ni arbitre. Il ne change jamais.
- Points : bonne réponse = valeur du barreau, quel que soit le format. Faux ou sans réponse : 0, ou −valeur si `penalty`.
- DCC : réglage `dcc` = `"AUTO"` (défaut : barreaux 0-2 en Carré, 3-4 en Cash), `"CARRE"` ou `"CASH"`. Jamais en Duo. Passe par le mécanisme existant : `forcedType` `"QCM"` → Carré, `"CASH"` → Cash (`resolveDccMode`).
- Un barreau joué est grisé (réussi ou raté).
- Fin, vérifiée **au début de chaque tour** : moins de barreaux libres que de joueurs dans l'ordre de passage.
- Pas de choix en `CINQ_ETAGES_PICK_MS = 15000` : barreau libre de plus petite valeur, puis plus petit index de thème.
- Joueur déconnecté (`player.connected === false`) au début de son tour : tour sauté, sans barreau consommé ni pénalité.
- Réglages (défaut, bornes) : `themes` 4 (3–6, plateau généré seulement) ; `answerMs` 20 000 (10 000–60 000) ; `penalty` false ; `dcc` `"AUTO"`.
- Tranches de niveau : barreau = `min(4, floor((level − 1) / 2))`, soit 1-2 → 0, 3-4 → 1, 5-6 → 2, 7-8 → 3, 9-10 → 4.
- Plateau généré : un tag est candidat s'il a au moins 5 questions approuvées dans les formats `QCM`, `VF`, `FREE`, `DCC`, `INTRUS`. Si une tranche est vide, on prend la question non utilisée au niveau le plus proche, et on trie les 5 par niveau croissant. Pas assez de tags : « Pas assez de thèmes pour ce plateau. »
- Quizz `CINQETAGES` : chaque thème a **exactement** 5 questions, sinon refus « Chaque thème doit avoir exactement 5 questions. »
- Pause après le résultat : `CINQ_ETAGES_REVEAL_MS = 4000` ; l'arbitre peut corriger une réponse libre pendant cette pause.
- Présentateur et arbitre en option (le présentateur ne joue pas). Équipes et Émission auto hors périmètre.
- Section `[regles_cinq_etages]` **après** l'en-tête commenté de `repliques.txt`.
- Tests serveur : `cd server && PORT=3999 npx vitest run <fichier>`.

## Review Focus

- `pick` hors tour, sur un barreau déjà joué, d'index invalide ou pendant la question : ignoré sans exception (tâche 4).
- Tous les joueurs déconnectés en même temps : la partie se termine au lieu de boucler sans fin (tâche 4).
- Réponse du joueur arrivée juste après la fin du chrono (dans `ANSWER_GRACE_MS`) : acceptée (tâche 4).
- Plateau généré avec des tags voulus qui donnent moins de `themes` candidats : erreur dès le lobby, pas en partie (tâches 3 et 5).
- Quizz `BIGBUCKET` existant en base : converti par la migration, qui ne perd ni thèmes ni questions et peut être relancée sans effet (tâche 2).

---

### Task 1: Contrat et règles pures

**Files:**
- Create: `shared-types/cinqEtages.ts`, `server/function/cinqEtagesRules.ts`
- Modify: `shared-types/index.ts` (export)
- Test: `server/function/cinqEtagesRules.test.ts`

**Interfaces :**
- Produces (`shared-types/cinqEtages.ts`) :
  - `CinqEtagesSettings { themes: number; answerMs: number; penalty: boolean; dcc: "AUTO" | "CARRE" | "CASH" }`, `DEFAULT_CINQ_ETAGES_SETTINGS`, `CINQ_ETAGES_BOUNDS`, `sanitizeCinqEtagesSettings(raw: unknown): CinqEtagesSettings` (bornes ci-dessus, valeurs non numériques → défaut) ;
  - `CINQ_ETAGES_PICK_MS = 15000`, `CINQ_ETAGES_REVEAL_MS = 4000`, `CINQ_ETAGES_RUNGS = 5` ;
  - `CinqEtagesTheme { title: string; questions: number[] }` (5 ids, barreau 0 → 4) ;
  - `CinqEtagesCell { theme: number; rung: number; played: boolean }`, `CinqEtagesPhase = "waiting" | "pick" | "question" | "reveal" | "finished"` ;
  - `CinqEtagesState { phase; turn: string | null; order: string[]; scores: Record<string, number>; themes: { title: string; played: boolean[] }[]; current: { theme: number; rung: number } | null; remainingMs: number; settings: CinqEtagesSettings }` ;
  - `CinqEtagesQuestion { player; theme; rung; value; durationMs; question }`, `CinqEtagesResult { player; theme; rung; value; given; correct; points; question; scores }` ;
  - `CINQ_ETAGES_EVENTS` : `cinqetages:state|question|result|finished|error` ; `CINQ_ETAGES_ACTIONS` : `cinqetages:pick { cell }`, `cinqetages:answer { answer }` ;
  - `cellIndex(theme, rung) = theme * 5 + rung` et `cellOf(index)` ;
  - `cinqEtagesQuizzError(themes: unknown): string | null` (au moins 1 thème, chaque thème a un titre et exactement 5 questions) ;
  - `cinqEtagesEmission(settings, source: { quizz: number } | { wanted: string[]; blocked: string[] })` : une étape `mode: "CINQETAGES"` avec `cinqEtagesThemes`, `cinqEtagesAnswerMs`, `cinqEtagesPenalty`, `cinqEtagesDcc`, puis `quizz` ou `cinqEtagesWantedTags` + `cinqEtagesBlockedTags`.
- Produces (`cinqEtagesRules.ts`) :
  - `rungForLevel(level: number): number` ;
  - `pointsFor(value: number, correct: boolean, penalty: boolean): number` ;
  - `autoPick(played: boolean[][]): { theme: number; rung: number } | null` ;
  - `freeCells(played: boolean[][]): number` ;
  - `nextTurn(order: string[], lastIndex: number, isConnected: (n: string) => boolean): number | null`, qui renvoie l'index suivant (en boucle) d'un joueur connecté, ou `null` si personne ne l'est ;
  - `isOver(played: boolean[][], orderLength: number): boolean` ;
  - `dccForcedType(dcc, rung: number): "QCM" | "CASH"` : `AUTO` → `"QCM"` pour les barreaux 0 à 2 et `"CASH"` pour 3 et 4 ; `CARRE` → `"QCM"` ; `CASH` → `"CASH"`.

- [ ] **Step 1 : écrire les tests**, `describe("cinqEtagesRules")` :
  - `rungForLevel` : 1→0, 2→0, 3→1, 8→3, 9→4, 10→4 ; 0 et 11 bornés à 0 et 4 ;
  - `pointsFor(5, true, true) === 5`, `pointsFor(5, false, false) === 0`, `pointsFor(5, false, true) === -5` ;
  - `autoPick([[true,false,…],[false,…]])` renvoie `{theme:1, rung:0}` quand le barreau 0 du thème 0 est pris, et `null` si tout est joué ;
  - `isOver` : 3 barreaux libres et 3 joueurs → false ; 2 libres et 3 joueurs → true ;
  - `nextTurn(["a","b","c"], 0, n => n !== "b") === 2` ; `nextTurn(["a"], 0, () => false) === null` ;
  - `sanitizeCinqEtagesSettings({ themes: 9, answerMs: "x", penalty: 1, dcc: "DUO" })` → `{ themes: 6, answerMs: 20000, penalty: false, dcc: "AUTO" }` (seul `true` active la pénalité, un `dcc` inconnu donne `AUTO`) ;
  - `dccForcedType("AUTO", 2) === "QCM"`, `dccForcedType("AUTO", 3) === "CASH"`, `dccForcedType("CASH", 0) === "CASH"`, `dccForcedType("CARRE", 4) === "QCM"` ;
  - `cinqEtagesQuizzError([{ title: "A", questions: [1,2,3,4] }])` → « Chaque thème doit avoir exactement 5 questions. », `[]` → « Ajoute au moins un thème. », un thème valide → `null`.
- [ ] **Step 2 :** `PORT=3999 npx vitest run function/cinqEtagesRules.test.ts` → FAIL (module absent).
- [ ] **Step 3 :** implémenter les deux fichiers et ajouter l'export dans `shared-types/index.ts`.
- [ ] **Step 4 :** relancer → PASS.
- [ ] **Step 5 :** commit `feat(cinq-etages): contrat et règles`.

### Task 2: Remplacer BIGBUCKET par CINQETAGES (données)

**Files:**
- Modify :
  - `server/Interface/Quizz.ts` : enum `CINQETAGES` à la place de `BIGBUCKET`, et `CinqEtagesQuizz { themes: Theme[] }`, sans `width`/`height` ;
  - `server/Collection/quizz.ts` : `CinqEtagesQuizzModel`, discriminateur `"CINQETAGES"`, `themes` en `EmbeddedThemeSchema` ;
  - `server/function/quizzManager.ts` : `createCinqEtagesQuizz` / `updateCinqEtagesQuizzObj` refusent via `cinqEtagesQuizzError` (`{ success: false, message }`), et `getCinqEtagesQuizz(id)` est calqué sur `getPickAndBanQuizz` ;
  - `server/function/publicationCascade.ts`, `server/function/publicationStatus.ts` (commentaire), `server/Collection/theme.ts` (commentaires) ;
  - `client/src/component/Card/EntityCard/QuizzCard.tsx` : `CINQETAGES: "Cinq Étages"`.
- Create : `server/scripts/migrateBigBucket.ts`, plus le script `migrate:bigbucket` dans `server/package.json`.
- Test : `server/scripts/migrateBigBucket.test.ts`.

**Interfaces :**
- Consumes : `cinqEtagesQuizzError` (tâche 1).
- Produces :
  - `quizzManager.getCinqEtagesQuizz(id: number): Promise<any | null>` ;
  - `convertBigBucket(doc): { mode: "CINQETAGES"; themes }`, qui garde les thèmes tels quels et retire `width`/`height`.

- [ ] **Step 1 : écrire les tests.**
  - `convertBigBucket({ mode: "BIGBUCKET", themes: [t], width: 3, height: 5 })` renvoie `{ mode: "CINQETAGES", themes: [t] }`.
  - Un doc déjà `CINQETAGES` est renvoyé inchangé (idempotence).
- [ ] **Step 2 :** lancer les tests → FAIL.
- [ ] **Step 3 : implémenter les renommages et la migration.**
  - La migration met à jour, en base, `{ mode: "BIGBUCKET" }` → `$set { mode: "CINQETAGES", __t: "CINQETAGES" }` et `$unset { width, height }`, puis affiche le nombre de documents modifiés.
  - **Jamais de suppression.** Elle refuse de tourner sans `MONGO_URI`.
  - `grep -rn "BIGBUCKET\|BigBucket" server client/src shared-types` ne doit plus rien renvoyer hors migration.
- [ ] **Step 4 : vérifier.** Tests de migration PASS, `npm run typecheck` OK, suite serveur complète verte.
- [ ] **Step 5 :** commit `refactor(cinq-etages): le quizz Big Bucket devient Cinq Étages`.

### Task 3: Tirage du plateau généré

**Files:**
- Create : `server/function/cinqEtagesBoard.ts`.
- Test : `server/function/cinqEtagesBoard.test.ts`.

**Interfaces :**
- Consumes : `rungForLevel` (tâche 1).
- Produces :
  - `CINQ_ETAGES_MODES = ["QCM","VF","FREE","DCC","INTRUS"]` ;
  - `drawCinqEtagesBoard(opts: { themes: number; wantedTagIds?: number[]; blockedTagIds: number[] }, deps: { candidates(): Promise<{ tagId: number; title: string; questions: { question_id: number; level: number }[] }[]>; random?: () => number }): Promise<{ ok: true; themes: CinqEtagesTheme[] } | { ok: false; error: string }>` ;
  - `mongoCandidates(wanted, blocked)`, la version Mongo de `deps.candidates`. Elle agrège les questions `status: "approved"` de `CINQ_ETAGES_MODES`, `$unwind` par tag, filtre les tags voulus et exclus, garde les tags d'au moins 5 questions et joint le nom du tag.

- [ ] **Step 1 : écrire les tests** avec de faux candidats et un `random` déterministe.
  - 4 tags demandés parmi 6 candidats : 4 thèmes de 5 ids.
  - Les niveaux d'un même thème sont croissants.
  - La tranche 9-10 vide avec une question de niveau 8 disponible : celle-ci occupe le barreau 4.
  - Une question tirée n'apparaît jamais deux fois sur le plateau, même si elle porte deux tags.
  - 2 candidats pour 4 thèmes demandés : `{ ok: false, error: "Pas assez de thèmes pour ce plateau." }`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : implémenter.**
  1. Mélanger les candidats et en garder `themes`. Si l'un d'eux n'a plus 5 questions inutilisées, passer au candidat suivant.
  2. Pour chaque barreau, prendre au hasard une question de sa tranche ; à défaut, la question inutilisée au niveau le plus proche.
  3. Trier les 5 questions par niveau.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(cinq-etages): tirage d'un plateau par tags et niveaux`.

### Task 4: Moteur de partie

**Files:**
- Create : `server/Class/CinqEtages/CinqEtagesGame.ts`.
- Test : `server/Class/CinqEtages/CinqEtagesGame.test.ts`, avec de faux minuteurs et un faux `io`, sur le modèle de `PhareOuestGame.test.ts`.

**Interfaces :**
- Consumes : tâche 1.
- Produces : `new CinqEtagesGame(roomId, io, { themes: CinqEtagesTheme[]; settings; hasReferee: boolean }, deps: { getQuestions(ids: number[]): Promise<any[]>; isConnected(name: string): boolean })`. Méthodes et classement :
  - `start(order: string[])` ;
  - `pick(username, cell: number)` ;
  - `answer(username, given)` ;
  - `overrideAnswer(username, correct)` ;
  - `sendStateTo(username)`, `sendPublicStateTo(socketId)` ;
  - classement `{ rank, name, score }`, trié par score, ex æquo au même rang.

- [ ] **Step 1 : écrire les tests.**
  - `start` émet un `state` en phase `pick`, avec `turn` = 1ᵉʳ joueur.
  - Un `pick` d'un autre joueur est ignoré. Un `pick` sur un barreau joué, un index hors plateau ou un nombre non entier aussi.
  - Un `pick` valide émet `question` (sans la réponse) et passe en phase `question`.
  - Un DCC au barreau 0 (réglage `AUTO`) part avec `forcedDccMode: "CARRE"`, au barreau 4 avec `"CASH"` ; une réponse envoyée en Duo est ramenée au mode forcé (`enforceDccMode`).
  - Une bonne réponse au barreau 4 donne +5. Une mauvaise réponse avec `penalty` donne −5, sans `penalty` 0. Les réponses des autres joueurs sont ignorées.
  - Une réponse dans la marge `ANSWER_GRACE_MS` après la fin du chrono est acceptée.
  - Après `CINQ_ETAGES_PICK_MS` sans choix, c'est `autoPick` qui choisit.
  - Le tour d'un joueur déconnecté est sauté, et aucun barreau n'est consommé.
  - Si tout le monde est déconnecté, la partie émet `finished`.
  - Après le résultat, le passage à la suite (ou `finished` si `isOver`) attend `CINQ_ETAGES_REVEAL_MS`.
  - 2 joueurs et 1 thème : 5 barreaux, 4 tours joués, puis `finished` (il reste 1 barreau pour 2 joueurs).
  - `overrideAnswer` corrige une réponse libre pendant la pause : le score est ajusté et un nouveau `result` part. Il est ignoré hors pause ou sur un QCM.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : implémenter.**
  - Le moteur charge les questions par `getQuestions` au `start`.
  - Une question INTRUS est servie en QCM, avec `resolveIntrusAsQcm` comme dans `_Thread.buildQuestionDrawer` (clé `${roomId}:${id}:intrusAsQcm`).
  - Correction par `verify` après `enforceDccMode`, diffusion par `sanitizeQuestionForBroadcast` / `revealQuestionForBroadcast`, avec `forcedType: dccForcedType(settings.dcc, rung)` dans le contexte.
  - La phase de question passe `ANSWER_GRACE_MS` à `startPhaseTimer`.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit `feat(cinq-etages): moteur de partie`.

### Task 5: Branchement au Thread, au socket et aux émissions

**Files:**
- Modify : `server/Class/Thread/_Thread.ts`, `server/GameFunction/ThreadFunction.ts`, `shared-types/emission.ts` (`EMISSION_STEP_EDITOR_MODES` gagne `"CINQETAGES"`).
- Test : `server/Class/Thread/_Thread.test.ts`.

**Interfaces :**
- Consumes : tâches 2, 3 et 4.
- Produces :
  - Les événements socket `cinqetages:pick` (→ `room.gridPick(room_id, username, cell)`) et `cinqetages:answer` (→ `room.gridAnswer`).
  - L'étape `CINQETAGES` lit `step.quizz` (quizz de la bibliothèque), ou, sans quizz, les tags `cinqEtagesWantedTags`/`cinqEtagesBlockedTags`.

- [ ] **Step 1 : écrire les tests.**
  - Avec un quizz introuvable, `preflightError` renvoie « quizz Cinq Étages introuvable… » (entrée `STEP_QUIZZ.CINQETAGES`, libellé `"quizz Cinq Étages"`).
  - Une étape sans quizz dont le tirage échoue renvoie « Pas assez de thèmes pour ce plateau. ».
  - Une étape valide démarre le moteur : `cinqetages:state` est émis.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : implémenter.**
  - Ajouter dans `_Thread.ts` :
    - le champ `cinqEtages` et `case "CINQETAGES"` → `startCinqEtages` ;
    - dans `preflightError`, le tirage du plateau généré, stocké dans `this.cinqEtagesDraw` comme `masqueMotDraw` ;
    - les appels du moteur dans `dispose`, `pick`, `answer`, `refereeOverride`, `sendStateTo` et `sendPublicStateTo` ;
    - `isConnected: (n) => this.players[n]?.connected !== false` ;
    - l'ordre de passage `this.stepRunner.playingPlayerNames()`.
  - `cinqEtagesThemes` ne sert qu'au tirage. Avec un quizz, on prend ses thèmes.
- [ ] **Step 4 : vérifier.** Fichier PASS, puis la suite serveur complète et `npm run typecheck`.
- [ ] **Step 5 :** commit `feat(cinq-etages): étape branchée au salon et aux émissions`.

### Task 6: Éditeur de quizz Cinq Étages (client)

**Files:**
- Create : `client/src/pages/QuizzForm/CinqEtagesQuizzCreation.tsx`, sur le modèle de `PickBanQuizzCreation.tsx`. Chaque thème a 5 emplacements numérotés 1 à 5 points, de bas en haut. Sans réglages de draft.
- Create : `client/src/component/GameUI/modes/CinqEtages.svg`, une échelle à 5 barreaux dans le style des autres illustrations (sans `id`).
- Modify :
  - `client/src/routes.ts` : `QUIZZ_MODE_SLUG.CINQETAGES = "cinq-etages"` ;
  - `client/src/main.tsx` : entrée dans `QUIZZ_PAGES` ;
  - `client/src/component/QuizzModeNav/QuizzModeNav.tsx` : tuile « Cinq Étages, Choisis ta marche : 1 à 5 points selon la difficulté. » ;
  - `client/src/tools/props/Props.ts` et `client/src/pages/Profil/Profil.tsx` : libellés.

**Interfaces :**
- Consumes : `cinqEtagesQuizzError` (tâche 1), routes `/quizz/create|update` existantes.
- Produces : la page `ROUTES.quizzNew("CINQETAGES")`.

- [ ] **Step 1 :** implémenter. Le bouton Enregistrer et `Ctrl+S` affichent l'erreur de `cinqEtagesQuizzError` dans un toast, sans envoyer la requête.
- [ ] **Step 2 : vérifier.** `npx tsc -b` OK, `npm run lint` sans erreur nouvelle sur les fichiers touchés, puis, dans le navigateur, création d'un quizz de 2 thèmes et rechargement de sa page de modification.
- [ ] **Step 3 :** commit `feat(cinq-etages): éditeur de quizz`.

### Task 7: Salon, émission, règles, résultats (client)

**Files:**
- Modify :
  - `client/src/component/CreateRoom/CreateRoom.tsx` : 9ᵉ carte `CinqEtages` (accent `#0ea5e9`, touche 9). `Segmented` « Au hasard / Un de mes quizz », Steppers thèmes et secondes, interrupteur Pénalité, `Segmented` « DCC servi en : Selon la marche / Carré / Cash », tags. L'émission passe par `cinqEtagesEmission` ;
  - `client/src/component/StepForm/StepForm.tsx` : `{ value: "CINQETAGES", label: "Cinq Étages" }`, quizz du même type ou tags ;
  - `client/src/component/Host/hostLines.ts` : `RULES_SECTION.CINQETAGES = "regles_cinq_etages"` et `MODE_LABEL` ;
  - `client/src/component/Host/repliques.txt` : la section, après l'en-tête ;
  - `client/src/fx/outcomes.ts` : `fromCinqEtages` (un seul `Outcome` par résultat : celui du joueur qui a répondu).
- Test : aucun test client automatisé. Vérification manuelle à la tâche 9.

**Interfaces :**
- Consumes : `cinqEtagesEmission`, `CINQ_ETAGES_EVENTS` (tâche 1).

- [ ] **Step 1 :** implémenter.
- [ ] **Step 2 : vérifier.** `npx tsc -b` OK, pas de lint nouveau. Dans la console du navigateur, `hasRules("CINQETAGES") === true` (import de `hostLines.ts`).
- [ ] **Step 3 :** commit `feat(cinq-etages): carte de salon, étape d'émission et règles`.

### Task 8: Plateau d'échelles (client)

**Files:**
- Create : `client/src/component/CinqEtages/CinqEtagesBoard.tsx`, `CinqEtagesLadders.tsx`, `CinqEtages.css` (préfixe `ce`).
- Modify : `client/src/pages/Game/RoomPage/Room.tsx` (montage si `mode === "CINQETAGES"`), `client/src/pages/Show/ShowPage.tsx`, `client/src/fx/GlobalShortcuts.tsx` (aide).

**Interfaces :**
- Consumes : `CinqEtagesState`, `CinqEtagesQuestion`, `CinqEtagesResult`, `CINQ_ETAGES_ACTIONS` (tâche 1).

- [ ] **Step 1 : implémenter le plateau.**
  - `CinqEtagesLadders` : une échelle en bois par thème, en JSX. Montants bruns, barreaux légèrement inclinés (inclinaison stable, dérivée de l'index), à la couleur du thème avec leur valeur. Nom du thème dessous. Barreau joué : gris.
  - Pendant le tour du joueur, les barreaux libres sont des boutons. Clavier : `←`/`→` pour choisir le thème, `1`–`5` pour le barreau.
  - `GameHud` (chrono), bandeau `gTurn` « À X de choisir un barreau », scores en pastilles avec `PlayerAvatar`.
  - Phase question : `AnswerCard` pour le joueur dont c'est le tour, la question en lecture seule pour les autres.
  - Animation, en `transform`/`opacity` uniquement : l'avatar grimpe jusqu'au barreau (environ 700 ms) avant l'affichage de la question ; petit saut en cas de réussite, glissade en bas sinon.
  - `ResultReveal` pour l'arbitre.
- [ ] **Step 2 : vérifier.** `npx tsc -b`, `npm run build`, pas de lint nouveau.
- [ ] **Step 3 :** commit `feat(cinq-etages): plateau d'échelles`.

### Task 9: Partie réelle et documentation

- [ ] **Step 1 : partie réelle en local.**
  - Playwright côté créateur, plus un bot socket qui choisit le premier barreau libre et répond faux.
  - Vérifier :
    - l'animateur et les règles ;
    - le choix au clic et au clavier ;
    - le choix automatique à 15 s ;
    - les points et la pénalité ;
    - les barreaux grisés ;
    - la fin et le podium.
  - Tester les deux sources (quizz créé à la tâche 6 et plateau au hasard).
- [ ] **Step 2 : documentation.** Section « Cinq Étages » dans CLAUDE.md (règles, fichiers, migration `npm run migrate:bigbucket` à lancer en prod) et mode dans le README.
- [ ] **Step 3 : vérification finale.** Suite serveur, `npm run typecheck` et build client.
- [ ] **Step 4 :** commit `docs(cinq-etages): mode Cinq Étages dans CLAUDE.md`.
