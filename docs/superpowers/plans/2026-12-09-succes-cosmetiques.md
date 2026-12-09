# Succès et cosmétiques — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** des succès à paliers qui débloquent des accessoires et motifs d'avatar, et des pièces réservées données par le super-admin. Le serveur garde les compteurs et refuse toute pièce non débloquée.

**Architecture :**
- Un catalogue commun dans `shared-types/achievements.ts` : succès, statut de chaque pièce, règles d'accès.
- Une fiche de compteurs par compte (collection `achievementprogress`), tenue par `server/function/achievementManager.ts`. Le manager débloque, notifie et émet en temps réel sur `/social`.
- Les événements viennent de points de branchement existants : fin d'émission, résultats de question, Masque-mot, solo, créations, modération, amis.
- Côté client : un store, l'éditeur d'avatar cadenassé, une page des succès, une annonce, et un onglet admin.

**Tech Stack :** Express + Socket.io + Mongoose (serveur, tests vitest), React 18 + Vite + MUI 6 (client), `shared-types/` (alias commun).

**Spec :** `docs/superpowers/specs/2026-12-09-succes-cosmetiques-design.md`

## Global Constraints

- **Seuls les comptes connectés progressent.** Un invité n'a accès qu'aux pièces libres.
- **Tous les compteurs partent de zéro**, sauf l'ancienneté, calculée sur `users.createdAt`.
- **Un succès débloqué le reste**, même si le compteur baisse ou si la pièce change de statut.
- **Super-admin (`role === "superadmin"`)** : toutes les pièces, sans condition.
- **Seuls l'accessoire, le motif et la forme 5 (point d'interrogation, tâche 8) sont soumis au catalogue.** Les formes 0 à 4, les yeux, les bouches et les couleurs sont toujours libres.
- **Pièces libres** :
  - accessoires 0 Aucun, 1 Chapeau de fête, 3 Lunettes, 5 Casquette, 6 Nœud, 9 Moustache, 10 Fleur, 13 Bonnet, 19 Bandeau, 23 Écharpe, 27 Bonnet de Père Noël ;
  - motifs 0 Aucun, 1 Taches, 2 Marinière, 3 Pois.
- **Nouveaux dessins** : accessoires 24 Micro, 25 Badge fondateur, 26 Pinceau, 27 Bonnet de Père Noël (libre) ; motif 8 Doré.
- **Pièces réservées** : accessoires 2 Couronne (clé `crown`), 25 Badge fondateur (`founder`), 26 Pinceau (`brush`).
- **Catalogue des succès** (id, compteur, palier, récompense) :

  | id | compteur | palier | récompense |
  |---|---|---|---|
  | `played1` | `played` | 1 | accessoire 4 Casque audio |
  | `played10` | `played` | 10 | accessoire 20 Casquette à hélice |
  | `played50` | `played` | 50 | motif 4 Ventre |
  | `wins1` | `wins` | 1 | accessoire 8 Haut-de-forme |
  | `wins10` | `wins` | 10 | accessoire 16 Lunettes de soleil |
  | `wins50` | `wins` | 50 | accessoire 22 Casque de viking |
  | `teamWins10` | `teamWins` | 10 | motif 7 Trempé |
  | `duel1` | `rankedDuelWins` | 1 | accessoire 18 Masque de héros |
  | `masqueMot1` | `masqueMotPlayed` | 1 | accessoire 17 Monocle |
  | `masqueMotPerfect` | `masqueMotPerfect` | 1 | accessoire 7 Auréole |
  | `training1` | `trainings` | 1 | accessoire 15 Cache-œil |
  | `challenge1` | `challenges` | 1 | accessoire 11 Cornes |
  | `quizz1` | `quizzCreated` | 1 | accessoire 14 Chapeau de sorcier |
  | `emission1` | `emissionsCreated` | 1 | accessoire 24 Micro |
  | `question1` | `questionsApproved` | 1 | accessoire 21 Toque de chef |
  | `friends3` | `friends` | 3 | accessoire 12 Antennes |
  | `correct100` | `correctAnswers` | 100 | motif 5 Tigre |
  | `correct1000` | `correctAnswers` | 1000 | motif 8 Doré |
  | `senior1y` | `seniorityDays` (calculé) | 365 | motif 6 Étoiles |

- **Partie jouée** : une émission de salon terminée normalement (`emission:finished`), avec au moins 2 joueurs ou équipes.
  - Le compte y figure comme joueur, pas comme présentateur ni arbitre.
  - Il est **connecté au salon à la fin, ou a été éliminé avant**. Parti en cours de route : rien.
  - Exclus : Masque-mot (compteurs propres), duel classé (compté par `duelRoom`), duel entre amis (`room.friendDuel`, rien ne compte).
