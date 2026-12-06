# Masque-mot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jeu coopératif à deux entre amis : l'émetteur masque les mots d'une question courte, le devineur tape la réponse avec les mots restés visibles.

**Architecture:** Une étape d'émission `MASQUEMOT` jouée par le moteur existant (`_Thread`) via une nouvelle classe `MasqueMotGame` (sur `PhaseTimerEngine`), dans un salon ordinaire à 2 places créé depuis la page Duo. Les règles pures (découpage, barème, correction, réglages, garde-fous) vivent dans `shared-types/masqueMot.ts` et `server/function/masqueMotRules.ts`. Le masquage reste sur le client de l'émetteur jusqu'à « Afficher la question ».

**Tech Stack:** Express + Socket.io + Mongoose (serveur, vitest), React 18 + MUI 6 + framer-motion (client).

**Spec:** `docs/superpowers/specs/2026-12-05-masque-mot-design.md`

## Global Constraints

- Code, commentaires, commits et UI en français ; commits `type(portée): message`.
- Routes dans `client/src/routes.ts`, toasts via `fx/toast`, icônes par chemin (`@mui/icons-material/X`), tout raccourci ajouté à l'aide `?` (`GlobalShortcuts.tsx`).
- Kit `component/GameUI` (`GameHud`, `GameWaiting`, `PlayerTag`) ; `framer-motion` hors du chunk principal ; n'animer que `transform`/`opacity`.
- Le serveur est la seule source de vérité : réponses, temps, points.
- Le devineur ne reçoit jamais la question entière ni la réponse avant le résultat ; l'émetteur ne reçoit la réponse qu'après avoir envoyé la question.
- Points : bonne réponse = `100 − 10 × (mots affichés)`, mauvaise = 0.
- 10 cases ; questions de 10 mots au plus ; Vrai/Faux exclus ; pas de répétition.
- Réglages : manches 2–20 (10 par défaut) ; temps émetteur `null` | 30 000 | 60 000 | 90 000 ms ; temps devineur `null` | 15 000 | 30 000 | 60 000 ms (`null` = sans limite, par défaut) ; thème masqué par défaut.
- L'étape `MASQUEMOT` n'existe que dans un salon de 2 places à étape unique ; refusée dans les émissions enregistrées.
- Tests serveur : `cd server && PORT=3999 npx vitest run <fichier>` ; suite : `PORT=3999 npm test`.

## Review Focus

