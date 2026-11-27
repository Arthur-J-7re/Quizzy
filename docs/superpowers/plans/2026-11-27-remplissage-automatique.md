# Remplissage automatique — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un panneau « Remplissage automatique » qui pré-remplit les 10 éditeurs de quizz et de thème en respectant les règles de chaque type ; tags de thème canoniques ; zone « Thèmes sélectionnés » dans les 4 éditeurs par thèmes ; tirage en partie limité aux questions publiques approuvées.

**Architecture:**
- **Planification pure :** la répartition à tirer (quels types, quelle tranche de niveau, quelle colonne du Joker) vit dans des fonctions pures de `shared-types/autoFill.ts`, testées.
- **Exécution côté serveur :** `server/function/questionAutoFill.ts` exécute le plan avec un échantillonneur injecté. En production, c'est un `$sample` Mongo qui applique la visibilité. Les routes sont `POST /question/auto-fill` et `POST /theme/auto-fill`.
- **Côté client :** deux panneaux, `AutoFillPanel` (questions) et `ThemeAutoFillPanel` (thèmes), plus un composant `SelectedThemesArea`. Ils sont branchés dans les éditeurs existants.

**Tech Stack:** TypeScript, Express + zod, Mongoose (`$sample`), Vitest, React + MUI (Vite).

**Spec:** `docs/superpowers/specs/2026-11-27-remplissage-automatique-design.md`

## Global Constraints

- **Visibilité :**
  - **À la création :** `status: "approved"` **ou** `creator` = utilisateur connecté. Thèmes : publics ou du créateur, via `themeManager.getAvailableThemes(userId, min)`.
  - **En partie** (Points / Battle Royale) : uniquement `status: "approved"`.
- **Niveaux :**
  - **Tranches :** facile = niveau 1 à 3, moyen = 4 à 7, difficile = 8 à 10. Une question sans niveau compte comme niveau 1 (mêmes bornes que `levelColor`).
  - **Choix du créateur :** `"all" | "easy" | "medium" | "hard" | "mixed"`.
  - **Mélangé :** on vise une répartition égale, et une tranche épuisée est complétée par les autres.
  - **9 points gagnants :** l'alternance est imposée. La position `i` dans le quizz donne `["easy","medium","hard"][i % 3]`, et le cycle continue après la sélection existante.
- **Profils** (`AutoFillProfile`) et types de question autorisés, **déduits côté serveur** :
  - `LIST` : `FORCED_TYPE_ALLOWED_MODES[forcedType ?? "ALL"]` ;
  - `COUP_PAR_COUP` : `INTRUS` à exactement 7 entrées ;
  - `FACE_A_FACE` : `FACE_A_FACE` ;
  - `NINE_POINTS` : `FREE`, `DCC`, minimum 30, alternance imposée ;
  - `JOKER` : colonne à choix `JOKER_CHOICE_MODES`, colonne libre `JOKER_FREE_MODES`. On vise un total de `max(count, 15)` arrondi au multiple de 3 supérieur, réparti en 2/3 à choix et 1/3 libres, sélection existante comprise ;
  - `THEME` : `FORCED_TYPE_ALLOWED_MODES[forcedType ?? "ALL"]` ;
  - `GRID_NEUTRAL` : `FORCED_TYPE_ALLOWED_MODES.ALL`.
- **Compléter, jamais remplacer :** les questions de la sélection sont envoyées dans `excludedIds` et ne sont jamais renvoyées.
- **Manque :** la réponse contient `missing`, et le client affiche « N question(s) manquante(s) avec ces critères. » (ou « thème(s) »).
- **Tags de thème** (Ruling, écart assumé par rapport au document de conception) : `ThemeSchema.tags` reste un tableau de **noms**, mais ces noms sont **canoniques**, c'est-à-dire normalisés en majuscules et enregistrés dans une collection séparée `ThemeTag`. Raison : `ThemeSchema` est aussi le sous-document des thèmes copiés dans les quizz, et passer en `[Number]` casserait leur lecture. La recherche se fait sur les noms.
- **Conventions :** textes UI en français, commentaires en français, commits `feat(server|client|shared-types): …` en français.

