# Émission automatique : plan d'implémentation

> **Pour les agents :** sous-skill requis : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans pour exécuter ce plan tâche par tâche. Les étapes utilisent des cases à cocher (`- [ ]`) pour le suivi.

**Objectif :** ajouter un mode « Émission automatique » dans « Créer un salon ». On choisit un modèle ou une composition libre, et au lancement le serveur génère en mémoire un quizz par étape, sans jamais réutiliser une question.

**Architecture :**
- Les règles des étapes automatiques sont des fonctions pures dans `shared-types/autoEmission.ts` : type d'étape, valeurs par défaut, validation et nombre de questions demandé. Le client et le serveur les utilisent tous les deux.
- La génération est un module serveur testable, avec des dépendances injectées : tirage, réservoir de questions pour les thèmes, comptage. Il se charge aussi du test de faisabilité et des 5 tentatives.
- `_Thread` génère tout au premier lancement, garde les quizz dans `autoQuizzes`, et chaque étape lit son quizz généré à la place de `quizzManager.get…`.
- Côté client, un formulaire dédié dans `CreateRoom`.

**Stack :** TypeScript, Express/Socket.io, Mongoose, vitest (serveur), React + MUI (client).

**Spec :** `docs/superpowers/specs/2026-11-30-emission-automatique-design.md`

## Contraintes globales

- Visibilité : seules les questions publiques approuvées sont tirées. On passe `runAutoFill(…, null, …)` et le réservoir est filtré sur `status: "approved"`.
- Un seul filtre de tags global (tags de **question**), commun à toutes les étapes.
- Tout est généré au lancement, avant `"Starting game"`. Aucune écriture en base.
- Le test de faisabilité vient d'abord, puis il y a au maximum **5** tentatives. En cas d'échec, l'erreur est envoyée au lobby par `emission:error`.
- Messages exacts :
  - faisabilité : `« ${available} questions correspondent à ces tags, l'émission en demande ${needed}. »` ;
  - étape : `Pas assez de questions pour « ${stepName} » : ${got} ${unit} sur ${wanted} avec ces tags.`, avec `unit` = `questions` ou `thèmes`.
- Les épreuves 9 points gagnants, Coup par Coup, Face à face et 4 à la suite ne sont **pas** modifiables : pas de « Plus de détails ».
- Un thème automatique a pour titre le nom du tag. Deux thèmes d'une même étape ont des tags différents, et une question n'est que dans un seul thème de toute l'émission.
- Le regroupement en thèmes vit dans **une seule** fonction (`buildTagThemes`), qui pourra être remplacée par un regroupement par mots-clés plus tard.
- Copie UI en français, comme le reste du site.

## Points à surveiller en revue

