# Validation en masse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Envoyer plusieurs questions privées en validation d'un coup, depuis Mes questions et depuis l'éditeur d'un quizz, d'un thème ou d'une émission.

**Architecture:** Une fonction serveur `requestPublicationMany` (un seul `updateMany` filtré sur créateur + `private`), quatre routes qui l'appellent (liste d'ids, quizz, thème, émission — la cascade d'ids réutilise `publicationStatus.ts`), un filtre `status` sur `/question/search`. Côté client, la sélection existante de Mes questions et un bouton dans `PublicationBlockedNotice`.

**Tech Stack:** Express + Mongoose + vitest (serveur), React 18 + MUI 6 (client).

**Spec:** `docs/superpowers/specs/2026-12-11-validation-en-masse-design.md`

## Global Constraints

- Seules les questions `status: "private"` **et** `creator === userId` passent en `pending` ; jamais les refusées, jamais celles d'un autre créateur.
- Réponse de toutes les routes d'envoi : `{ sent: number, skipped: number }` ; une question ignorée n'est jamais une erreur.
- Au plus 500 ids par `POST /question/request-publication`, sinon 400.
- Textes UI en français, vouvoiement pour les nouveaux textes ; notifications par `toast` (`client/src/fx/toast.ts`), jamais `alert`.
- Les routes quizz/thème/émission réutilisent `ownsQuizz` / `ownsTheme` / `ownsEmission` (comme `publication-status`).

## Review Focus

- Ids en double ou non numériques dans le corps : dédoublonner, 400 si un élément n'est pas un entier ; `skipped` compte les ids uniques non envoyés.
- Émission dont une étape pointe vers le quizz d'un autre créateur : ses questions ne bougent pas (filtre créateur), et ça ne plante pas.
- Émission avec étapes dynamiques (`dynamicThemeStep`) ou sans quizz : 0 envoyée, pas d'erreur (réutiliser `stepQuizzIds`).
- Filtre `status=private` combiné à `scope=public` ou à un dossier : ne remonte jamais les questions d'autrui.
- « Tout cocher » ne doit cocher que les questions privées affichées, pas toutes.

---

### Task 1: `requestPublicationMany` et cascade d'ids