## Review Focus

1. **Requête forgée :** `profile: "NINE_POINTS"` avec `modes: ["QCM"]` → les types envoyés sont ignorés, et les types autorisés viennent du profil. → test Task 2.
2. **9 points complété à partir de 4 questions existantes :** la 1re question tirée est « moyen », pas « facile ». → test Task 1.
3. **Joker déséquilibré :** 6 questions à choix et 0 libre, nombre demandé 15 → 4 à choix et 5 libres tirées. → test Task 1.
4. **Une seule question approuvée disponible pour 3 demandées :** la réponse a 1 question et `missing: 2`, sans erreur. → test Task 2.
5. **Thème déjà sélectionné, ou avec trop peu de questions pour le Grid** (`cellsPerTheme`) → jamais proposé. → test Task 3.

---

### Task 1: Planification pure du remplissage

**Files:**
- Create: `shared-types/autoFill.ts` (+ export dans `shared-types/index.ts`)
- Test: `server/function/autoFillPlan.test.ts`

**Interfaces:**
- Produces :
  - `LevelTier = "easy" | "medium" | "hard"` ;
  - `AutoFillLevel = "all" | LevelTier | "mixed"` ;
  - `AutoFillProfile = "LIST" | "COUP_PAR_COUP" | "FACE_A_FACE" | "NINE_POINTS" | "JOKER" | "THEME" | "GRID_NEUTRAL"` ;
  - `AutoFillRequest { profile; count: number; wantedTags: string[]; excludedTags: string[]; level: AutoFillLevel; forcedType?: ForcedQuestionType; excludedIds: number[]; currentCount: number; currentChoice?: number; currentFree?: number }` ;
  - `AutoFillSlot { modes: string[]; tier: LevelTier | null; column?: "choice" | "free" }` ;
  - `levelTier(level: number | null | undefined): LevelTier` ;
  - `LEVEL_RANGES: Record<LevelTier, [number, number]>` = `{ easy: [1,3], medium: [4,7], hard: [8,10] }` ;
  - `AUTO_FILL_MIN: Partial<Record<AutoFillProfile, number>>` = `{ NINE_POINTS: 30, JOKER: 15 }` ;
  - `allowedModes(profile, forcedType?): string[]` (selon Global Constraints ; `JOKER` renvoie l'union des deux colonnes) ;
  - `planAutoFill(req: AutoFillRequest): AutoFillSlot[]`, avec un créneau par question à tirer, dans l'ordre d'insertion ;
  - `AutoFillResponse { questions: (Question & { column?: "choice" | "free" })[]; missing: number }` ;
  - `ThemeAutoFillRequest { count; wantedTags: string[]; excludedTags: string[]; minQuestions: number; excludedIds: number[] }` ;
  - `ThemeAutoFillResponse { themes: { theme_id: number; title: string; questions: number[]; tags: string[] }[]; missing: number }`.

- [ ] **Step 1: Write the failing tests** (`autoFillPlan.test.ts`) :
  - `levelTier` : 3 → `"easy"`, 4 → `"medium"`, 8 → `"hard"`, `undefined` → `"easy"`.
  - `planAutoFill({ profile: "LIST", count: 5, currentCount: 2, level: "hard", ... })` → 3 créneaux, tous `tier: "hard"`, modes de `ALL`.
  - `level: "all"` → `tier: null` partout.
  - `level: "mixed"`, 6 créneaux → tranches `easy, medium, hard, easy, medium, hard`.
  - `NINE_POINTS` avec `count: 30`, `currentCount: 4` → 26 créneaux, le 1er en `"medium"`, le 2e en `"hard"`, le 3e en `"easy"`. Modes `["FREE","DCC"]`, quel que soit `level`.
  - `NINE_POINTS` avec `count: 10` → le minimum de 30 s'applique (30 − `currentCount` créneaux).
  - `JOKER` avec `count: 15`, `currentChoice: 6`, `currentFree: 0` → 4 créneaux `column: "choice"` puis 5 `column: "free"`.
  - `JOKER` avec `count: 16` → visé 18, soit 12 à choix et 6 libres.
  - `JOKER` avec `currentChoice: 12`, `currentFree: 0`, `count: 15` → 0 à choix et 6 libres (visé 18, parce que les 12 à choix existants imposent un total de 18).
  - `allowedModes("NINE_POINTS", "QCM")` → `["FREE","DCC"]` ; `allowedModes("COUP_PAR_COUP")` → `["INTRUS"]`.
  - `count` inférieur ou égal à `currentCount` → `[]`.
- [ ] **Step 2:** `cd server && npx vitest run function/autoFillPlan.test.ts` → FAIL (module introuvable).
- [ ] **Step 3:** Implémenter `shared-types/autoFill.ts`.
  - Total visé pour le Joker : `max(count, 15, ceil(currentChoice × 3/2))`, arrondi au multiple de 3 supérieur.
  - Pour chaque colonne, on tire `max(0, cible − actuel)` créneaux.
- [ ] **Step 4:** Relancer → PASS.
- [ ] **Step 5:** Commit `feat(shared-types): planification du remplissage automatique par type de quizz`.

### Task 2: Tirage des questions côté serveur

**Files:**
- Create: `server/function/questionAutoFill.ts`, `server/validation/autoFillSchemas.ts`
- Modify: `server/routes/questionRoutes.ts` : `POST /auto-fill`, avec `token.verifyToken` et `autoFillSchema.parse(req.body)`.
- Modify: `server/function/getterPlay.ts:36-60` : `match.status = "approved"` dans `getRandomDocWithTags`.
- Test: `server/function/questionAutoFill.test.ts`, `server/function/getterPlay.test.ts`

**Interfaces:**
- Consumes : Task 1.
- Produces :
  - `type Sampler = (match: Record<string, unknown>, size: number) => Promise<any[]>` ;
  - `runAutoFill(req: AutoFillRequest, userId: number, deps: { sample: Sampler; tagIds: (names: string[]) => Promise<number[]>; finalize: (docs: any[]) => Promise<any[]> }): Promise<AutoFillResponse>` ;
  - `autoFillQuestions(req, userId)` : `runAutoFill` branché sur `QuestionModel.aggregate([{ $match }, { $sample: { size } }])`, `tagManager.lookupTagIds` et `questionManager.getQuestionsByIds` (qui ajoute les noms de tags) ;
  - `autoFillSchema` : zod `.strict()` sur `AutoFillRequest`, avec `count` entier entre 1 et 200, `excludedIds` de 2000 au plus.
- **Filtre Mongo de chaque tirage :**
  - visibilité : `$or: [{ status: "approved" }, { creator: userId }]` ;
  - types : `mode: { $in: allowedModes(profile, forcedType) }`. Les modes du créneau viennent du plan, jamais du client ;
  - exclusions : `question_id: { $nin: [...excludedIds, ...déjà tirés] }` ;
  - tags : `tags: { $in: wantedIds, $nin: excludedIds }` (les clés absentes si les listes sont vides) ;
  - niveau d'un créneau à tranche : `level` entre les bornes. Pour `"easy"`, `$or` avec `level` absent ou `null`. Combiner les deux `$or` sous `$and` ;
  - `COUP_PAR_COUP` : `"entries.6": { $exists: true }, "entries.7": { $exists: false }`.
- **Exécution :**
  - on regroupe les créneaux par (modes, tranche, colonne), et on fait un `sample` par groupe, de la taille du groupe ;
  - on remet les questions dans l'ordre des créneaux ;
  - en `"mixed"`, les créneaux restés vides sont retentés avec `tier: null` ;
  - `missing` = nombre de créneaux encore vides ;
  - pour le Joker, chaque question porte la `column` de son créneau.

- [ ] **Step 1: Write the failing tests** (`questionAutoFill.test.ts`, avec un faux `sample` qui enregistre les `match` reçus et pioche dans une liste en mémoire) :
  - **Visibilité :** le `match` contient `{ status: "approved" }` et `{ creator: 7 }` pour `userId = 7`.
  - **Exclusions :** `excludedIds: [1, 2]` → `question_id.$nin` contient 1 et 2, et aucune question renvoyée n'a l'id 1 ou 2.
  - **Profil forcé :** `profile: "NINE_POINTS"` avec `forcedType: "QCM"` → `mode.$in` vaut `["FREE","DCC"]`.
  - **Manque :** 3 demandées, 1 seule disponible → `{ questions: [une], missing: 2 }`.
  - **Mélangé :** il n'y a plus de « difficile » → les créneaux difficiles sont complétés par d'autres niveaux, et `missing: 0`.
  - **Ordre du 9 points :** 3 créneaux → questions dans l'ordre facile, moyen, difficile, d'après leur `level`.
  - **Joker :** chaque question porte `column` (`"choice"` ou `"free"`) selon son créneau.
- [ ] **Step 2: Write the failing test** `getterPlay.test.ts` : `vi.mock` de `QuestionModel.aggregate`, puis appeler `getRandomDocWithTags({})` → le `$match` reçu contient `status: "approved"`.
- [ ] **Step 3:** `npx vitest run function/questionAutoFill.test.ts function/getterPlay.test.ts` → FAIL.
- [ ] **Step 4:** Implémenter `questionAutoFill.ts`, le schéma zod, la route et le filtre de `getterPlay`.
- [ ] **Step 5:** `npx tsc --noEmit && npx vitest run` → PASS.
- [ ] **Step 6:** Commit `feat(server): tirage automatique de questions (création) et tirage en partie limité aux questions approuvées`.

### Task 3: Tags de thème canoniques et tirage de thèmes

**Files:**
- Create: `server/Collection/themeTag.ts` (copie de `tag.ts` : modèle `ThemeTag`, `theme_tag_id`, `name` unique en majuscules), `server/function/themeTagManager.ts`, `server/routes/themeTagRoutes.ts`, `server/scripts/migrateThemeTags.ts`, `server/function/themeAutoFill.ts`
- Modify: `server/routes/appRoutes.ts` (`routes.use("/theme-tag", themeTagRoutes)`), `server/function/themeManager.ts` (`create` / `update` ≈L40-70 : `tags: await themeTagManager.canonicalize(data.tags ?? [])`), `server/routes/themeRoutes.ts` (`POST /auto-fill`), `server/validation/autoFillSchemas.ts` (`themeAutoFillSchema`)
- Test: `server/function/themeAutoFill.test.ts`, `server/function/themeTagManager.test.ts`

**Interfaces:**
- Consumes : Task 1 (`ThemeAutoFillRequest` / `Response`).
- Produces :
  - **Gestion des tags de thème :**
    - `normalizeThemeTags(names: string[]): string[]` (pure) : trim, majuscules, dédoublonnage, entrées vides retirées, 5 au maximum ;
    - `themeTagManager.canonicalize(names): Promise<string[]>` : normalise puis enregistre chaque nom dans `ThemeTag` par `create` (jamais d'upsert, cf. le commentaire de `tagManager.resolveOneTag`) ;
    - `themeTagManager.getAllThemeTags(): Promise<{ theme_tag_id; name; themeCount }[]>`, servi par `GET /theme-tag`.
  - **Tirage de thèmes :**
    - `pickThemes(available: Theme[], req: ThemeAutoFillRequest, random: () => number): ThemeAutoFillResponse` (pure) :
      - garde les thèmes absents d'`excludedIds`, avec `questions.length >= minQuestions`, au moins un tag voulu (si la liste n'est pas vide) et aucun tag exclu ;
      - compare les tags après `normalizeThemeTags` ;
      - mélange, puis garde `count` thèmes ; `missing = max(0, count − gardés)` ;
    - `autoFillThemes(req, userId)` = `pickThemes(await themeManager.getAvailableThemes(userId, req.minQuestions), req, Math.random)`.
- **Migration `migrateThemeTags.ts`** (même squelette que `migrateQuestionTags.ts`) :
  - pour chaque thème de la collection `themes`, `tags` ← `normalizeThemeTags(tags)` ;
  - chaque nom est inséré dans `themetags` s'il n'y est pas encore ;
  - les thèmes copiés dans les quizz ne sont pas touchés.

- [ ] **Step 1: Write the failing tests** :
  - `normalizeThemeTags([" histoire ", "Histoire", "", "sport"])` → `["HISTOIRE", "SPORT"]`. Avec 7 noms, on n'en garde que 5.
  - `pickThemes`, avec des thèmes en mémoire et `random = () => 0` :
    - un thème dans `excludedIds` n'est jamais renvoyé ;
    - un thème à 2 questions est exclu avec `minQuestions: 3` ;
    - `wantedTags: ["histoire"]` ne garde que les thèmes tagués `HISTOIRE` ;
    - `excludedTags: ["sport"]` retire les thèmes tagués `SPORT` ;
    - `count: 5` avec 2 candidats → 2 thèmes, `missing: 3`.
- [ ] **Step 2:** `npx vitest run function/themeAutoFill.test.ts function/themeTagManager.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter les fichiers, la route `POST /theme/auto-fill` (auth + `themeAutoFillSchema`) et `GET /theme-tag`.
- [ ] **Step 4:** `npx tsc --noEmit && npx vitest run` → PASS. Puis `npx ts-node --transpile-only scripts/migrateThemeTags.ts` sur la base locale → affiche le nombre de thèmes migrés.
- [ ] **Step 5:** Commit `feat(server): tags de thème canoniques et tirage automatique de thèmes`.

### Task 4: Client — panneau de remplissage des questions

**Files:**
- Create: `client/src/component/AutoFill/AutoFillPanel.tsx`, `AutoFill.css`
- Modify: `client/src/component/TagPicker/TagFilterPicker.tsx` (prop `endpoint = "/tag"` ; le nombre affiché vient de `questionCount ?? themeCount`)
- Modify :
  - `client/src/pages/QuizzForm/QuizzCreation.tsx` (profil `LIST`, `forcedType` du formulaire) ;
  - `client/src/component/StepForm/ListFamilyStepEditor.tsx`, où le profil se déduit de `targetQuizzMode` : `COUP_PAR_COUP` → `COUP_PAR_COUP`, `FACE_A_FACE_LIST` → `FACE_A_FACE`, `NINE_POINTS` → `NINE_POINTS` ;
  - `client/src/pages/QuizzForm/JokerQuizzCreation.tsx` (profil `JOKER`, qui remplit les deux colonnes) ;
  - `client/src/component/CreateTheme/CreateThemeForm.tsx` (profil `THEME`) ;
  - `client/src/pages/QuizzForm/GridQuizzCreation.tsx` (questions neutres, profil `GRID_NEUTRAL`).

**Interfaces:**
- Consumes : Task 1 (types), Task 2 (`POST /question/auto-fill`).
- **Props de `AutoFillPanel` :**
  ```
  {
    profile: AutoFillProfile;
    forcedType?: ForcedQuestionType;
    current: { ids: number[]; choice?: number; free?: number };
    defaultCount?: number;
    showTypeHint?: boolean;
    onFilled: (questions: AutoFillResponse["questions"]) => void;
  }
  ```
- **Champs :**
  - « Nombre total visé », pré-rempli à `max(defaultCount ?? AUTO_FILL_MIN[profile] ?? 10, current.ids.length)` ;
  - `TagFilterPicker` ;
  - un sélecteur de niveau (Tous / Facile / Moyen / Difficile / Mélangé), masqué pour `NINE_POINTS`, qui affiche à la place « Niveaux imposés : facile → moyen → difficile » ;
  - le bouton « Remplir automatiquement ».
- **Requête :** `{ profile, count, wantedTags, excludedTags, level, forcedType, excludedIds: current.ids, currentCount: current.ids.length, currentChoice, currentFree }`.
- **Réponse :** on appelle `onFilled(questions)`. Si `missing > 0`, on affiche « {missing} question(s) manquante(s) avec ces critères. »
- **Chaque éditeur ajoute les questions reçues à la fin de sa sélection**, dans l'ordre. Le Joker les répartit selon `column`.

- [ ] **Step 1:** Implémenter le panneau et les 5 branchements.
- [ ] **Step 2:** `cd client && npx tsc -b && npm run lint && npm run build` → aucune nouvelle erreur sur les fichiers touchés (comparer au compte d'avant sur les fichiers existants).
- [ ] **Step 3:** Commit `feat(client): panneau de remplissage automatique des questions`.

### Task 5: Client — zone « Thèmes sélectionnés » et remplissage des thèmes

**Files:**
- Create: `client/src/component/AutoFill/ThemeAutoFillPanel.tsx`, `client/src/component/AutoFill/SelectedThemesArea.tsx`
- Modify :
  - `client/src/pages/QuizzForm/GridQuizzCreation.tsx` (`minQuestions = cellsPerTheme`) ;
  - `client/src/pages/QuizzForm/PickBanQuizzCreation.tsx` (`minQuestions = 2`, le champ image et l'aperçu passent dans la zone) ;
  - `client/src/pages/QuizzForm/TimerQuizzCreation.tsx` (`minQuestions = 1`) ;
  - `client/src/component/StepForm/FourInARowStepEditor.tsx` (`minQuestions = 1`, `defaultCount = 4`, choix du mystère dans la zone) ;
  - `client/src/component/CreateTheme/CreateThemeForm.tsx` : ses tags affichent la forme canonique renvoyée après enregistrement.

**Interfaces:**
- Consumes : Task 1, Task 3 (`POST /theme/auto-fill`, `GET /theme-tag`).
- **`SelectedThemesArea<T extends { theme_id: number; title: string; questions: number[] }>` :**
  - props : `{ themes: T[]; onChange: (next: T[]) => void; renderExtra?: (theme: T, index: number) => React.ReactNode }` ;
  - liste ordonnée, chaque thème avec ↑, ↓, « Retirer », et `renderExtra` dessous.
- **`ThemeAutoFillPanel` :**
  - props : `{ minQuestions: number; excludedIds: number[]; defaultCount?: number; onFilled: (themes) => void }` ;
  - champs : nombre, `TagFilterPicker endpoint="/theme-tag"`, bouton « Remplir automatiquement » ;
  - message de manque : « {missing} thème(s) manquant(s) avec ces critères. »
- **Dans chaque éditeur :**
  - la liste du haut n'affiche plus les thèmes sélectionnés ;
  - la sélection devient un tableau ordonné de thèmes, et l'ordre envoyé à l'enregistrement est celui de la zone ;
  - Pick & Ban : `renderExtra` = champ « URL d'image (optionnel) » et miniature ;
  - 4 à la suite : `renderExtra` = bouton radio « Thème mystère ». Le mystère suit son thème quand on réordonne ;
  - Timer : pas de `renderExtra`.

- [ ] **Step 1:** Implémenter les composants et les 4 branchements.
- [ ] **Step 2:** `cd client && npx tsc -b && npm run lint && npm run build` → aucune nouvelle erreur sur les fichiers touchés.
- [ ] **Step 3:** Commit `feat(client): zone « thèmes sélectionnés » et remplissage automatique des thèmes`.

### Task 6: Vérification de bout en bout

- [ ] **Step 1:** Lancer Mongo, le serveur et le client ; lancer la migration des tags de thème.
- [ ] **Step 2:** Avec un compte A qui a des questions privées, et un compte B qui a des questions privées et des approuvées :
  - **Liste :** le remplissage de A ne propose jamais une question privée de B.
  - **9 points :** l'alternance vert / orange / rouge se voit dans l'éditeur, en partant d'une sélection de 4 questions.
  - **Joker :** remplir depuis une sélection déséquilibrée, puis enregistrer → accepté.
  - **Création de thème :** remplir avec un tag.
- [ ] **Step 3:** Thèmes :
  - **Pick & Ban :** les thèmes sélectionnés vont dans la zone du bas, avec leur image ; le remplissage ne propose pas de thème qui a moins de 2 questions.
  - **Grid :** le remplissage respecte `cellsPerTheme`.
  - **4 à la suite :** 4 thèmes, et le mystère suit son thème quand on réordonne.
- [ ] **Step 4:** Une étape Points jouée à 2 ne tire aucune question non approuvée (vérifier en base les `question_id` servis).
- [ ] **Step 5:** Captures d'écran, rapport, corrections recommitées si besoin.