1. **Question avec plusieurs tags :** elle ne doit apparaître que dans un seul thème, y compris dans la même étape. Test dans la tâche 2 (`buildTagThemes` : « une question à deux tags ne sert qu'une fois »).
2. **Grid sans case neutre** (thèmes × cases = toute la grille) : on ne tire aucune question neutre et on ne compte rien de manquant. Test dans la tâche 2.
3. **Changement de modèle puis de nombre de joueurs dans le formulaire :** les entrées / sorties sont recalculées par `recalcStepCounts`, et la validation « au moins un thème par joueur » suit l'`inputCount` recalculé. Vérification manuelle dans la tâche 4.
4. **Étapes suivantes** (2ᵉ et 3ᵉ « Commencer ») : pas de nouvelle génération, on utilise `autoQuizzes[currentStep]`. Test dans la tâche 3.
5. **Émission envoyée par un client modifié avec des réglages incohérents :** le serveur refuse, avec le message de `autoStepProblems`, avant tout tirage. Test dans la tâche 2 (« réglages incohérents ») ; en revue, vérifier que `_Thread` passe toujours par `generateAutoEmission`.

---

## Fichiers

- Créer `shared-types/autoEmission.ts` : types, `autoStepKind`, `autoStepSettings`, `autoStepProblems`, `autoStepQuestionsNeeded`. Ajouter l'export dans `shared-types/index.ts`.
- Modifier `shared-types/emission.ts` : champs optionnels `auto…` sur `Step`, et `EmissionAutoFilter`.
- Créer `server/function/autoEmission.ts` :
  - fonctions pures `buildTagThemes` et `generateAutoEmission` ;
  - branchement réel `autoEmissionDeps(filter)`.
- Créer `server/function/autoEmission.test.ts` et `server/function/autoEmissionRules.test.ts`.
- Modifier `server/Class/Thread/_Thread.ts` : génération au premier lancement, `stepQuizz`.
- Modifier `server/Class/Thread/_Thread.test.ts`.
- Créer `client/src/component/AutoEmission/AutoEmissionForm.tsx`.
- Modifier `client/src/component/CreateRoom/CreateRoom.tsx` : mode `"Auto"`, libellé « Émission automatique ».

---

### Tâche 1 : règles partagées des étapes automatiques

**Fichiers :** créer `shared-types/autoEmission.ts`, modifier `shared-types/emission.ts` et `shared-types/index.ts`. Test : `server/function/autoEmissionRules.test.ts`.

**Interfaces produites :**
```ts
// emission.ts : ajoutés à Step
autoCount?: number; autoForcedType?: ForcedQuestionType; autoCorrectPoints?: number; autoWrongPoints?: number;
autoThemeCount?: number; autoQuestionsPerTheme?: number;   // + gridWidth/gridHeight/gridCellsPerTheme existants
// emission.ts
export interface EmissionAutoFilter { wantedTags: string[]; excludedTags: string[] }

// autoEmission.ts
export type AutoStepKind = "LIST" | "DUEL" | "COUP_PAR_COUP" | "NINE_POINTS" | "FACE_A_FACE" | "GRID" | "PICKANDBAN" | "TIMER" | "FOUR_IN_A_ROW" | "TEAM_FORMATION";
export function autoStepKind(step: Step): AutoStepKind;             // flags d'abord : ninePointsStep, coupParCoupStep, faceAFaceStep, fourInARowStep ; sinon step.mode
export const AUTO_STEP_CONFIGURABLE: AutoStepKind[];               // LIST, DUEL, GRID, PICKANDBAN, TIMER
export interface AutoStepSettings { count: number; forcedType: ForcedQuestionType; correctPoints: number; wrongPoints: number;
  width: number; height: number; cellsPerTheme: number; themeCount: number; questionsPerTheme: number; neutralCount: number }
export function autoStepSettings(step: Step): AutoStepSettings;    // champs de l'étape, sinon valeurs par défaut ; neutralCount = width*height - themeCount*cellsPerTheme (Grid), 0 sinon
export function autoStepProblems(step: Step): string[];
export function autoStepQuestionsNeeded(step: Step): number;       // count, ou themeCount*questionsPerTheme (+ neutralCount pour Grid) ; 0 pour TEAM_FORMATION
```

**Valeurs par défaut** (décision de Claude, sauf celles fixées par la spec) :

| Type | Défauts |
|---|---|
| LIST | count 15, forcedType `"ALL"`, 1 / 0 point |
| DUEL | count 30 |
| COUP_PAR_COUP | count 10 (défaut du panneau de remplissage) |
| NINE_POINTS | count 30 |
| FACE_A_FACE | count 30 |
| GRID | largeur 4, hauteur 4, 3 cases par thème, `themeCount = max(2, inputCount)`, `questionsPerTheme = cellsPerTheme` |
| PICKANDBAN | 6 thèmes, 5 questions par thème |
| TIMER | `themeCount = max(2, inputCount)`, 15 questions par thème |
| FOUR_IN_A_ROW | 4 thèmes, 15 questions par thème |

Les types non configurables ignorent les champs `auto…` et gardent toujours leurs défauts.

**Messages de `autoStepProblems`** (préfixés par `« ${step.name} » : `) :

| Type | Condition | Message |
|---|---|---|
| LIST, DUEL | `count < 1` | `au moins 1 question.` |
| GRID, TIMER | `themeCount < max(2, inputCount)` | `au moins ${min} thèmes (un par joueur).` |
| PICKANDBAN | `themeCount < 2` | `au moins 2 thèmes.` |
| PICKANDBAN | `questionsPerTheme < 2` | `au moins 2 questions par thème.` |
| TIMER | `questionsPerTheme < 1` | `au moins 1 question par thème.` |
| GRID | `themeCount*cellsPerTheme > width*height` | `${themeCount} thèmes × ${cellsPerTheme} cases = ${n} cases, mais la grille n'en compte que ${total}.` |

- [ ] **Étape 1 : tests qui échouent** dans `autoEmissionRules.test.ts`.
  - `autoStepKind` reconnaît chaque drapeau de modèle (`ninePointsStep` → `NINE_POINTS`, `faceAFaceStep` sur DUEL → `FACE_A_FACE`, etc.) et les modes libres.
  - Défauts : une étape LIST nue donne `count` 15. Une GRID avec `inputCount` 4 donne `themeCount` 4 et `neutralCount` 4 (16 − 12).
  - Un NINE_POINTS avec `autoCount: 5` reste à 30, car il n'est pas configurable.
  - Problèmes :
    - une GRID 4×4, 6 thèmes × 3 donne le message de la grille ;
    - un TIMER avec `inputCount` 4 et 3 thèmes donne `« Timer » : au moins 4 thèmes (un par joueur).` ;
    - un PICKANDBAN à 1 question par thème est refusé ;
    - une étape correcte donne `[]`.
  - Questions demandées :
    - LIST 15 → 15 ;
    - GRID par défaut avec 4 joueurs → 4×3 + 4 = 16 ;
    - FOUR_IN_A_ROW → 60 ;
    - TEAM_FORMATION → 0.
- [ ] **Étape 2 :** `cd server && npx vitest run function/autoEmissionRules.test.ts`. Attendu : échec, module introuvable.
- [ ] **Étape 3 :** implémenter les interfaces ci-dessus.
- [ ] **Étape 4 :** relancer. Attendu : tout passe. Puis `npx vitest run` : toute la suite passe.
- [ ] **Étape 5 :** commit `feat(shared): règles des étapes d'émission automatique`.

### Tâche 2 : génération pure (thèmes par tag, unicité, faisabilité, tentatives)

**Fichiers :** créer `server/function/autoEmission.ts` et le test `server/function/autoEmission.test.ts`.

**Interfaces consommées :** celles de la tâche 1, `AutoFillRequest` (`shared-types/autoFill.ts`) et `FORCED_TYPE_ALLOWED_MODES` (`shared-types/scoring.ts`).

**Interfaces produites :**
```ts
export interface PoolQuestion { question_id: number; tags: number[] }
export interface AutoEmissionDeps {
  drawQuestions: (req: AutoFillRequest) => Promise<number[]>;   // ids dans l'ordre ; filtre global déjà dans req
  themePool: () => Promise<PoolQuestion[]>;                      // approuvées, filtre global, modes FORCED_TYPE_ALLOWED_MODES.ALL
  tagNames: (ids: number[]) => Promise<Map<number, string>>;
  countMatching: () => Promise<number>;                          // approuvées passant le filtre global, tous modes
  random: () => number;
}
export function buildTagThemes(pool: PoolQuestion[], taken: Set<number>, count: number, perTheme: number, random: () => number)
  : { tagId: number; questions: number[] }[];                    // ajoute les ids pris à `taken`
export type AutoEmissionResult = { ok: true; quizzes: (any | null)[] } | { ok: false; error: string };
export async function generateAutoEmission(steps: Step[], filter: EmissionAutoFilter, deps: AutoEmissionDeps, attempts?: number /* 5 */): Promise<AutoEmissionResult>;
export function autoEmissionDeps(filter: EmissionAutoFilter): AutoEmissionDeps;  // branchement réel, non testé unitairement
```

**Algorithme de `buildTagThemes` :**
1. Mélanger les tags du réservoir (Fisher-Yates avec `random`).
2. Pour chaque tag, prendre les questions encore libres (absentes de `taken`) qui portent ce tag. S'il y en a au moins `perTheme`, en tirer `perTheme` au hasard, les ajouter à `taken` et émettre le thème.
3. S'arrêter à `count` thèmes. Le résultat peut en contenir moins : c'est l'appelant qui compte ce qui manque.

**Algorithme de `generateAutoEmission` :**
1. Si une étape a des `autoStepProblems`, renvoyer `{ ok: false, error: problems[0] }`, sans tirage.
2. Calculer `needed = Σ autoStepQuestionsNeeded`. Si `countMatching() < needed`, renvoyer le message de faisabilité, sans tentative.
3. Jusqu'à `attempts` fois : `taken` vide, `themePool()` une seule fois par tentative, puis pour chaque étape dans l'ordre :
   - pour les types à questions, `drawQuestions({ profile, count, wantedTags, excludedTags, level: profile === "NINE_POINTS" ? "mixed" : "all", forcedType, excludedIds: [...taken], currentCount: 0 })` ;
   - les profils sont `LIST`, `LIST` (pour DUEL), `COUP_PAR_COUP`, `NINE_POINTS` et `FACE_A_FACE` ;
   - moins d'ids que demandé = échec de l'étape (message « questions ») ;
   - pour les types à thèmes, `buildTagThemes`, puis pour la Grid `drawQuestions` avec le profil `GRID_NEUTRAL` et `count: neutralCount` (rien si 0) ;
   - un thème manquant = échec (message « thèmes ») ;
   - à chaque succès, ajouter les ids à `taken` et construire le quizz.
4. Si une tentative réussit, renvoyer les quizz (`null` pour TEAM_FORMATION). Sinon, renvoyer l'erreur de la dernière tentative.

**Forme des quizz générés** (les modes doivent être exactement ceux que `_Thread` teste) :

| Type | Quizz |
|---|---|
| LIST | `{ mode: "LIST", questions, forcedType, scoring: { correctPoints, wrongPoints } }` |
| DUEL | `{ mode: "LIST", questions }` |
| COUP_PAR_COUP | `{ mode: "COUP_PAR_COUP", questions }` |
| NINE_POINTS | `{ mode: "NINE_POINTS", questions }` |
| FACE_A_FACE | `{ mode: "FACE_A_FACE_LIST", questions }` |
| GRID | `{ mode: "GRID", width, height, cellsPerTheme, themes, neutralQuestions }` |
| PICKANDBAN | `{ mode: "PICKANDBAN", themes }` |
| TIMER | `{ mode: "TIMER", themes }` |
| FOUR_IN_A_ROW | `{ mode: "FOUR_IN_A_ROW", themes, mysteryThemeId }` |

- Thème : `{ theme_id: i + 1, title: tagNames.get(tagId), questions }`.
- `mysteryThemeId` est l'id d'un des 4 thèmes, tiré avec `random`.

- [ ] **Étape 1 : tests qui échouent.** Écrire de faux `deps` en mémoire. `drawQuestions` renvoie les ids d'un tableau en respectant `excludedIds` et `count`.
  - `buildTagThemes` :
    - deux tags avec 3 questions chacun donnent 2 thèmes de 3, avec des tags différents ;
    - **une question à deux tags ne sert qu'une fois** : réservoir A = [1, 2, 3], B = [3, 4, 5], `perTheme` 3 → un seul thème ;
    - `taken` contient tous les ids renvoyés.
  - `generateAutoEmission` :
    - **unicité** : LIST 3 + GRID 2×2 (2 thèmes × 1 case, 2 neutres) → aucun id en double dans tous les quizz ;
    - **faisabilité** : `countMatching` 10 pour 15 demandées → `error === "« 10 questions correspondent à ces tags, l'émission en demande 15. »"`, et `drawQuestions` n'est jamais appelé ;
    - **tentatives** : `themePool` vide aux 2 premiers appels puis suffisant → `ok` ; toujours vide → erreur `Pas assez de questions pour « 4 à la suite » : 0 thèmes sur 4 avec ces tags.`, avec `themePool` appelé exactement 5 fois ;
    - **4 à la suite** : 4 thèmes, et `mysteryThemeId` est l'un de leurs `theme_id` ;
    - **Grid sans case neutre** : 4×4, 4 thèmes × 4 cases → `neutralQuestions` vide, et pas d'appel au profil `GRID_NEUTRAL` ;
    - **réglages incohérents** : une GRID 6 × 3 sur 4×4 → l'erreur de la grille de la tâche 1, sans appel à `countMatching` ;
    - TEAM_FORMATION → `null` à son index ;
    - **9 points** : `drawQuestions` reçoit `profile: "NINE_POINTS"` et `level: "mixed"`.
- [ ] **Étape 2 :** `npx vitest run function/autoEmission.test.ts`. Attendu : échec.
- [ ] **Étape 3 :** implémenter `buildTagThemes` et `generateAutoEmission`, puis `autoEmissionDeps(filter)`.
  - `drawQuestions` : `autoFillQuestions(req, null)` → `questions.map(q => q.question_id)`.
  - `themePool` : `QuestionModel.find({ status: "approved", mode: { $in: FORCED_TYPE_ALLOWED_MODES.ALL }, tags: … }, { question_id: 1, tags: 1 }).lean()`. Les tags sont résolus par `tagManager.lookupTagIds`, comme `runAutoFill`. Ajouter le commentaire `// shortcut: charge tout le réservoir filtré en mémoire, à paginer/agréger quand la base dépassera quelques milliers de questions`.
  - `tagNames` : lecture de la collection de tags de question (`TagModel`, déjà utilisé par `tagManager`).
  - `countMatching` : `QuestionModel.countDocuments` avec le même filtre de tags et `status: "approved"`.
- [ ] **Étape 4 :** les tests passent. Puis `npx vitest run` : toute la suite passe.
- [ ] **Étape 5 :** commit `feat(server): génération d'émission automatique`.

### Tâche 3 : brancher la génération dans `_Thread`

**Fichiers :** modifier `server/Class/Thread/_Thread.ts` et le test `server/Class/Thread/_Thread.test.ts`.

**Interfaces consommées :** `generateAutoEmission` et `autoEmissionDeps` (tâche 2).

**Interfaces produites :**
- `room.emission.auto?: EmissionAutoFilter` signale une émission automatique ;
- `private autoQuizzes: (any | null)[] | null` ;
- `private async stepQuizz(step: any, load: (id: number) => Promise<any>): Promise<any>`, qui renvoie `this.autoQuizzes?.[this.stepRunner.currentStep] ?? load(Number(step.quizz))`.

- [ ] **Étape 1 : tests qui échouent** dans `_Thread.test.ts`.
  - Ajouter `vi.mock("../../function/autoEmission", …)`. Le mock expose `generateAutoEmission` en `vi.fn` et `autoEmissionDeps: () => ({})`.
  - Émission `{ auto: { wantedTags: [], excludedTags: [] }, steps: [LIST, LIST] }` :
    - le mock renvoie `{ ok: true, quizzes: [{ mode: "LIST", questions: [1] }, { mode: "LIST", questions: [2] }] }` ;
    - au premier lancement, la première question diffusée est l'id 1 ;
    - après la fin de l'étape et le second lancement, c'est l'id 2 ;
    - le mock a été appelé **une seule fois**.
  - Le mock renvoie `{ ok: false, error: "X" }` : `emission:error` avec `{ message: "X" }`, pas de `"Starting game"`, et un nouveau clic peut relancer (`started` revient à `false`).
  - Une émission sans `auto` n'appelle jamais `generateAutoEmission`.
  - Prendre modèle sur les tests existants de démarrage LIST et JOKER du fichier pour lancer une étape et finir une partie.
- [ ] **Étape 2 :** `npx vitest run Class/Thread/_Thread.test.ts`. Attendu : les nouveaux tests échouent.
- [ ] **Étape 3 : implémenter.**
  - En tête de `preflightError(step)` : si `this.room.emission?.auto` et que `autoQuizzes` est vide, appeler `generateAutoEmission(this.room.emission.steps, this.room.emission.auto, autoEmissionDeps(this.room.emission.auto))`. En cas d'échec, renvoyer `result.error`. En cas de succès, ranger `result.quizzes` dans `autoQuizzes`.
  - Remplacer les 5 chargements (`startList`, `startGrid` hors étape dynamique, `startPickBan`, `startTimer` hors étape dynamique, `startDuel`) par `this.stepQuizz(step, (id) => quizzManager.get…(id))`.
- [ ] **Étape 4 :** le fichier de test passe, puis `npx vitest run` passe et `npx tsc --noEmit` ne renvoie rien.
- [ ] **Étape 5 :** commit `feat(server): les émissions automatiques jouent leurs quizz générés`.

### Tâche 4 : formulaire client « Émission automatique »

**Fichiers :** créer `client/src/component/AutoEmission/AutoEmissionForm.tsx`, modifier `client/src/component/CreateRoom/CreateRoom.tsx`.

**Interfaces consommées :**
- tâche 1 : `autoStepKind`, `autoStepSettings`, `autoStepProblems`, `AUTO_STEP_CONFIGURABLE` ;
- existant : `EMISSION_BLUEPRINTS`, `EMISSION_STEP_EDITOR_MODES`, `EMISSION_BLUEPRINT_LIMITS`, `recalcStepCounts`, `TagFilterPicker`.

**Interfaces produites :**
```ts
export interface AutoEmissionValue { steps: Step[]; numberOfPlayers: number; filter: EmissionAutoFilter; hostModeEnabled: boolean }
export default function AutoEmissionForm(props: { value: AutoEmissionValue; onChange: (v: AutoEmissionValue) => void }): JSX.Element;
export function autoEmissionProblems(v: AutoEmissionValue): string[];   // tous les autoStepProblems + "Ajoutez au moins une étape."
```

**Contenu du formulaire :**
- Un sélecteur « Modèle » avec « Libre » et un choix par `EMISSION_BLUEPRINTS` (son `label`). Un modèle remplace les étapes et `numberOfPlayers` par les siens et règle `hostModeEnabled`. « Libre » part d'une étape LIST.
- Un champ « Nombre de joueurs », borné par `EMISSION_BLUEPRINT_LIMITS`.
- Une ligne par étape :
  - nom ;
  - mode (`EMISSION_STEP_EDITOR_MODES`, verrouillé pour une étape de modèle, repérée par `autoStepKind` ≠ `step.mode` ou par un drapeau) ;
  - « Joueurs qualifiés » (`outputCount`) et « Remise à zéro des points » ;
  - « Supprimer » en libre.
- Un bouton « Ajouter une étape » en libre, jusqu'à `maxSteps`.
- Les étapes passent toujours par `recalcStepCounts(steps, numberOfPlayers)` après chaque modification.
- Pour les types de `AUTO_STEP_CONFIGURABLE`, un bouton « Plus de détails » déroule (MUI `Collapse`) les champs, initialisés par `autoStepSettings` et écrits dans les champs `auto…` et `grid…` :

| Type | Champs |
|---|---|
| LIST | nombre de questions, type imposé (`getForcedQuestionTypeOptions(true)`), points par bonne / mauvaise réponse |
| DUEL | nombre de questions |
| GRID | largeur, hauteur, cases par thème, nombre de thèmes |
| PICKANDBAN, TIMER | nombre de thèmes, questions par thème |

- Les `autoStepProblems` de l'étape s'affichent sous la ligne (classe `timerProblems`, comme les éditeurs).
- Un `TagFilterPicker` global sous les étapes.

**Dans `CreateRoom` :**
- Ajouter `"Auto"` à `Mode`, affiché « Émission automatique » à l'endroit où les libellés de mode sont rendus.
- `createEmission("Auto")` renvoie `{ title: "Émission automatique", creator: null, id: null, numberOfStep, steps, auto: filter, options: { hostModeEnabled } }`.
- Choisir un modèle coche `withPresentator` si `hostModeEnabled`.
- « Créer le salon » est désactivé tant que `autoEmissionProblems` n'est pas vide.

- [ ] **Étape 1 :** implémenter.
- [ ] **Étape 2 :** `cd client && npx tsc -b`. Attendu : aucune sortie.
- [ ] **Étape 3 : vérification e2e (Playwright, deux contextes, comptes `qp1_w6u0g` / `qp2_w6u0g`).**
  - Libre, deux étapes LIST de 5 questions, 2 joueurs : la partie démarre et les questions des deux étapes sont toutes différentes. Noter les titres affichés.
  - Le modèle QPUC passe à 2 joueurs : les étapes sont recalculées, et « Plus de détails » est absent des 3 épreuves.
  - Une GRID 4×4 avec 6 thèmes affiche le message de la grille, et « Créer le salon » est désactivé.
  - Un tag rare qui rend l'émission impossible fait apparaître le message de faisabilité dans le lobby.
- [ ] **Étape 4 :** commit `feat(client): mode « Émission automatique » dans Créer un salon`.

### Tâche 5 : revue finale

- [ ] `cd server && npx vitest run`, `npx tsc --noEmit`, `cd ../client && npm run build` (en arrière-plan, plus de 120 s) : tout est vert.
- [ ] Revue de toute la branche avec les « Points à surveiller en revue » ci-dessus.