1. Reconnexion d'un joueur en pleine manche : il retrouve l'état **de son rôle**, et le devineur ne reçoit jamais les mots pendant le masquage (test Task 3).
2. `reveal` reçu avec des index hors bornes, en double, non entiers ou pas un tableau : on garde les index valides parmi les vrais mots, sans planter (test Task 3).
3. Action du mauvais joueur ou au mauvais moment (le devineur envoie `reveal`, l'émetteur envoie `answer`, double réponse, réponse pendant `reveal`) : ignorée (test Task 3).
4. Partenaire parti pendant une phase « sans limite » : pause, puis arrêt après 30 s ; retour avant 30 s : la manche reprend avec son temps restant (test Task 3).
5. Questions à ponctuation isolée (`?`, `« »`, `:`), espaces multiples, DCC sans réponse cash : découpage et correction corrects (tests Task 1).

---

### Task 1: Contrat et règles pures

**Files:**
- Create: `shared-types/masqueMot.ts` (exporté depuis `shared-types/index.ts`)
- Create: `server/function/masqueMotRules.ts`
- Test: `server/function/masqueMotRules.test.ts`

**Interfaces:**
- Produces (dans `shared-types/masqueMot.ts`) :
  - `MASQUE_MOT_SLOTS = 10`, `MASQUE_MOT_ABSENT_MS = 30_000`, `MASQUE_MOT_MASK_OPTIONS = [null, 30000, 60000, 90000]`, `MASQUE_MOT_GUESS_OPTIONS = [null, 15000, 30000, 60000]`, `MASQUE_MOT_ROUNDS = { min: 2, max: 20, default: 10 }`.
  - `interface MasqueMotSettings { rounds: number; maskMs: number | null; guessMs: number | null; showTheme: boolean }` et `DEFAULT_MASQUE_MOT_SETTINGS` (10, null, null, false).
  - `sanitizeMasqueMotSettings(raw: unknown): MasqueMotSettings` (valeur hors liste → défaut ; manches bornées et tronquées).
  - `splitQuestionWords(title: string): string[]` : découpe par espaces ; un jeton sans lettre ni chiffre (`?`, `!`, `:`, `«`, `»`, `…`) est collé au mot précédent (au suivant s'il est en tête).
  - `masqueMotEmission(settings: MasqueMotSettings)` : émission d'une étape `{ title: "Masque-mot", name: "Masque-mot", mode: "MASQUEMOT", masqueMotRounds, masqueMotMaskMs, masqueMotGuessMs, masqueMotShowTheme, inputCount: 2, outputCount: 2 }`, `numberOfStep: 1`, `options: { hostModeEnabled: false }`.
  - `emissionHasMasqueMot(steps: unknown): boolean` ; `masqueMotRoomError(emission: unknown, maxPlayers: number): string | null` → `"Le Masque-mot se joue dans son propre salon, à deux."` si une étape `MASQUEMOT` est présente et que (plus d'une étape ou `maxPlayers !== 2`) ; sinon `null`.
  - Types d'échange : `MasqueMotPhase = "waiting" | "masking" | "guessing" | "reveal" | "finished"` ; `MasqueMotState { phase, round, total, emitter, guesser, score, paused, remainingMs?, theme: string | null }` ; `MasqueMotMasking { round, total, words: string[], theme }` (émetteur seul) ; `MasqueMotRevealed { slots: (string | null)[]; answer?: string }` (10 cases ; `answer` seulement chez l'émetteur) ; `MasqueMotResult { round, total, emitter, guesser, words, visible: number[], correctAnswer, given, correct, points, score }` ; `MasqueMotFinished { score, rounds: MasqueMotResult[] }` ; `MasqueMotAborted { message }`.
  - `MASQUE_MOT_EVENTS = { state: "masquemot:state", masking: "masquemot:masking", revealed: "masquemot:revealed", result: "masquemot:result", finished: "masquemot:finished", aborted: "masquemot:aborted", error: "masquemot:error" }`, `MASQUE_MOT_ACTIONS = { reveal: "masquemot:reveal", answer: "masquemot:answer", next: "masquemot:next" }`.
- Produces (dans `server/function/masqueMotRules.ts`) :
  - `masqueMotPoints(shown: number, correct: boolean): number`.
  - `acceptedAnswers(question): string[]` : QCM → `[choices["ans"+answer]]` ; FREE → `answers` ; DCC → `[...cash, carre["ans"+answer]]` ; vides retirées.
  - `isMasqueMotCorrect(question, typed: unknown): boolean` via `normalizeText` (`GameFunction/threadHelper`), chaîne vide = faux.

- [ ] **Step 1: Write the failing tests** (`masqueMotRules.test.ts`)

```ts
expect(splitQuestionWords("Combien y a-t-il de tortues ninja ?")).toEqual(["Combien", "y", "a-t-il", "de", "tortues", "ninja ?"]);
expect(splitQuestionWords("  « Titanic »   sort  en ? ")).toEqual(["« Titanic »", "sort", "en ?"]);
expect(masqueMotPoints(3, true)).toBe(70); expect(masqueMotPoints(0, true)).toBe(100); expect(masqueMotPoints(2, false)).toBe(0);
expect(isMasqueMotCorrect({ mode: "QCM", choices: { ans1: "Pixar", ans2: "a", ans3: "b", ans4: "c" }, answer: 1 }, "  pixar ")).toBe(true);
expect(isMasqueMotCorrect({ mode: "DCC", carre: { ans1: "x", ans2: "Rouille", ans3: "y", ans4: "z" }, answer: 2, cash: [] }, "rouillé")).toBe(true);
expect(isMasqueMotCorrect({ mode: "FREE", answers: ["Quatre", "4"] }, "")).toBe(false);
expect(sanitizeMasqueMotSettings({ rounds: 99, maskMs: 12345, guessMs: 30000, showTheme: "oui" })).toEqual({ rounds: 20, maskMs: null, guessMs: 30000, showTheme: false });
expect(masqueMotRoomError(masqueMotEmission(DEFAULT_MASQUE_MOT_SETTINGS), 2)).toBeNull();
expect(masqueMotRoomError(masqueMotEmission(DEFAULT_MASQUE_MOT_SETTINGS), 3)).toBe("Le Masque-mot se joue dans son propre salon, à deux.");
expect(emissionHasMasqueMot([{ mode: "LIST" }, { mode: "MASQUEMOT" }])).toBe(true);
```

- [ ] **Step 2: Run** `PORT=3999 npx vitest run function/masqueMotRules.test.ts` — Expected: FAIL (modules absents).
- [ ] **Step 3: Implement** les deux fichiers selon Interfaces.
- [ ] **Step 4: Run** le même test — Expected: PASS.
- [ ] **Step 5: Commit** `feat(masque-mot): contrat, découpage, barème et garde-fous`

### Task 2: Tirage des questions

**Files:**
- Create: `server/function/masqueMotQuestions.ts`
- Test: `server/function/masqueMotQuestions.test.ts`

**Interfaces:**
- Consumes: `splitQuestionWords`, `MASQUE_MOT_SLOTS` (Task 1).
- Produces: `interface MasqueMotRound { question: any; words: string[]; theme: string | null }` ; `drawMasqueMotRounds(count: number): Promise<MasqueMotRound[] | null>` : questions `status: "approved"`, `mode ∈ {QCM, FREE, DCC}`, `splitQuestionWords(title).length` entre 1 et 10, mélangées, `count` distinctes ; `null` s'il y en a moins que `count`. `theme` = nom du premier tag via `tagManager.getNameMapForIds`, `null` sans tag.

Approche : `QuestionModel.find(filtre).lean()` puis filtre et mélange en JS, avec le commentaire `// shortcut: charge toutes les questions éligibles en mémoire, à passer en $sample + filtre Mongo au-delà de quelques milliers de questions`.

- [ ] **Step 1: Write the failing tests** (modèle et tagManager mockés avec `vi.mock`, comme `challengeManager.test.ts`)

```ts
it("ne garde que les questions de 10 mots au plus, sans doublon", async () => { /* 3 courtes + 1 de 11 mots → drawMasqueMotRounds(3) renvoie les 3 courtes, ids distincts */ });
it("filtre sur approved et QCM/FREE/DCC", async () => { /* expect(find).toHaveBeenCalledWith(expect.objectContaining({ status: "approved", mode: { $in: ["QCM", "FREE", "DCC"] } })) */ });
it("renvoie null s'il n'y a pas assez de questions", async () => { /* 2 éligibles, count 3 → null */ });
it("thème = nom du premier tag", async () => { /* tags [7, 9], map {7:"Cinéma"} → theme "Cinéma" ; sans tags → null */ });
```

- [ ] **Step 2: Run** `PORT=3999 npx vitest run function/masqueMotQuestions.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `drawMasqueMotRounds`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(masque-mot): tirage des questions courtes`

### Task 3: Moteur `MasqueMotGame`

**Files:**
- Create: `server/Class/MasqueMot/MasqueMotGame.ts`
- Test: `server/Class/MasqueMot/MasqueMotGame.test.ts`

**Interfaces:**
- Consumes: Task 1 (types, événements, `masqueMotPoints`, `isMasqueMotCorrect`, `acceptedAnswers`), Task 2 (`MasqueMotRound`).
- Produces: `class MasqueMotGame extends PhaseTimerEngine<MasqueMotPhase, { rank: number; name: string; score: number }>` :
  - `constructor(roomId: string, io: Server, settings: MasqueMotSettings, rounds: MasqueMotRound[])` ;
  - `start(players: [string, string]): void` (le premier est émetteur à la manche 1, puis alternance) ;
  - `reveal(username: string, visible: unknown): void` ; `answer(username: string, given: unknown): void` ; `next(username: string): void` ;
  - `setPresence(username: string, present: boolean): void` ; `sendStateTo(username: string): void` ; `dispose()`.
  - Fin : `finishWith([{ rank: 1, name: a, score }, { rank: 1, name: b, score }])` après `finished`.

Comportement :
- Début de manche : `state` à la salle (`theme` seulement si `showTheme`), `masking` à l'émetteur seul (via `emitTo`). Si `maskMs`, minuteur `maskMs + ANSWER_GRACE_MS + 2000` ; à l'expiration sans `reveal`, tous les vrais mots sont visibles (le client de l'émetteur envoie lui-même `reveal` à 0 s ; ce filet couvre un émetteur hors ligne).
- `reveal` : émetteur seul, phase `masking`. Index gardés = entiers distincts dans `[0, words.length)`. `revealed` au devineur (10 cases, `null` pour masqué ou vide), à l'émetteur avec `answer` = `acceptedAnswers(q)[0]`. Phase `guessing` ; si `guessMs`, `startPhaseTimer(guessMs, …, ANSWER_GRACE_MS)` → réponse vide.
- `answer` : devineur seul, phase `guessing`, une fois. `result` à la salle, phase `reveal`, **sans minuteur** : le premier des deux joueurs qui envoie `next` (phase `reveal` seulement) lance la manche suivante, ou `finished` après la dernière (décision d'Arthur).
- `sendStateTo` : `state` à tous ; plus `masking` si c'est l'émetteur en phase `masking` ; `revealed` (avec `answer` pour l'émetteur) en phase `guessing`.
- `setPresence(name, false)` pendant la partie : `paused = true`, minuteur de phase suspendu (temps restant gardé), `state` diffusé, minuteur d'abandon `MASQUE_MOT_ABSENT_MS` → `aborted { message: "<nom> est parti : partie arrêtée." }` puis `finishWith` avec le score courant. `setPresence(name, true)` : annule l'abandon, relance le minuteur suspendu avec son temps restant, `paused = false`.

- [ ] **Step 1: Write the failing tests** (faux `io` qui enregistre `to(id).emit`, `vi.useFakeTimers()`, résolveur `{ A: "sA", B: "sB" }`, deux manches : « Combien y a-t-il de tortues ninja ? » (FREE, `["4","quatre"]`) puis une QCM)

```ts
it("l'émetteur reçoit les mots, le devineur non");          // masking vers sA seulement, aucun événement vers sB ne contient "tortues"
it("reveal : seules les cases visibles partent chez le devineur, les cases vides sont masquées"); // reveal("A",[0,4,4,99,-1,1.5,"x"]) → slots = ["Combien",null,null,null,"tortues",null×5]
it("l'émetteur reçoit la réponse seulement après reveal");  // aucun payload vers sA ne contient "quatre" avant reveal ; après, answer === "4"
it("bonne réponse : 100 − 10 × mots affichés");             // 2 mots visibles, answer("B","Quatre") → result.points 80, score 80
it("actions hors rôle ou hors phase ignorées");              // reveal("B",…), answer("A",…), double answer, answer en phase reveal → aucun effet
it("la manche suivante attend un clic de l'un des deux");    // +60000 ms sans next → toujours reveal ; next("B") → round 2, emitter "B", masking vers sB ; un 2e next ignoré
it("temps du devineur écoulé : réponse vide, 0 point");       // guessMs 15000 → avance de 15600 → result.correct false, given ""
it("temps de l'émetteur écoulé : tous les mots visibles");    // maskMs 30000 sans reveal → avance 32600 → revealed vers sB avec les 6 mots
it("reconnexion : état du rôle seulement");                   // sendStateTo("B") en masking → state seul ; sendStateTo("A") → state + masking
it("partenaire parti : pause puis arrêt après 30 s");         // setPresence("B",false) → state.paused ; +30000 → aborted puis finishWith appelé
it("retour avant 30 s : reprise avec le temps restant");      // guessMs 15000, +5000, absent, +20000, présent, +10600 → result (réponse vide)
it("fin : finished puis finishWith avec le même score pour les deux");
```

- [ ] **Step 2: Run** `PORT=3999 npx vitest run Class/MasqueMot/MasqueMotGame.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `MasqueMotGame`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(masque-mot): moteur de partie à rôles alternés`

### Task 4: Branchement serveur et garde-fous

**Files:**
- Modify: `server/Class/Thread/_Thread.ts` (champ `masqueMot`, `case "MASQUEMOT"`, `startMasqueMot`, `preflightError`, `sendStateTo`, `disposeGames`, `answer`, nouvelles `masqueMotReveal(username, visible)`, `masqueMotNext(username)` et `masqueMotPresence(username, present)`)
- Modify: `server/GameFunction/ThreadFunction.ts` (handlers `MASQUE_MOT_ACTIONS.next` → `room.masqueMotNext`, `MASQUE_MOT_ACTIONS.reveal` → `room.masqueMotReveal`, `MASQUE_MOT_ACTIONS.answer` → passthrough `room.gridAnswer` comme Points)
- Modify: `server/GameFunction/room.ts` (`masqueMotReveal`, `masqueMotNext` ; garde `masqueMotRoomError(data.emission, max)` dans `create` avant le `new Room` ; `room.getThread().masqueMotPresence(name, false|true)` à côté de chaque `room.duel?.playerLeft` / `playerBack`)
- Modify: `server/routes/emissionRoutes.ts` (`/create` et `/update` : `HttpError(400, "Le Masque-mot ne peut pas faire partie d'une émission.")` si `emissionHasMasqueMot(steps)`)
- Test: `server/GameFunction/room.test.ts`, `server/Class/Thread/_Thread.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- `startMasqueMot(step)` : `sanitizeMasqueMotSettings({ rounds: step.masqueMotRounds, maskMs: step.masqueMotMaskMs, guessMs: step.masqueMotGuessMs, showTheme: step.masqueMotShowTheme })`, rounds tirés pendant `preflightError` (champ `masqueMotDraw`, comme `jokerDraw`), joueurs `[chef, autre]` (chef = `players[n].role === "creator"`, sinon le premier de `playingPlayerNames()`).
- `preflightError` pour `MASQUEMOT` : `playingPlayerNames().length !== 2` → `"Le Masque-mot se joue à deux exactement."` ; `drawMasqueMotRounds(rounds)` nul → `"Pas assez de questions courtes pour ${rounds} manches."`.

- [ ] **Step 1: Write the failing tests**
  - `room.test.ts` : `create` avec `masqueMotEmission(DEFAULT_MASQUE_MOT_SETTINGS)` et `numberOfParticipantMax: 5` → `roomCreated { success: false, message: "Le Masque-mot se joue dans son propre salon, à deux." }` ; avec 2 → `success: true`.
  - `_Thread.test.ts` : étape `MASQUEMOT` avec 3 joueurs → `emission:error` `"Le Masque-mot se joue à deux exactement."` ; avec 2 joueurs et `drawMasqueMotRounds` mocké à `null` → `"Pas assez de questions courtes pour 10 manches."`.
- [ ] **Step 2: Run** `PORT=3999 npx vitest run GameFunction/room.test.ts Class/Thread/_Thread.test.ts` — Expected: FAIL sur les nouveaux tests.
- [ ] **Step 3: Implement** le branchement listé dans Files.
- [ ] **Step 4: Run** les mêmes tests puis `npm run typecheck` — Expected: PASS, 0 erreur.
- [ ] **Step 5: Commit** `feat(masque-mot): étape branchée au moteur, réservée à son salon`

### Task 5: Client — réglages, plateau, effets, règles

**Files:**
- Modify: `client/src/routes.ts` (`playMasqueMot: "/jouer/duo/masque-mot"`), `client/src/PlayRoutes.tsx`
- Create: `client/src/pages/Game/Duo/MasqueMotSetup.tsx` (réglages `Stepper`/`Segmented` de `CreateRoom`, bouton « Créer le salon » qui émet `createRoom` comme `DuelSetup` pour un ami : `name: "Masque-mot"`, `numberOfParticipantMax: 2`, `emission: masqueMotEmission(settings)`)
- Modify: `client/src/pages/Game/Duo/DuoPage.tsx` (carte active, bouton « Jouer avec un ami » → `ROUTES.playMasqueMot`, plus de « Bientôt »)
- Create: `client/src/component/MasqueMot/MasqueMotBoard.tsx`, `MasqueMot.css` (préfixe `mm`)
- Modify: `client/src/pages/Game/RoomPage/Room.tsx` (`mode === "MASQUEMOT"` → `<MasqueMotBoard socket username />`)
- Modify: `client/src/fx/outcomes.ts` (`MASQUE_MOT_EVENTS.result` → deux `Outcome` identiques, émetteur et devineur, `points` de la manche)
- Modify: `client/src/component/Host/hostLines.ts` (`RULES_SECTION.MASQUEMOT = "regles_masque_mot"`, `MODE_LABEL.MASQUEMOT = "Masque-mot"`), `client/src/component/Host/repliques.txt` (section `[regles_masque_mot]`, 4 à 6 répliques qui expliquent : l'un masque, l'autre devine en tapant, moins de mots = plus de points, les rôles s'inversent)
- Modify: `client/src/fx/GlobalShortcuts.tsx` (aide : « Masque-mot : masquer un mot » `1`–`0`, « Masque-mot : afficher la question / valider / manche suivante » `Entrée`)

**Interfaces:**
- Consumes: Task 1 (types, événements, `masqueMotEmission`, `DEFAULT_MASQUE_MOT_SETTINGS`, options).
- Plateau :
  - `GameHud` (phase, manche `round/total`, `CountdownBadge` si temps limité, `countdownSound` pour qui doit agir, thème en `gChip` si fourni, pastille « En pause » si `paused`).
  - **Émetteur, `masking`** : 10 cases ; rectangle au-dessus de chaque mot, clic sur le mot ou le rectangle → le rectangle descend et le couvre (`transform`) ; cases vides toujours couvertes et non cliquables ; touches `1`–`9`, `0` ; « Afficher la question » / `Entrée` → `MASQUE_MOT_ACTIONS.reveal { visible }` ; à 0 s du compte à rebours, envoi automatique.
  - **Devineur, `masking`** : 10 rectangles qui montent et descendent au hasard (minuteur client, sans lien avec l'émetteur), « <émetteur> prépare la question… ».
  - **`guessing`** : devineur, cases visibles + champ autofocus, `Entrée` → `MASQUE_MOT_ACTIONS.answer { answer }`, verrouillé après envoi ; émetteur, `GameWaiting` avec ses cases visibles et la réponse.
  - **`reveal`** : question entière (mots masqués surlignés), bonne réponse en grand, réponse tapée, points de la manche, total, et bouton **« Manche suivante »** (`Entrée`) chez les deux joueurs → `MASQUE_MOT_ACTIONS.next` (« Voir le résultat final » après la dernière manche).
  - **`finished`** : total du duo, récap des manches ; `aborted` : message, puis même retour au salon que la fin d'émission.
- Dans le tableau de tous les modes, la création de salon (`CreateRoom`) et l'éditeur d'émission (`EMISSION_STEP_EDITOR_MODES`) ne reçoivent **pas** `MASQUEMOT`.

- [ ] **Step 1: Implement** les fichiers ci-dessus.
- [ ] **Step 2: Run** `cd client && npx tsc -b && npx eslint src/component/MasqueMot src/pages/Game/Duo src/fx/outcomes.ts` — Expected: aucune erreur.
- [ ] **Step 3: Vérifier à la main** avec deux navigateurs (compte + invité) : Duo → Masque-mot → réglages (2 manches, devineur 15 s, thème affiché) → salon → l'invité rejoint par le lien → Commencer → règles → manche 1 : chez le devineur les rectangles ne suivent pas ceux de l'émetteur, et le panneau réseau ne montre aucun mot ; Afficher → mots visibles, réponse côté émetteur ; réponse juste → points ; « Manche suivante » cliqué par un seul joueur → manche 2, rôles inversés ; temps écoulé → 0 ; fin → total ; fermer un onglet en jeu → pause puis arrêt au bout de 30 s.
- [ ] **Step 4: Commit** `feat(client): Masque-mot, réglages et plateau`

### Task 6: Documentation et vérifications finales

**Files:**
- Modify: `CLAUDE.md` (section « Masque-mot (branche `feat/masque-mot`) » : étape réservée, masquage local, événements, barème, réglages, pause/arrêt) ; `docs/superpowers/idees/2026-12-03-prochaines-features.md` (chantier 5 marqué fait).

- [ ] **Step 1: Run** `cd client && npm run build` ; `cd server && npm run typecheck && npm run build && rm -rf dist && PORT=3999 npm test` — Expected: build OK, 0 erreur, suite verte.
- [ ] **Step 2: Commit** `docs: Masque-mot dans CLAUDE.md`
