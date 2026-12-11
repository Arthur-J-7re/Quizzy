# Quizz des modèles d'émission — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Donner une page de création et de modification aux 4 quizz des modèles (9 points, Face à face, Coup par Coup, 4 à la suite), ouverte uniquement depuis l'éditeur d'émission par redirection, sans perdre l'émission en cours.

**Architecture :**
- Règle pure `fourInARowQuizzError`, partagée par le serveur (création, modification, `preflightError`) et la page.
- Une page générique `ListFamilyQuizzCreation` pour les 3 quizz « liste de questions », et une page `FourInARowQuizzCreation`.
- L'éditeur d'émission garde un brouillon en `sessionStorage` (`emissionDraft.ts`) avant de rediriger. Au retour, il le restaure et sélectionne le quizz créé : le plus grand `quizz_id` du bon mode, supérieur à celui noté au départ. Toutes les pages de quizz reviennent déjà par `navigate(-1)`.

**Tech Stack :** React 18 + MUI 6, Express + Mongoose, vitest (serveur).

**Spec :** `docs/superpowers/specs/2026-12-11-quizz-des-modeles-design.md`

## Global Constraints

- UI, code, commentaires et commits en français, avec le vouvoiement pour les nouveaux textes.
- Ces quizz restent hors de `QuizzModeNav` et du menu de création.
- 4 à la suite : exactement `FOUR_IN_A_ROW_THEMES = 4` thèmes, 1 mystère parmi eux, au moins `FOUR_IN_A_ROW_MIN_QUESTIONS = 12` questions par thème.
- 9 points : au moins 30 questions, libre ou DCC (`ninePointsCompatibilityError`, existant). Face à face : au moins 30 questions `FACE_A_FACE`. Coup par Coup : Intrus à 7 entrées, pas de minimum.
- Slugs : `NINE_POINTS: "9-points"`, `FACE_A_FACE_LIST: "face-a-face"`, `COUP_PAR_COUP: "coup-par-coup"`, `FOUR_IN_A_ROW: "4-a-la-suite"`.

## Review Focus

- Retour sur l'émission après « Annuler » sur la page de quizz : le brouillon est restauré, aucune étape n'est modifiée.
- Le brouillon d'une autre émission, ou un brouillon resté après un rechargement sans redirection, n'écrase pas l'émission ouverte : il est lié au chemin et consommé une seule fois.
- Ancien quizz 4 à la suite avec un thème de moins de 12 questions : refusé au lobby par `preflightError`, avec un message clair.
- Modification d'un quizz existant (via « Modifier ce quizz ») : les champs sont pré-remplis, et l'enregistrement fait un update, pas un create.
- Quizz créé par un autre onglet pendant l'absence : on ne sélectionne qu'un quizz dont le `creator` est l'utilisateur courant.

---

### Task 1: Règle du 4 à la suite, côté partagé et serveur

**Files:**
- Create: `shared-types/fourInARow.ts` (exporté dans `shared-types/index.ts`)
- Modify: `server/function/quizzManager.ts` (`createFourInARowQuizz`, `updateFourInARowQuizzObj` : renvoyer `{ success:false, error }`), `server/Class/Thread/_Thread.ts` (`preflightError`, après le contrôle « introuvable »)
- Test: `server/function/fourInARow.test.ts`

**Interfaces — Produces :** `FOUR_IN_A_ROW_THEMES`, `FOUR_IN_A_ROW_MIN_QUESTIONS`, `fourInARowQuizzError(themes: { theme_id: number; title?: string; questions: unknown[] }[], mysteryThemeId: number | null): string | null`.

- [ ] Tests :
  - 4 thèmes de 12 questions avec un mystère valide → `null` ;
  - 3 thèmes → message contenant « 4 thèmes » ;
  - un thème de 11 questions → message contenant son titre et « 12 » ;
  - mystère absent des thèmes → message contenant « mystère ».
