# Création sur place Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un bouton « + Nouvelle question » partout où l'on cherche des questions, « + Nouveau thème » partout où l'on cherche des thèmes, qui ouvrent un panneau latéral et ajoutent le résultat à l'éditeur en cours.

**Architecture:** Le formulaire de question est extrait de la page de création (`QuestionFormFields`) et réutilisé par `QuickQuestionPanel`. `QuestionPicker` reçoit `onCreate`/`allowedModes` et ouvre le panneau lui-même ; les éditeurs de thème branchent `QuickThemePanel` un par un. Conquête ajoute un indice et avance de case en série, avec des coordonnées façon échecs (`B3`) calculées par des fonctions pures de `shared-types/conquete.ts`.

**Tech Stack:** React 18 + MUI 6 + TypeScript (client), vitest côté serveur pour les fonctions pures de `shared-types`.

**Spec:** `docs/superpowers/specs/2026-12-11-creation-sur-place-design.md`

## Global Constraints

- Branche `feat/creation-sur-place` partant de `main` ; le code du prototype (`spike/creation-sur-place`) sert de référence mais n'est pas fusionné tel quel. Reprendre le correctif `ChipListInput` (Ctrl/Cmd+Entrée non intercepté).
- Panneaux : `BodyPortal`, `role="dialog"` + `aria-modal="true"`, raccourcis avec `allowInModal: true` et `allowInInputs: true` : `Échap` ferme, `Ctrl+S` crée et ajoute, `Ctrl+Entrée` crée, ajoute et enchaîne (question seulement). Pleine largeur sur mobile. Animation CSS, pas de framer-motion.
- Questions créées **privées** (`POST /question/create` sans `publish`). Pas de bloc de rattachement dans le panneau. Fermer sans créer garde le brouillon (état conservé tant que l'éditeur est monté).
- Série : le formulaire se vide en gardant **format, difficulté et tags** ; compteur « N question(s) créée(s) dans cette série ».
- Formats autorisés : `forcedType` « ALL » ⇒ QCM, FREE, DCC, VF, INTRUS ; autre valeur ⇒ `FORCED_TYPE_ALLOWED_MODES[forcedType]` (`shared-types/scoring.ts`) ; Joker ⇒ `JOKER_CHOICE_MODES` / `JOKER_FREE_MODES` ; étape ⇒ `questionMode`. Un seul format ⇒ pas de choix affiché. FACE_A_FACE seulement là où `questionMode` le demande.
- Thème : titre + tags (≤ 5) + questions existantes uniquement ; minimum : Grid `cellsPerTheme`, Pick & Ban 2, Timer 1, Cinq Étages `CINQ_ETAGES_RUNGS` (5), 4 à la suite 1.
- Textes en français, vouvoiement pour les nouveaux textes. Nouveaux raccourcis listés dans l'aide `?`.

## Review Focus

- Série rapide (`Ctrl+Entrée` deux fois vite) : chaque question créée est ajoutée une fois, aucune perdue (mises à jour d'état fonctionnelles dans les éditeurs).
- Raccourcis de la page dessous : avec le panneau ouvert, `Ctrl+S` ne déclenche pas l'enregistrement de l'éditeur ou de la page question.
- Conquête, grille pleine : « en écrire une autre » sur la dernière case vide ferme le panneau sans écraser une case remplie.
- Conquête, indice pré-rempli par le tag puis modifié par l'utilisateur : le tag ne réécrase plus la saisie.
- Formats : dans un quizz `forcedType: "QCM"`, le panneau ne propose jamais VF ni FREE.

---

### Task 1: Coordonnées et case suivante (Conquête, pur)

**Files:**
- Modify: `shared-types/conquete.ts`
- Test: `server/function/conqueteRules.test.ts`

**Interfaces:**
- Produces: `conqueteCellLabel(index: number, size: number): string` (`A1` en haut à gauche, lettre = colonne, chiffre = ligne) ; `nextEmptyCell(cells: { question: number | null }[], from: number): number | null` (première case vide après `from` en ordre de lecture, puis depuis le début ; `null` si aucune).

- [ ] **Step 1: Tests**

```ts
it("nomme les cases façon échecs, A1 en haut à gauche", () => {
    expect(conqueteCellLabel(0, 5)).toBe("A1");
    expect(conqueteCellLabel(7, 5)).toBe("C2");
    expect(conqueteCellLabel(63, 8)).toBe("H8");
});
it("trouve la case vide suivante, en reprenant au début", () => {
    const c = (q: (number | null)[]) => q.map((question) => ({ question }));
    expect(nextEmptyCell(c([1, null, 2, null]), 1)).toBe(3);
    expect(nextEmptyCell(c([null, 1, 2, 3]), 2)).toBe(0);
    expect(nextEmptyCell(c([1, 2, 3, 4]), 0)).toBeNull();
});
```

- [ ] **Step 2:** `cd server && PORT=3999 npx vitest run function/conqueteRules.test.ts` — Expected: FAIL (non exportées).
- [ ] **Step 3:** Implémenter et exporter dans `shared-types/conquete.ts`.
- [ ] **Step 4:** Relancer — Expected: PASS.
- [ ] **Step 5:** Commit `feat(conquete): coordonnées façon échecs et case vide suivante`.

### Task 2: Extraire `QuestionFormFields` de la page question

**Files:**
- Create: `client/src/component/CreateQuestion/QuestionFormFields.tsx`
- Modify: `client/src/pages/QuestionForm/QuestionCreationForm.tsx`, `client/src/component/CreateQuestion/QuestionEditors.tsx` (correctif `ChipListInput`)

**Interfaces:**
- Produces: `QuestionFormFields({ draft, patch, editing, allowedModes, compact }: { draft: QuestionDraft; patch: (p: Partial<QuestionDraft>) => void; editing?: boolean; allowedModes?: QuestionMode[]; compact?: boolean })` — rend la carte Format (filtrée par `allowedModes`, masquée si `editing` ou un seul format), Intitulé + Difficulté (pastilles), Réponses (`ModeEditor`), Tags. `compact` : sans `CreationCard` numérotées (pour le panneau). Exporte aussi `QUESTION_MODES`.

- [ ] **Step 1:** Déplacer `QUESTION_MODES`, `LEVEL_LABELS` et le JSX des cartes Format / La question / Réponses / Tags dans `QuestionFormFields` ; la page garde Rangement (rattachement, dossier), la colonne de droite et les actions.
- [ ] **Step 2:** `cd client && npx tsc -b && npm run lint` — Expected: 0 erreur nouvelle.
- [ ] **Step 3:** Navigateur : `/questions/nouvelle` identique à avant (6 formats, pastilles, aperçu, Ctrl+S) ; `/questions/:id/modifier` sans carte Format.
- [ ] **Step 4:** Commit `refactor(client): formulaire de question extrait pour être réutilisé`.

### Task 3: `QuickQuestionPanel`

**Files:**
- Create: `client/src/component/CreateQuestion/QuickQuestionPanel.tsx`, `QuickQuestionPanel.css`

**Interfaces:**
- Consumes: Task 2.
- Produces: `QuickQuestionPanel({ open, onClose, onCreated, targetLabel, allowedModes, header, extraChecklist, onDraftChange })` :
  - `onCreated(question: QuestionSummary, opts: { another: boolean }): void` — appelé après `POST /question/create` puis `GET /question/by-ids` ; le panneau se ferme si `!another`, sinon se vide (format, difficulté, tags gardés) et incrémente le compteur. L'appelant peut fermer lui-même via `onClose` (Conquête, grille pleine).
  - `header?: ReactNode` (au-dessus du formulaire, ex. indice Conquête) ; `extraChecklist?: CheckItem[]` (ajoutés à la liste « il manque » et bloquants) ; `onDraftChange?(draft)` (pour pré-remplir l'indice).
  - `targetLabel` : « au quizz », « au thème », « à l'étape », « à la case B3 ».

- [ ] **Step 1:** Implémenter (reprendre la structure du prototype : `.qqp*`, `qfPage` sur le corps pour les styles des champs). Le draft initial prend le 1er format autorisé.
- [ ] **Step 2:** `npx tsc -b && npm run lint` — Expected: OK.
- [ ] **Step 3:** Commit `feat(client): panneau de création de question sur place`.

### Task 4: Bouton dans les recherches de questions

**Files:**
- Modify: `client/src/component/QuestionPicker/QuestionPicker.tsx`, `client/src/pages/QuizzForm/QuizzCreation.tsx`, `GridQuizzCreation.tsx` (questions neutres), `JokerQuizzCreation.tsx` (deux listes), `client/src/component/CreateTheme/CreateThemeForm.tsx`, `client/src/component/StepForm/ListFamilyStepEditor.tsx`

**Interfaces:**
- Consumes: Task 3.
- Produces: props `QuestionPicker` : `onCreate?: (q: QuestionSummary) => void`, `allowedModes?: QuestionMode[]`, `createTargetLabel?: string`. Sans `onCreate`, pas de bouton (Conquête et le panneau thème n'en passent pas ici).

- [ ] **Step 1:** Bouton « + Nouvelle question » dans l'en-tête du picker, qui monte `QuickQuestionPanel`. Chaque éditeur ajoute la question créée avec une mise à jour fonctionnelle de son état (`setX(prev => …)`) et la met dans son cache de titres s'il en a un. `ListFamilyStepEditor` (liste propre) monte le panneau lui-même avec `allowedModes` = `questionMode`.
- [ ] **Step 2:** `npx tsc -b && npm run lint && npm run build` — Expected: OK.
- [ ] **Step 3:** Navigateur (Dev) : Liste (`forcedType` QCM ⇒ formats QCM/DCC/Intrus seulement), thème, Joker (liste libres ⇒ FREE/DCC), étape Coup par Coup (Intrus seul, pas de choix de format) ; série de 2 par `Ctrl+Entrée` puis `Ctrl+S` ⇒ 2 questions ajoutées. Supprimer les questions de test.
- [ ] **Step 4:** Commit `feat(client): créer une question depuis toute recherche de questions`.

### Task 5: `QuickThemePanel` et les éditeurs à thèmes

**Files:**
- Create: `client/src/component/CreateTheme/QuickThemePanel.tsx`
- Modify: `GridQuizzCreation.tsx`, `PickBanQuizzCreation.tsx`, `TimerQuizzCreation.tsx`, `CinqEtagesQuizzCreation.tsx`, `client/src/component/StepForm/FourInARowStepEditor.tsx`

**Interfaces:**
- Produces: `QuickThemePanel({ open, onClose, onCreated, minQuestions })`, `onCreated(theme: ThemeSummary): void` après `POST /theme/create` (`private: false`, comme le formulaire) puis `GET /theme/by-ids`.

- [ ] **Step 1:** Panneau : titre, tags (`ChipListInput`, max 5), questions choisies (puces retirables), `QuestionPicker` sans `onCreate`. Liste « il manque » : titre, minimum de questions.
- [ ] **Step 2:** Brancher « + Nouveau thème » à côté de chaque recherche de thèmes avec son minimum ; le thème créé rejoint la liste disponible **et** la sélection (Cinq Étages : sélection = `{ theme, questions }` comme un thème choisi à la main, barreaux pré-remplis par niveau).
- [ ] **Step 3:** `npx tsc -b && npm run lint && npm run build` ; navigateur : Pick & Ban et Cinq Étages (refus à 4 questions, accepté à 5). Supprimer les thèmes de test.
- [ ] **Step 4:** Commit `feat(client): créer un thème depuis toute recherche de thèmes`.

### Task 6: Conquête

**Files:**
- Modify: `client/src/pages/QuizzForm/ConqueteQuizzCreation.tsx`

**Interfaces:**
- Consumes: Task 1 (`conqueteCellLabel`, `nextEmptyCell`), Task 3.

- [ ] **Step 1:** Remplacer « Case 1 · 2 » (titre de carte, `aria-label`) par `conqueteCellLabel`. Bouton « + Nouvelle question » dans la carte de la case : panneau avec `targetLabel` « à la case B3 », `header` = champ « Indice de la case B3 » (compteur /`CONQUETE_HINT_MAX`), `extraChecklist` = indice non vide. Indice : `null` = non touché ⇒ vaut le 1er tag du brouillon (`onDraftChange`) ; dès que l'utilisateur tape, sa saisie l'emporte.
- [ ] **Step 2:** `onCreated` : remplit la case (question + indice) ; si `another`, sélectionne `nextEmptyCell(cells, selected)` et remet l'indice à `null`, ou ferme le panneau si `null`.
- [ ] **Step 3:** `npx tsc -b && npm run lint` ; navigateur : grille 5×5, série de 2 (cases A1 puis B1), indice pré-rempli par le tag puis modifié, dernière case vide ⇒ fermeture. Supprimer les questions de test.
- [ ] **Step 4:** Commit `feat(conquete): créer les questions case par case, coordonnées façon échecs`.

### Task 7: Aide, documentation

**Files:**
- Modify: `client/src/fx/GlobalShortcuts.tsx` (aide `?`), `CLAUDE.md`

- [ ] **Step 1:** Ajouter à l'aide : panneau de création (`Ctrl+S`, `Ctrl+Entrée`, `Échap`). Paragraphe `CLAUDE.md` : panneaux sur place, règle « recherche ⇒ bouton créer », `QuestionFormFields`, coordonnées Conquête.
- [ ] **Step 2:** `npx tsc -b && npm run build` ; serveur `PORT=3999 npx vitest run` — Expected: tout vert.
- [ ] **Step 3:** Commit `docs: création sur place dans CLAUDE.md et l'aide`.

### Task 8: Bouton d'information sur chaque formulaire (demande ajoutée le 2026-12-11)

**Files:**
- Modify: `client/src/component/CreationLayout/CreationLayout.tsx` (prop `info?: ReactNode` sur `CreationPage`), chaque formulaire de création (question, thème, quizz Liste / Grid / Pick & Ban / Timer / Joker / Cinq Étages / Conquête, émission), les deux panneaux.

- [ ] **Step 1:** `CreationPage` : avec `info`, un bouton rond « i » (`InfoOutlined`, `aria-label="Comment ça marche ?"`) à côté du titre ouvre un `Dialog` MUI avec le texte. Les panneaux ont le même bouton dans leur en-tête.
- [ ] **Step 2:** Rédiger pour chaque formulaire (vouvoiement, 4 à 8 puces) : à quoi il sert, comment l'objet est joué en partie, les règles à respecter (minimums, formats, publication et validation des questions, image, indice…). Sources : `CLAUDE.md`, `repliques.txt` (règles des modes), les contrôles de chaque formulaire.
- [ ] **Step 3:** `npx tsc -b && npm run lint && npm run build` ; navigateur : bouton présent et lisible sur chaque formulaire, `Échap` ferme.
- [ ] **Step 4:** Commit `feat(client): bouton d'explication sur chaque formulaire de création`.