**Files:**
- Modify: `server/function/questionManager.ts` (à côté de `requestPublication`, exporter dans l'objet par défaut)
- Modify: `server/function/publicationStatus.ts` (exporter `stepQuizzIds`, ajouter `collectEmissionQuestionIds`)
- Test: `server/function/bulkPublication.test.ts` (nouveau)

**Interfaces:**
- Produces: `questionManager.requestPublicationMany(userId: number, ids: number[]): Promise<{ sent: number; skipped: number }>`
- Produces: `collectEmissionQuestionIds(emission: any): Promise<number[]>` — charge les quizz de `stepQuizzIds(emission)` et unit `collectQuizzQuestionIds` de chacun.

- [ ] **Step 1: Tests (QuestionModel mocké comme dans `questionSearch.test.ts`)**

```ts
it("ne passe en validation que mes questions privées", async () => {
    updateMany.mockResolvedValueOnce({ modifiedCount: 2 });
    expect(await questionManager.requestPublicationMany(7, [1, 2, 3, 3])).toEqual({ sent: 2, skipped: 1 });
    expect(updateMany).toHaveBeenCalledWith(
        { question_id: { $in: [1, 2, 3] }, creator: 7, status: "private" },
        { $set: { status: "pending" }, $unset: { rejectionReason: "" } },
    );
});
it("liste vide : rien n'est envoyé, pas de requête", async () => {
    expect(await questionManager.requestPublicationMany(7, [])).toEqual({ sent: 0, skipped: 0 });
    expect(updateMany).not.toHaveBeenCalled();
});
it("collectEmissionQuestionIds unit les questions des quizz fixes, ignore les étapes dynamiques", async () => {
    // QuizzModel.find mocké → [{ quizz_id: 4, questions: [1, 2] }, { quizz_id: 5, themes: [{ questions: [2, 9] }] }]
    const ids = await collectEmissionQuestionIds({ steps: [{ quizz: 4 }, { quizz: 5 }, { quizz: 6, dynamicThemeStep: true }] });
    expect(ids.sort()).toEqual([1, 2, 9]);
    expect(quizzFind).toHaveBeenCalledWith({ quizz_id: { $in: [4, 5] } });
});
```

- [ ] **Step 2:** `cd server && PORT=3999 npx vitest run function/bulkPublication.test.ts` — Expected: FAIL (`requestPublicationMany is not a function`).
- [ ] **Step 3:** Implémenter les deux fonctions (dédoublonner les ids ; `skipped = uniques − modifiedCount`).
- [ ] **Step 4:** Relancer — Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(server): envoi en validation de plusieurs questions privées"`

### Task 2: Routes et filtre de statut

**Files:**
- Modify: `server/routes/questionRoutes.ts` (`POST /request-publication`, `status` sur `/search`)
- Modify: `server/routes/quizzRoutes.ts`, `server/routes/themeRoutes.ts`, `server/routes/emissionRoutes.ts` (`POST /:id/request-publication`)
- Modify: `server/function/questionManager.ts` (`QuestionSearchQuery.status`, `getFilteredQuestions`)
- Test: `server/function/questionSearch.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: `POST /question/request-publication { question_ids }`, `POST /quizz/:id/request-publication`, `POST /theme/:id/request-publication`, `POST /emission/:id/request-publication` → `{ sent, skipped }` ; `GET /question/search?status=private|pending|rejected|approved`.

- [ ] **Step 1: Tests du filtre**

```ts
it("statut non approuvé : seulement mes questions, quel que soit le périmètre", async () => {
    expect(await filterFor({ scope: "all", status: "private" })).toEqual({ creator: 7, status: "private" });
    expect(await filterFor({ scope: "public", status: "rejected" })).toEqual({ creator: 7, status: "rejected" });
});
it("statut approuvé : se combine au périmètre", async () => {
    expect(await filterFor({ scope: "mine", status: "approved" })).toEqual({ creator: 7, status: "approved" });
});
```

- [ ] **Step 2:** `PORT=3999 npx vitest run function/questionSearch.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Filtre : un `status` hors de `QUESTION_STATUS_VALUES` est ignoré ; `status !== "approved"` ⇒ supprimer `$or`, `creator = userId`. Routes : corps validé (tableau d'entiers, ≤ 500, sinon `HttpError(400)`) ; quizz → `collectQuizzQuestionIds(quizz)`, thème → `theme.questions`, émission → `collectEmissionQuestionIds`.
- [ ] **Step 4:** Tests du fichier + `npm run typecheck` — Expected: PASS, 0 erreur.
- [ ] **Step 5:** `git commit -m "feat(server): routes d'envoi en validation en masse et filtre par statut"`

### Task 3: Mes questions — filtre de statut et envoi

**Files:**
- Modify: `client/src/pages/Library/MyQuestions.tsx`

**Interfaces:**
- Consumes: Task 2 (`status` en paramètre de recherche, `POST /question/request-publication`).

- [ ] **Step 1:** Filtre « Statut » (Tous, Privées, En validation, Refusées, Approuvées), reflété dans l'URL (`?status=`) comme les autres filtres, passé à `/question/search`.
- [ ] **Step 2:** Le bouton de sélection devient « Sélectionner des questions » ; en mode sélection, à côté de « Déplacer », ajouter « Tout cocher (privées) » (coche les questions affichées dont `status === "private"`) et « Envoyer en validation » (désactivé sans sélection). Après envoi : toast `N question(s) envoyée(s) en validation` (+ ` · M ignorée(s)`), sortie du mode sélection, rechargement de la liste.
- [ ] **Step 3:** `cd client && npx tsc -b && npm run lint` — Expected: 0 erreur nouvelle. Vérifier dans le navigateur (Dev, filtre Privées, Tout cocher, Envoyer → les questions passent en « En validation »).
- [ ] **Step 4:** `git commit -m "feat(client): Mes questions, filtre de statut et envoi en validation en masse"`

### Task 4: Bouton dans les éditeurs

**Files:**
- Modify: `client/src/component/PublicationStatus/PublicationBlockedNotice.tsx` (+ `.css`)
- Modify: les appelants : `QuizzCreation.tsx`, `GridQuizzCreation.tsx`, `PickBanQuizzCreation.tsx`, `TimerQuizzCreation.tsx`, `JokerQuizzCreation.tsx`, `CreateThemeForm.tsx`, `Emission.tsx`

**Interfaces:**
- Consumes: Task 2 (routes `/:id/request-publication`).
- Produces: props `sendUrl?: string` (ex. `/quizz/12/request-publication`) et `onSent?: () => void` sur `PublicationBlockedNotice`.

- [ ] **Step 1:** Avec `sendUrl`, afficher sous le message un bouton « Envoyer mes questions privées en validation » (`SendRounded`), désactivé pendant l'envoi ; toast comme en Task 3 (« Aucune question privée à envoyer » si `sent === 0`), puis `onSent()`.
- [ ] **Step 2:** Chaque appelant passe `sendUrl` seulement quand l'objet a un id enregistré, et un `onSent` qui relit `publication-status`.
- [ ] **Step 3:** `npx tsc -b && npm run lint && npm run build` — Expected: OK. Vérifier dans le navigateur un quizz public bloqué : bouton, toast, le compteur du message ne change pas tant que l'admin n'a pas approuvé (les questions restent bloquantes en `pending`).
- [ ] **Step 4:** Mettre à jour `CLAUDE.md` (une ligne : envoi en masse, routes `request-publication`), puis `git commit -m "feat(client): envoyer les questions privées d'un quizz, thème ou émission en validation"`.