- [ ] Lancer les tests : ils échouent, la fonction n'existe pas.
- [ ] Implémenter, puis brancher dans create/update (ne pas créer en cas d'erreur) et dans `preflightError` (`quizz.mode === "FOUR_IN_A_ROW"`, message préfixé « Épreuve « nom » : »).
- [ ] `cd server && PORT=3999 npx vitest run` et `npm run typecheck` : tout vert.
- [ ] Commit `feat(server): 4 à la suite, 12 questions par thème au moins`.

### Task 2: Pages des 4 quizz

**Files:**
- Create: `client/src/pages/QuizzForm/ListFamilyQuizzCreation.tsx`, `client/src/pages/QuizzForm/FourInARowQuizzCreation.tsx`
- Modify: `client/src/routes.ts` (`QUIZZ_MODE_SLUG`), `client/src/main.tsx` (`QUIZZ_PAGES`), `client/src/component/CreationLayout/creationHelp.ts` (topics `ninePoints`, `faceAFace`, `coupParCoup`, `fourInARow`)

**Interfaces :**
- Consumes : `fourInARowQuizzError` (Task 1), `QuestionPicker onCreate/allowedModes`, `NewThemeButton`, `CreationPage help`, `useEntityByIdResolver` (comme les autres pages).
- Produces : `NinePointsQuizzCreation`, `FaceAFaceQuizzCreation`, `CoupParCoupQuizzCreation` (3 exports de `ListFamilyQuizzCreation.tsx`, une config chacun : mode, libellé, `allowedModes`, `extraFilter`, minimum, conseil) et `FourInARowQuizzCreation`.
- [ ] **Page liste** :
  - titre, case Privé ;
  - questions ordonnées (retirer d'un clic), `QuestionPicker` filtré par formats et `extraFilter`, avec « Nouvelle question » limitée à ces formats ;
  - « Avant d'enregistrer » avec le minimum ;
  - `Ctrl+S`, Supprimer en modification ;
  - `navigate(-1)` après enregistrement ou annulation, comme les autres pages.
  - Payload : celui de `ListFamilyStepEditor.createQuizz` (`answerDurationMs: 20000`, `tags: []`).
- [ ] **Page 4 à la suite** :
  - titre, case Privé ;
  - 4 emplacements de thèmes : la bibliothèque n'affiche que les thèmes d'au moins 12 questions, plus « Nouveau thème » avec `minQuestions={12}` ;
  - choix du mystère (bouton radio par thème) ;
  - problèmes donnés par `fourInARowQuizzError`.
  - Payload : celui de `FourInARowStepEditor`.
- [ ] Textes d'aide des 4 topics : 4 à 6 puces, au vouvoiement, règles ci-dessus, en précisant que le quizz se choisit ensuite dans l'étape du modèle.
- [ ] `npx tsc -b && npm run lint && npm run build`. Navigateur : création et modification de chacun des 4, et un thème de 11 questions refusé.
- [ ] Commit `feat(client): pages de création des quizz des modèles`.

### Task 3: Éditeur d'émission, redirection et brouillon

**Files:**
- Create: `client/src/pages/Emission/emissionDraft.ts`
- Modify:
  - `client/src/pages/Emission/Emission.tsx` : sauvegarde de tout l'état éditable, restauration au montage, sélection du quizz créé ;
  - `client/src/component/StepForm/StepForm.tsx` : `onLeaveForQuizz(stepIndex, quizzMode)` à la place de la confirmation, « Modifier ce quizz » quand un quizz est choisi, et le sélecteur habituel pour les 4 étapes des modèles ;
  - suppression de `ListFamilyStepEditor.tsx` et `FourInARowStepEditor.tsx` s'ils ne servent plus.
- Modify: `CLAUDE.md`, `creationHelp.ts` (`emission`).

**Interfaces — Produces :**
- `saveEmissionDraft(d: EmissionDraft): void`
- `takeEmissionDraft(path: string): EmissionDraft | null` : ne lit que le brouillon du même chemin, le supprime, et l'ignore s'il a plus d'une heure.
- `EmissionDraft = { path; savedAt; state; stepIndex; quizzMode; maxQuizzIdBefore }`.

- [ ] **Sélecteur des étapes des modèles** : il filtre `requiredQuizzMode` (déjà calculé) et `minQuestionsRequired`. Le 4 à la suite filtre aussi par `fourInARowQuizzError === null`.
- [ ] **Restauration** :
  - une fois la liste des quizz chargée, l'étape `stepIndex` prend le quizz du mode `quizzMode`, de `creator` = moi, avec le plus grand `quizz_id` > `maxQuizzIdBefore` ;
  - s'il n'y en a pas (annulation), rien ne change dans les étapes.
- [ ] Navigateur, sur le modèle Questions pour un Champion, nouvelle émission :
  - le titre est saisi, puis « Créer un quizz » sur les 9 points ;
  - au retour après création, le titre est conservé et le quizz est choisi dans l'étape ;
  - même chose après « Annuler » : le titre est conservé, l'étape reste vide ;
  - « Modifier ce quizz » ouvre la page pré-remplie.
- [ ] Commit `feat(client): émission gardée pendant la création d'un quizz`.