- **Victoire** : rang 1 du classement final (`buildFinalRanking`), égalité comprise. En équipe, chaque membre de l'équipe gagnante compte une victoire, plus une `teamWins`.
- **Duel classé** :
  - le gagnant (forfait de l'adversaire compris) compte `played`, `wins` et `rankedDuelWins` ;
  - le perdant non forfaiteur compte `played` ;
  - le forfaiteur ne compte rien ;
  - match nul : `played` pour les deux.
- **Bonnes réponses** : les réponses justes d'un compte en salon ou en duel classé, créditées en fin de partie et seulement si la partie compte comme jouée pour lui.
  - En équipe, le membre qui a envoyé la réponse est crédité.
  - Une correction d'arbitre compte.
  - Le solo ne compte pas.
- **Masque-mot** : `masqueMotPlayed` +1 pour les deux partenaires à la fin normale. `masqueMotPerfect` +1 si toutes les manches sont trouvées et qu'il y en a au moins 10.
- **Entraînement** : +1 à la première réponse d'une série.
- **Défi** : +1 à la tentative terminée (`finishedAt` posé).
- **Quizz et émissions créés** : +1 à chaque création réussie.
- **Questions validées** : +1 la première fois qu'une question est approuvée.
- **Amis** : +1 pour chacun des deux comptes à chaque amitié acceptée. Jamais de décrément.
- **Doublons** : une fin d'émission n'est comptée qu'une fois par lancement (drapeau remis à zéro par `restart`).
- **Événements** :
  - temps réel `achievement:unlocked { id }` via `emitToUser` ;
  - notification de type `achievement_unlocked` (« Succès débloqué : <libellé> ») ;
  - pour une pièce donnée par l'admin, `cosmetic_granted` (« Tu as reçu <pièce> ! »).
- **Conventions** (CLAUDE.md) :
  - français partout ;
  - notifications via `toast` ;
  - raccourcis via `useHotkey`, listés dans l'aide `?` ;
  - URLs dans `client/src/routes.ts` ;
  - jamais de classe CSS en `ad…` ;
  - framer-motion hors du chunk principal ;
  - `git add` fichier par fichier : `server/dist/` et `mcp/` ne doivent jamais être commités.

## Review Focus

1. **Un joueur qui quitte avant la fin** ne doit rien compter, même s'il figure encore dans le classement final. Test dans la tâche 4.
2. **Un avatar déjà enregistré** avec une pièce devenue verrouillée (compte « user » en prod) doit s'afficher et se relire avec « Aucun » à la place, sans erreur au chargement. Test dans la tâche 3.
3. **Le client du compte qui synchronise l'avatar du navigateur** (`AvatarAccountSync`) ne doit pas déclencher de 400 en boucle s'il contient une pièce verrouillée. Traité dans la tâche 6.
4. **Une relance d'émission** (`restart`) ne doit pas recompter la fin précédente, et une émission terminée deux fois de suite (rejoué) ne doit pas compter double. Test dans la tâche 4.
5. **Un invité** qui envoie `player:setAvatar` avec la couronne doit voir son accessoire ramené à 0. Test dans la tâche 3.

---

### Tâche 1 : catalogue et règles d'accès (`shared-types`)

**Files :**
- Create: `shared-types/achievements.ts` (et son export dans l'index de `shared-types` s'il y en a un)
- Modify: `shared-types/avatar.ts` (`AVATAR_OPTION_COUNTS` accessoire 28, motif 9 ; `defaultAvatar`)
- Test: `server/function/achievementsCatalog.test.ts`

**Interfaces — Produces :**
- `type AchievementCounter = "played" | "wins" | "teamWins" | "rankedDuelWins" | "masqueMotPlayed" | "masqueMotPerfect" | "trainings" | "challenges" | "quizzCreated" | "emissionsCreated" | "questionsApproved" | "friends" | "correctAnswers" | "seniorityDays"`
- `type PieceRef = { trait: "accessory" | "pattern"; index: number }`
- `type ReservedKey = "crown" | "founder" | "brush"`
- `ACHIEVEMENTS: readonly { id: string; counter: AchievementCounter; threshold: number; label: string; reward: PieceRef }[]` : la table des Global Constraints. `label` en français : « Jouer 10 parties », « Gagner une partie », « Un an sur Quizzy »…
- `RESERVED_PIECES: Record<ReservedKey, PieceRef & { label: string }>`
- `FREE_PIECES: { accessory: number[]; pattern: number[] }`
- `type PieceAccess = { unlocked: string[]; grants: ReservedKey[]; superadmin: boolean } | null` (`null` = invité)
- `pieceStatus(ref: PieceRef): { kind: "free" } | { kind: "achievement"; achievementId: string } | { kind: "reserved"; key: ReservedKey }`
- `canUsePiece(access: PieceAccess, ref: PieceRef): boolean`
- `restrictAvatar(avatar: AvatarConfig, access: PieceAccess): AvatarConfig` : tout accessoire ou motif interdit passe à 0.
- `newlyReached(counters: Partial<Record<AchievementCounter, number>>, unlocked: string[]): string[]` : ids des succès atteints et pas encore débloqués.

- [ ] **Step 1 : écrire les tests.**
  - Chaque `reward` d'`ACHIEVEMENTS` et chaque pièce réservée est à un index < `AVATAR_OPTION_COUNTS[trait]`.
  - Aucune pièce n'a deux statuts.
  - `canUsePiece(null, {accessory 2})` vaut faux, `canUsePiece(null, {accessory 1})` vrai.
  - `canUsePiece({ unlocked: ["wins1"], grants: [], superadmin: false }, {accessory 8})` vaut vrai, et `{accessory 16}` faux.
  - `grants: ["crown"]` donne accès à l'accessoire 2. `superadmin: true` donne accès à tout.
  - `restrictAvatar` d'un avatar `{ accessory: 2, pattern: 6, eyes: 9 }` pour un invité donne `{ accessory: 0, pattern: 0, eyes: 9 }`.
  - `newlyReached({ wins: 10 }, ["wins1"])` vaut `["wins10"]`.
  - `defaultAvatar(p).accessory` est toujours une pièce libre : sur 200 pseudos, `pieceStatus` vaut `free`. Les autres traits ne changent pas pour un pseudo dont l'accessoire était déjà libre.
- [ ] **Step 2 :** `cd server && PORT=3999 npx vitest run function/achievementsCatalog.test.ts`. Échec attendu : module absent.
- [ ] **Step 3 : implémenter.** Dans `defaultAvatar`, après le tirage, un accessoire non libre devient 0. Le hachage n'est pas modifié, pour que les autres traits restent identiques.
- [ ] **Step 4 :** test vert. `cd server && npm run typecheck` et `cd client && npx tsc -b` (le client lit `AVATAR_OPTION_COUNTS`).
- [ ] **Step 5 : commit** `feat(succès): catalogue des succès et règles d'accès aux pièces`.

### Tâche 2 : dessiner les 5 nouvelles pièces

**Files :**
- Create: `client/src/component/Avatar/svg/accessoire/24-micro.svg`, `25-badge-fondateur.svg`, `26-pinceau.svg`, `27-bonnet-pere-noel.svg`, `client/src/component/Avatar/svg/motif/8-dore.svg`
- Modify: `client/src/component/Avatar/Avatar.tsx` (`AVATAR_LABELS` : « Micro », « Badge fondateur », « Pinceau », « Bonnet de Père Noël », « Doré »)

**Interfaces — Consumes :** les compteurs de la tâche 1 (28 accessoires, 9 motifs).

- [ ] **Step 1 :** lire `client/src/component/Avatar/svg/LISEZMOI.md` et 3 accessoires existants (dont `2-*.svg` couronne et `4-*.svg` casque audio) pour le style : trait `#1f2937`, pas d'`id`, viewBox 100×100.
  - **Micro** : micro de présentateur tenu ou posé à côté de la bouche, avec grille et manche.
  - **Badge fondateur** : médaille ou écusson épinglé, avec un « ? » vert `#22c55e` (le logo).
  - **Pinceau** : pinceau posé sur l'oreille ou derrière la tête, avec une goutte de peinture colorée.
  - **Bonnet de Père Noël** : bonnet rouge à bord de fourrure blanche, pointe retombante terminée par un pompon blanc.
  - **Doré** : paillettes et reflets or (`#facc15`, `#eab308`, éclats blancs) sur tout le carré, découpés par le masque du corps comme les autres motifs.
- [ ] **Step 2 : vérifier le rendu.** Une page temporaire `client/avatar-check.html` + `.tsx` affiche les 5 pièces sur 3 formes et 2 couleurs. Capture avec Edge headless, ou Playwright si Edge est absent. Supprimer ensuite la page temporaire. En dev, aucun avertissement `[Avatar]` ne doit apparaître dans la console.
- [ ] **Step 3 :** `cd client && npx tsc -b && npm run build`.
- [ ] **Step 4 : commit** `feat(avatar): micro, badge fondateur, pinceau, bonnet de Père Noël et motif doré`.

### Tâche 3 : fiche de compteurs, déblocage, accès et validation des avatars (serveur)

**Files :**
- Create: `server/Collection/achievementProgress.ts` (modèle `AchievementProgressModel`)
- Create: `server/function/achievementManager.ts`
- Modify: `server/Collection/notification.ts` (types `achievement_unlocked`, `cosmetic_granted`)
- Modify: `server/routes/userRoutes.ts` (`PUT /user/avatar`, `GET /user/avatar`, nouvelle route `GET /user/achievements`)
- Modify: `server/function/userManager.ts` (lecture d'avatar), `server/GameFunction/room.ts` (`setAvatar` l.302, création du joueur l.253)
- Modify: `server/social/socialSocket.ts` (connexion : `checkSeniority`)
- Test: `server/function/achievementManager.test.ts`, plus des tests de route ou de `room.setAvatar` sur le modèle des tests existants

**Interfaces :**
- Consumes : tâche 1.
- Produces :
  - document `{ user_id: number (unique), counters: Partial<Record<AchievementCounter, number>>, unlocked: { id: string; at: Date }[], grants: ReservedKey[] }`.
  - `achievementManager.increment(userId: number, counter: AchievementCounter, by = 1): Promise<string[]>` : `$inc` atomique (upsert), puis `newlyReached`, puis `$push` des nouveaux ids avec leur date (sans doublon, même en cas d'appels concurrents). Pour chaque nouveau succès : notification `achievement_unlocked` et `emitToUser(userId, "achievement:unlocked", { id })`. Renvoie les ids débloqués. Sans effet si `by <= 0`. Ne lève jamais d'exception : erreur journalisée par `logger`, car un succès raté ne doit pas casser une partie.
  - `achievementManager.incrementMany(entries: { userId: number; counter: AchievementCounter; by?: number }[]): Promise<void>`.
  - `achievementManager.getAccess(userId: number | undefined): Promise<PieceAccess>`, avec un cache mémoire par compte, invalidé par `increment`, par `setGrants` et au changement de rôle. Superadmin selon `users.role`.
  - `achievementManager.checkSeniority(userId: number): Promise<void>` : `seniorityDays` = jours depuis `users.createdAt`, débloque `senior1y` si besoin.
  - `achievementManager.summary(userId: number): Promise<{ counters; unlocked; grants; superadmin }>`, où `counters.seniorityDays` est calculé.
  - `achievementManager.setGrants(userId: number, grants: ReservedKey[]): Promise<void>` : enregistre, notifie `cosmetic_granted` pour chaque pièce ajoutée (« Tu as reçu la couronne ! »), émet `achievement:unlocked` avec `{ grant: key }`. Si l'avatar enregistré porte une pièce retirée, il est réécrit avec `restrictAvatar`.
  - `GET /user/achievements` (authentifié) renvoie `summary` et appelle d'abord `checkSeniority`.

- [ ] **Step 1 : écrire les tests** (Mongo en mémoire ou mocks, comme `challengeManager.test.ts`).
  - `increment(1, "wins")` ×10 débloque `wins1` puis `wins10`, une seule fois chacun.
  - Deux `increment` concurrents qui franchissent le même palier ne donnent qu'une entrée `unlocked`.
  - `increment` émet `achievement:unlocked` et crée la notification.
  - `getAccess(undefined)` vaut `null`, et un superadmin a `superadmin: true`.
  - `checkSeniority` d'un compte créé il y a 366 jours débloque `senior1y`, à 300 jours non.
  - `setGrants(1, ["crown"])` donne l'accès à l'accessoire 2. Retirer `crown` alors que l'avatar porte l'accessoire 2 réécrit l'avatar avec 0.
  - **Validation des avatars** :
    - `PUT /user/avatar` avec une pièce interdite renvoie 400 avec le message « Cette pièce n'est pas encore débloquée. » ;
    - `room.setAvatar` d'un invité avec `accessory: 2` diffuse `accessory: 0` ;
    - la lecture d'un avatar enregistré `{ accessory: 2 }` d'un compte « user » renvoie `accessory: 0` (Review Focus 2) ;
    - un invité qui envoie la couronne via `player:setAvatar` la voit ramenée à 0 (Review Focus 5).
- [ ] **Step 2 :** lancer les tests et constater l'échec (module absent).
- [ ] **Step 3 : implémenter.**
  - La validation applique `restrictAvatar` après `sanitizeAvatar`, partout où un avatar est écrit ou diffusé : `PUT`, `setAvatar`, création du joueur via `tryConnect`, et lecture par `userManager`. `PUT` refuse avec 400 plutôt que de corriger.
  - Ajouter les deux types de notification à l'enum du schéma, et leur icône dans la cloche (`client/src/component/NotificationBell/`, même logique que les types existants), avec l'action « Voir » vers la page des succès (route posée à la tâche 7 : en attendant, `ROUTES.profile`).
- [ ] **Step 4 :** tests ciblés, puis `cd server && PORT=3999 npx vitest run` et `npm run typecheck`.
- [ ] **Step 5 : commit** `feat(succès): compteurs, déblocage et validation des pièces côté serveur`.

### Tâche 4 : compter les parties de salon, les duels classés et les bonnes réponses

**Files :**
- Create: `server/function/achievementGame.ts` (fonctions pures de comptage)
- Create: `server/function/correctAnswers.ts` (traduction serveur des `*:result` en joueurs justes, miroir de `client/src/fx/outcomes.ts`)
- Modify: `server/Class/Thread/_Thread.ts` (`io` intercepté, suivi de l'émetteur des réponses d'équipe, enregistrement en fin d'émission, drapeau remis à zéro par `restart`)
- Modify: `server/Class/Thread/EmissionStepRunner.ts` (point d'appel après `emission:finished`, à côté de `onEmissionFinished`)
- Modify: `server/GameFunction/duelRoom.ts` (comptage du duel classé dans `onEmissionFinished` : gagnant, forfait)
- Modify: `server/Class/Room.ts` et `server/GameFunction/room.ts` (`room.friendDuel` posé à la création si `data.friendDuel === true`), `client/src/pages/Game/Duo/DuelSetup.tsx` (envoie `friendDuel: true` pour un duel entre amis)
- Test: `server/function/achievementGame.test.ts`, `server/function/correctAnswers.test.ts`, et un bloc dans `server/Class/Thread/_Thread.test.ts`

**Interfaces :**
- Consumes : `achievementManager.incrementMany` (tâche 3).
- Produces :
  - `correctPlayers(event: string, payload: unknown): string[]` : les noms ou ids d'équipe jugés justes. Couvre les mêmes événements que `onOutcomes`, sauf Masque-mot :
    - List et Points : `answers[].correct` ;
    - BR : survécus ;
    - Phare Ouest : `answers[].correct` ;
    - Cinq Étages, Conquête, Grid, Pick & Ban, Timer et Duel : `correct` ;
    - 9 points : `reveal.winner` ;
    - Joker : `raw > 0 || total > 0`.
    - Une correction d'arbitre ré-émet le résultat : la dernière émission pour une même question fait foi. Clé = événement + index de question s'il existe ; sinon, cumul simple (*le documenter*).
  - `gameAchievementEntries(input: { players: { name: string; userId?: number; stillHere: boolean; eliminated: boolean; teamOf?: string }[]; ranking: { name: string; rank: number }[]; correctByPlayer: Record<string, number>; teams: boolean }): { userId: number; counter: AchievementCounter; by?: number }[]`. Applique les règles « partie jouée », « victoire » et « bonnes réponses » des Global Constraints. Les noms du classement peuvent être des ids d'équipe, développés vers leurs membres par `teamOf`.

- [ ] **Step 1 : écrire les tests purs.**
  - 3 joueurs comptes, `a` rang 1, `b` rang 2, `c` parti (`stillHere: false`, `eliminated: false`) : `a` reçoit `played` et `wins`, `b` reçoit `played`, `c` rien (Review Focus 1).
  - Un éliminé non présent reçoit `played`.
  - Égalité au rang 1 : deux `wins`.
  - Équipe `team-rouge` gagnante (membres `a`, `b`) : `wins` et `teamWins` pour les deux.
  - Un invité (sans `userId`) n'apparaît jamais.
  - `correctByPlayer: { a: 3 }` donne `{ counter: "correctAnswers", by: 3 }` pour `a`, mais rien pour `c` parti.
  - Partie à un seul joueur ou une seule équipe : aucune entrée.
  - `correctPlayers` : un cas par événement.
- [ ] **Step 2 : écrire les tests `_Thread`.**
  - Une émission terminée appelle `incrementMany` une fois.
  - Après `restart` puis une nouvelle fin, l'appel se refait une fois, et pas deux (Review Focus 4).
  - Rien pour un salon `friendDuel`, pour une émission Masque-mot, ni pour un salon `duel`.
  - Duel classé (`duelRoom`) : le gagnant reçoit `played`, `wins` et `rankedDuelWins` ; un forfaiteur ne reçoit rien ; match nul : `played` pour les deux.
- [ ] **Step 3 :** lancer les tests et constater l'échec.
- [ ] **Step 4 : implémenter.**
  - Thread construit un `io` intercepté, passé aux moteurs à la place de `io`. Un `Proxy` sur `to()/in()` appelle `correctPlayers` sur chaque `emit` de résultat, puis transmet l'appel tel quel.
  - Thread retient, pour chaque acteur d'équipe, le pseudo du dernier membre qui a envoyé une réponse (là où `actorOf` traduit les actions). Les bonnes réponses d'une équipe sont créditées à ce pseudo.
  - Le compteur se remet à zéro au lancement et sur `restart`.
  - En fin d'émission (`emission:finished`), Thread construit l'entrée de `gameAchievementEntries` : joueurs, comptes, présence (socket connecté), éliminés de l'émission, `teamOf` d'après les équipes formées, classement de `buildFinalRanking`. Il appelle `incrementMany` sans `await` bloquant (`void … .catch(logger)`).
  - Pas d'appel si le salon est `duel`, `friendDuel`, ou si l'émission est un Masque-mot.
  - Le duel classé compte dans `duelRoom.ts`, avec le gagnant et `forfeitLoser`. Bonnes réponses : utiliser `correctByPlayer` exposé par Thread (`thread.correctAnswersSnapshot()`).
- [ ] **Step 5 :** suite serveur complète et `npm run typecheck`. Côté client, `npx tsc -b`.
- [ ] **Step 6 : commit** `feat(succès): parties, victoires, duels classés et bonnes réponses comptés en fin de partie`.

### Tâche 5 : Masque-mot, solo, créations, modération et amis

**Files :**
- Modify: `server/Class/MasqueMot/MasqueMotGame.ts` (fin normale : `masqueMotPlayed` pour les deux comptes, `masqueMotPerfect` si toutes les manches sont trouvées et `rounds >= 10`)
- Modify: `server/function/trainingPlay.ts` (`answerTraining` : +1 `trainings` à la première réponse d'une série, si `userId`)
- Modify: `server/function/challengePlay.ts` (là où `finishedAt` est posé, l.69 : +1 `challenges`)
- Modify: `server/routes/quizzRoutes.ts` (créations l.77 et l.116 : `quizzCreated`), `server/routes/emissionRoutes.ts` (l.76 : `emissionsCreated`)
- Modify: `server/function/questionManager.ts` (`approveQuestion` : +1 `questionsApproved` pour l'auteur, la première fois seulement, via un champ `approvalCounted: true` sur la question)
- Modify: `server/function/friendshipManager.ts` (`acceptRequest` : +1 `friends` pour les deux comptes)
- Test: dans les fichiers de test existants de chacun (`trainingPlay.test.ts`, `challengePlay.test.ts`, `challengeManager.test.ts`…), ou un `achievementHooks.test.ts` qui mocke `achievementManager`

**Interfaces — Consumes :** `achievementManager.increment` (tâche 3). Le moteur Masque-mot a besoin des `userId` des deux joueurs : Thread les lui passe, comme il passe déjà les pseudos.

- [ ] **Step 1 : écrire les tests.** Pour chaque branchement, `increment` est appelé avec le bon compteur et le bon compte, et pas appelé pour un invité.
  - Une 2ᵉ réponse de la même série d'entraînement n'incrémente pas.
  - Une 2ᵉ approbation de la même question n'incrémente pas.
  - Masque-mot 10 manches toutes trouvées : `masqueMotPerfect` pour les deux. 9 manches toutes trouvées : non. Partie interrompue (`aborted`) : rien.
- [ ] **Step 2 :** lancer les tests et constater l'échec.
- [ ] **Step 3 :** implémenter. Chaque appel se fait sans bloquer la réponse HTTP ni le moteur : `void achievementManager.increment(...)`.
- [ ] **Step 4 :** suite serveur complète et `npm run typecheck`.
- [ ] **Step 5 : commit** `feat(succès): Masque-mot, solo, créations, questions validées et amis`.

### Tâche 6 : côté client — store, éditeur cadenassé, annonce

**Files :**
- Create: `client/src/component/Achievements/achievementStore.ts` (store module, comme `socialStore.ts`)
- Modify: `client/src/component/Friends/socialStore.ts` (écoute `achievement:unlocked`)
- Modify: `client/src/component/Avatar/AvatarEditor.tsx`, `client/src/component/Avatar/avatarAccount.ts` (`AvatarAccountSync`)
- Modify: `client/src/component/FinalRanking/FinalRanking.tsx` (signale la cérémonie en cours)

**Interfaces :**
- Consumes : `GET /user/achievements` (tâche 3), `canUsePiece`, `pieceStatus`, `restrictAvatar`, `ACHIEVEMENTS`, `RESERVED_PIECES` (tâche 1).
- Produces :
  - `useAchievements(): { summary: AchievementSummary | null; access: PieceAccess; reload(): void }` (invité : `access = null`, `summary = null`) ;
  - `setCeremonyActive(active: boolean)` ;
  - le type `AchievementSummary` dans `shared-types/achievements.ts`.

- [ ] **Step 1 : le store.** Il charge le résumé à la connexion, au retour sur l'onglet et sur `achievement:unlocked`.
  - À chaque `achievement:unlocked`, il affiche `toast.success` avec le titre « Succès débloqué ! », le libellé du succès (ou « Tu as reçu <pièce> ! » pour `grant`), `celebrate: true` et l'action « Voir » vers la page des succès (`ROUTES.profile` en attendant la tâche 7). Il joue le son `fanfare`.
  - Pendant la cérémonie, l'annonce est mise en file et part à `setCeremonyActive(false)`. `FinalRanking` appelle `setCeremonyActive(true)` au début de la mise en scène, et `false` à la fin, à « Passer » et au démontage.
- [ ] **Step 2 : l'éditeur.**
  - Une pièce `achievement` non accessible est affichée grisée avec un cadenas (icône `@mui/icons-material/Lock` importée par chemin) et une infobulle du libellé du succès. Pour un invité, l'infobulle ajoute « Crée un compte pour débloquer ». Elle ne peut pas être choisie, ni au clic ni avec ← →, qui sautent les pièces verrouillées.
  - Une pièce `reserved` non accessible n'apparaît pas du tout.
  - Le bouton aléatoire tire parmi les pièces accessibles.
  - `AvatarAccountSync` applique `restrictAvatar(avatar, access)` avant d'envoyer l'avatar du navigateur au compte (Review Focus 3). L'éditeur applique aussi `restrictAvatar` à l'avatar mémorisé localement s'il contient une pièce devenue inaccessible.
- [ ] **Step 3 : vérifier.**
  - `cd client && npx tsc -b && npm run lint` (aucune erreur nouvelle) `&& npm run build`.
  - Contrôle visuel de l'éditeur, invité puis compte `Dev` (superadmin : tout déverrouillé), dans `/profil/modifier`, avec Playwright et une capture.
- [ ] **Step 4 : commit** `feat(succès): éditeur d'avatar cadenassé et annonce des succès`.

### Tâche 7 : page des succès, onglet admin des pièces, documentation

**Files :**
- Create: `client/src/pages/Profil/Achievements.tsx` (+ `Achievements.css`, préfixe `ach`)
- Create: `client/src/pages/Admin/AdminCosmetics.tsx`
- Modify: `client/src/routes.ts` (`achievements: "/profil/succes"`, `adminCosmetics: "/admin/pieces"`), le routeur (`main.tsx`), `client/src/pages/Profil/Profil.tsx` (lien « Mes succès »), `AdminShell` (onglet « Pièces », super-admin seulement)
- Modify: `server/routes/adminRoutes.ts` (`GET /admin/cosmetics/:userId`, `PUT /admin/cosmetics/:userId { grants: ReservedKey[] }`, super-admin seulement, valeurs validées contre `RESERVED_PIECES`)
- Modify: `client/src/fx/GlobalShortcuts.tsx` (aide `?` : `G` puis `a` vers les succès, si la lettre est libre ; sinon en choisir une libre et le noter), `CLAUDE.md` (section « Succès et cosmétiques »)
- Test: un test serveur de `PUT /admin/cosmetics` (403 pour un admin simple, 400 pour une clé inconnue)

**Interfaces — Consumes :** `useAchievements` (tâche 6), `achievementManager.setGrants` et `summary` (tâche 3).

- [ ] **Step 1 : test serveur des routes admin**, voir rouge, implémenter, voir vert.
- [ ] **Step 2 : page des succès.**
  - En tête, le nombre de succès débloqués sur le total.
  - Une carte par succès, dans l'ordre d'`ACHIEVEMENTS` : libellé, barre de progression `min(compteur, palier) / palier`, aperçu de la pièce sur l'avatar du joueur (`AvatarSvg` avec la pièce appliquée), date de déblocage ou cadenas.
  - En bas, une section « Pièces spéciales » avec les seules pièces réservées possédées. Sans pièce réservée, la section n'apparaît pas.
  - Pour un invité : l'invitation à créer un compte.
  - Lien depuis la page profil. Remplacer les `ROUTES.profile` provisoires des tâches 3 et 6 par `ROUTES.achievements`.
- [ ] **Step 3 : onglet admin « Pièces ».** Recherche de joueur au fil de la frappe (réutiliser celle de l'onglet Admins), puis trois cases Couronne, Badge fondateur et Pinceau, avec aperçu. Chaque changement enregistre par `PUT` et affiche un `toast.success`.
- [ ] **Step 4 : documentation.** Raccourci dans l'aide `?`, et paragraphe CLAUDE.md : catalogue dans `shared-types/achievements.ts`, compteurs, points de branchement, règle « nouvelle pièce = statut dans le catalogue », validation serveur.
- [ ] **Step 5 : vérifier.**
  - `cd client && npx tsc -b && npm run lint && npm run build`, puis la suite serveur.
  - Contrôle visuel avec Playwright :
    - la page des succès du compte `Dev` ;
    - celle d'un compte neuf, après une partie de salon à 2 joueurs (bot ou second onglet), avec le toast « Succès débloqué ! » après la cérémonie ;
    - l'onglet admin.
- [ ] **Step 6 : commit** `feat(succès): page des succès et attribution des pièces spéciales`.

### Tâche 8 : mission cachée « 100 % » et forme point d'interrogation

**Files :**
- Modify: `shared-types/achievements.ts`
  - `PieceRef.trait` accepte aussi `"shape"` ;
  - `FREE_PIECES.shape = [0, 1, 2, 3, 4]` ;
  - nouveau succès `{ id: "complete", counter: "completed", threshold: 1, label: "100 %", reward: { trait: "shape", index: 5 }, hidden: true }`, où `hidden?: boolean` est ajouté au type et `"completed"` à `AchievementCounter` ;
  - `restrictAvatar` traite aussi la forme.
- Modify: `shared-types/avatar.ts` (`AVATAR_OPTION_COUNTS.shape` 6 ; `defaultAvatar` ne tire que parmi les formes libres, avec `DEFAULT_AVATAR_COUNTS.shape` déjà à 4, inchangé)
- Create: `client/src/component/Avatar/svg/corps/5-point-interrogation.svg` ; libellé « Point d'interrogation » dans `AVATAR_LABELS.shape`
- Modify: `server/function/achievementManager.ts` : après tout déblocage, si tous les succès non cachés sont débloqués et pas `complete`, débloquer `complete`, avec notification et événement comme les autres.
- Modify: la page des succès et l'éditeur (tâches 6 et 7) : un succès `hidden` non débloqué n'est pas affiché, et sa pièce non plus. Une fois débloqué, il est affiché comme les autres, avec la mention « Mission cachée ».
- Test: `server/function/achievementsCatalog.test.ts`, `server/function/achievementManager.test.ts`

**Interfaces — Consumes :** tâches 1, 3, 6 et 7.

- [ ] **Step 1 : écrire les tests.**
  - `pieceStatus({ trait: "shape", index: 5 })` vaut `achievement` `complete`, et les formes 0 à 4 sont libres.
  - `restrictAvatar({ shape: 5 }, null)` donne `shape: 0`.
  - Un compte qui a tous les succès sauf `senior1y` n'a pas `complete`. Quand `checkSeniority` débloque `senior1y`, `complete` est débloqué dans la foulée, une seule fois.
  - Le test de couverture inclut la forme.
- [ ] **Step 2 :** lancer les tests et constater l'échec.
- [ ] **Step 3 : dessiner la forme.**
  - Un corps en point d'interrogation, dans l'esprit du logo et de l'animateur Quizzy (`client/src/component/Host/hosts/quizzy/`), mais avec la couleur du joueur (`var(--av-body)`, `var(--av-dark)`) et le trait `#1f2937` des autres corps.
  - Le visage (`visage`, yeux, bouche) doit tomber sur la partie haute de la boucle, et les motifs sont découpés par ce fichier, comme pour les autres formes.
  - Vérifier le rendu avec quelques yeux, bouches, accessoires et motifs (capture, comme à la tâche 2). Ajuster si les accessoires flottent trop, ou documenter la limite.
- [ ] **Step 4 :** implémenter, puis tests verts, suite serveur, `npm run typecheck`, `cd client && npx tsc -b && npm run lint && npm run build`.
- [ ] **Step 5 :** paragraphe CLAUDE.md mis à jour (mission cachée).
- [ ] **Step 6 : commit** `feat(succès): mission cachée 100 % et forme point d'interrogation`.
