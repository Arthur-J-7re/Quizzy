# Départage des ex æquo par le présentateur : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** dans une émission avec présentateur, après l'écran bonus/malus, le présentateur tranche les ex æquo à cheval sur la ligne de coupe de l'étape (`outputCount`), et seulement eux.

**Architecture :**
- Une fonction pure `computeStepCut` (classement ajusté, coupe, groupe d'ex æquo à la coupe) remplace le tri d'`applyStepElimination`.
- `EmissionStepRunner.finalizeStep` crédite les scores, calcule la coupe, puis, s'il y a des ex æquo à la coupe et un présentateur, se met en pause (`emission:tieBreak`) comme pour les bonus/malus. `emission:resolveTie` (présentateur) élimine et reprend la suite.
- Côté client : un écran de départage dans `Room.tsx`, sur le modèle de l'écran bonus/malus.

**Tech Stack :** TypeScript, Express + Socket.io (serveur, vitest), React 18 + MUI (client).

**Spec :** `docs/superpowers/specs/2026-12-09-departage-presentateur-design.md`

## Global Constraints

- Français partout ; commits `type(émissions): …` ; branche `feat/departage-presentateur`.
- Classement ajusté : score ajusté = `score + (adjustments[name] ?? 0)`, trié décroissant.
- Groupes d'ex æquo (règle fixée par ce plan, précise celle de la spec) : on groupe les entrées de même score ajusté. Dans un groupe, si **tous** les scores bruts sont égaux, le `rank` du moteur départage : sous-groupes de même `rank` (rang croissant ; un `rank` absent compte comme égal). Si les scores bruts du groupe diffèrent (un bonus/malus les a rapprochés), tout le groupe est ex æquo.
- `keepOrder` (Duel, 9 points) : l'ordre reçu fait foi, jamais d'ex æquo.
- Coupe : les `outputCount` premiers passent. Pas de coupe si `outputCount` n'est pas un nombre fini ou `>= ranking.length`, ou si le classement est vide.
- Ex æquo à la coupe : le groupe qui contient à la fois la position `outputCount - 1` et la position `outputCount` (indices 0). `slots` = `outputCount` − nombre d'entrées classées avant ce groupe. Toute autre égalité ne demande rien.
- Pause seulement si `room.withPresentator` et un groupe à la coupe ; sinon comportement actuel (groupe tranché dans l'ordre du tri, stable).
- `resolveTie(requester, qualified)` : réservé au créateur (`role === "creator"`) avec `withPresentator`, seulement pendant la pause ; `qualified` = exactement `slots` noms distincts, tous dans `tied` ; sinon refus sans effet.
- En salon en équipes, les entrées sont des ids d'équipe : une équipe éliminée sort avec tous ses membres (comme `applyStepElimination`).
- Reconnexion pendant la pause : renvoyer `emission:tieBreak` (à côté de `resendPendingBonusMalus`). `restart()` efface la pause.
- Contrat : `shared-types/emission.ts` gagne `TieBreakState { ranking: { name: string; score: number }[]; cut: number; tied: string[]; slots: number }` (`ranking` = classement ajusté trié, `score` ajusté ; `cut` = `outputCount`) et les noms d'événements `emission:tieBreak` / `emission:resolveTie`.
- Tests serveur : `cd server && PORT=3999 npx vitest run <fichier>`.

## Review Focus

- Bonus/malus qui crée une égalité entre deux joueurs de scores bruts différents à la coupe : pause, les deux sont à départager (tâche 1).
- Égalité de scores bruts départagée par le `rank` du mode (Conquête : bonnes réponses) : pas de pause (tâche 1).
- `resolveTie` envoyé par un joueur, en double, avec un nom hors `tied`, un doublon ou le mauvais nombre : ignoré, la pause reste (tâche 2).
- Dernière étape de l'émission avec coupe et ex æquo : la pause a lieu, puis `emission:finished` (tâche 2).
- Le présentateur se reconnecte pendant la pause : il revoit l'écran de départage (tâche 2).

---

### Task 1: Calcul pur de la coupe

**Files:**
- Create : `server/function/stepCut.ts`
- Modify : `shared-types/emission.ts` (`TieBreakState`, `EMISSION_TIEBREAK_EVENTS = { tieBreak: "emission:tieBreak", resolveTie: "emission:resolveTie" } as const`)
- Test : `server/function/stepCut.test.ts`

**Interfaces :**
- Produces : `computeStepCut(ranking: { name: string; score: number; rank?: number }[], adjustments: Record<string, number>, outputCount: unknown, keepOrder: boolean): { ordered: { name: string; score: number }[]; qualified: string[]; eliminated: string[]; tie: { tied: string[]; slots: number } | null }`.
  - `ordered` : classement ajusté trié (score ajusté) ; `qualified`/`eliminated` : la coupe **sans** décision du présentateur (le groupe à la coupe tranché dans l'ordre de `ordered`) ; sans coupe, `eliminated = []` ;
  - `tie` : le groupe d'ex æquo à la coupe et ses places, `null` sinon (et toujours `null` avec `keepOrder`).

- [ ] **Step 1 : écrire les tests** `describe("computeStepCut")` :
  - pas de coupe : `outputCount` `undefined`, `3` pour 3 entrées → `eliminated: []`, `tie: null` ;
  - coupe nette `[{a,10},{b,8},{c,5}]`, `outputCount 2` → `qualified ["a","b"]`, `eliminated ["c"]`, `tie null` ;
  - égalité à la coupe `[{a,10},{b,8},{c,8},{d,8},{e,2}]`, 2 → `tie { tied: ["b","c","d"], slots: 1 }`, `qualified` commence par `a` ;
  - égalité hors coupe `[{a,8},{b,8},{c,5}]`, 2 → `tie null` ;
  - départage du mode : `[{a,10,rank 1},{b,10,rank 2},{c,3,rank 3}]`, 1 → `tie null`, `qualified ["a"]` ;
  - même `rank` : `[{a,10,rank 1},{b,10,rank 1},{c,3,rank 3}]`, 1 → `tie { tied: ["a","b"], slots: 1 }` ;
  - bonus/malus qui rapproche : `[{a,10,rank 1},{b,8,rank 2},{c,3,rank 3}]`, `{ b: 2 }`, 1 → `tie { tied: ["a","b"], slots: 1 }` (scores bruts différents) ;
  - `keepOrder` : `[{a,9},{b,11},{c,11}]`, 1, `true` → `qualified ["a"]`, `tie null` ;
  - malus qui fait passer sous la coupe : `[{a,10},{b,8}]`, `{ a: -5 }`, 1 → `qualified ["b"]`.
- [ ] **Step 2 :** `PORT=3999 npx vitest run function/stepCut.test.ts` → FAIL (module absent).
- [ ] **Step 3 :** implémenter (règle des groupes : Global Constraints) et le contrat dans `shared-types/emission.ts`.
- [ ] **Step 4 :** PASS ; `npm run typecheck` OK.
- [ ] **Step 5 :** commit `feat(émissions): calcul de la coupe et des ex æquo`.

### Task 2: Pause de départage côté serveur

**Files:**
- Modify : `server/Class/Thread/EmissionStepRunner.ts`, `server/Class/Thread/_Thread.ts` (méthode `resolveTie` relayée, appel du renvoi à la reconnexion à côté de `resendPendingBonusMalus`), `server/GameFunction/room.ts` (`resolveTie(room_id, requester, qualified, socket)` sur le modèle de `confirmBonusMalus`), `server/GameFunction/ThreadFunction.ts` (écouteur `emission:resolveTie` : `qualified` = tableau de chaînes, sinon ignoré).
- Test : `server/Class/Thread/_Thread.test.ts`, en appelant `finishStep` du runner comme le bloc `describe("finishStep keepOrder …")` existant.

**Interfaces :**
- Consumes : `computeStepCut`, `TieBreakState`, `EMISSION_TIEBREAK_EVENTS` (tâche 1).
- Produces : `EmissionStepRunner.resolveTie(requester: string, qualified: unknown): boolean`, `EmissionStepRunner.resendPendingTieBreak(): void`, `Thread.resolveTie(requester, qualified): boolean`.

- [ ] **Step 1 : écrire les tests.**
  - Salon avec présentateur, étape `outputCount: 1` suivie d'une autre étape : après `confirmBonusMalus` sur un classement `b 8, c 8, a 2`, l'événement `emission:tieBreak` part avec `tied ["b","c"]`, `slots 1`, `cut 1` ; personne n'est éliminé et `emission:stepFinished` n'est pas encore parti.
  - `resolveTie("alice", ["c"])` (alice = créatrice) → `b` et `a` éliminés, `c` non, puis `emission:stepFinished`.
  - `resolveTie` par un joueur, avec `["a"]` (hors `tied`), `["b","c"]` (mauvais nombre), `["b","b"]`, ou hors pause → renvoie `false`, aucun effet.
  - Sans présentateur, même classement → pas de `tieBreak`, `c` éliminé (ordre stable : `b` avant `c`), comme aujourd'hui.
  - Pas d'égalité à la coupe → pas de `tieBreak`.
  - Dernière étape avec ex æquo à la coupe → pause, puis `emission:finished` après `resolveTie`.
  - Reconnexion pendant la pause (`sendStateTo`) → `emission:tieBreak` renvoyé.
  - Salon en équipes : l'équipe non retenue sort avec tous ses membres.
  - Les tests existants d'élimination automatique restent verts.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 : implémenter.**
  - Découper `finalizeStep` : (1) crédit des scores, puis `computeStepCut` ; (2) si `tie && withPresentator` → stocker `{ cut, adjustments, opts, finishedStep, ranking }` dans un champ `pendingTieBreak`, émettre `emission:tieBreak` (`TieBreakState`), et s'arrêter ; (3) sinon, ou à `resolveTie`, une méthode privée `completeStep(eliminated: string[], ranking, finishedStep)` fait l'élimination (équipes → membres), la dissolution d'équipes, l'avancement et l'émission de fin, c'est-à-dire tout ce que `finalizeStep` faisait après le crédit des scores.
  - `applyStepElimination` disparaît, remplacé par `computeStepCut` + `completeStep` ; `lastRankingOrder` reprend `ordered` (`keepOrder` : ordre reçu).
  - À `resolveTie`, `eliminated` = les entrées après la coupe hors groupe + les membres de `tied` non retenus.
  - `restart()` remet `pendingTieBreak` à `null`.
- [ ] **Step 4 :** fichier PASS, puis suite serveur complète et `npm run typecheck`.
- [ ] **Step 5 :** commit `feat(émissions): le présentateur départage les ex æquo à la coupe`.

### Task 3: Écran de départage (client) et documentation

**Files:**
- Modify : `client/src/pages/Game/RoomPage/Room.tsx` (état `tieBreak`, écouteur `emission:tieBreak`, remis à `null` sur `emission:stepFinished`, `emission:finished` et `emission:bonusMalus` ; `renderTieBreak()` affiché comme `renderBonusMalus()`), `client/src/fx/GlobalShortcuts.tsx` (aide : `Entrée` valide le départage), `CLAUDE.md` (paragraphe « Départage du présentateur » dans la partie salon/émission).

**Interfaces :**
- Consumes : `TieBreakState`, `EMISSION_TIEBREAK_EVENTS` (tâche 1).

- [ ] **Step 1 : implémenter l'écran.**
  - Même habillage que l'écran bonus/malus (`emissionLobbyThemes`, `emissionLobbyThemeRow`). Titre « Départage des ex æquo ». Classement `ranking` dans l'ordre reçu, avec `PlayerTag`, le score et une ligne de coupe visible après la position `cut` (« ↑ qualifiés · éliminés ↓ »).
  - Présentateur : une case à cocher seulement sur les joueurs de `tied` ; texte « Choisis {slots} joueur(s) parmi les ex æquo » ; on ne peut pas cocher plus de `slots` ; « Valider » (et `Entrée`, via `useHotkey`) actif seulement quand exactement `slots` sont cochés ; envoie `emission:resolveTie { qualified }`.
  - Autres joueurs : les ex æquo sont mis en évidence et un texte indique « Le présentateur départage les ex æquo… ».
- [ ] **Step 2 : vérifier.** `cd client && npx tsc -b`, `npm run lint` (aucune erreur nouvelle dans les lignes touchées), `npm run build`.
- [ ] **Step 3 :** paragraphe CLAUDE.md : déroulé, règle des ex æquo (après le départage du mode, bonus/malus compris), vérification serveur, sans présentateur rien ne change.
- [ ] **Step 4 :** commit `feat(émissions): écran de départage du présentateur`.
