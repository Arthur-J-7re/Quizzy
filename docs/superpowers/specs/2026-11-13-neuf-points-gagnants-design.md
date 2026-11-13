# « Les 9 points gagnants » : moteur buzzer + type de quizz `NINE_POINTS`

Date : 2026-11-13 — statut : en attente de validation

## Intention

La première manche du blueprint QPUC (`shared-types/emission.ts`, étape « Les 9 points gagnants ») tourne aujourd'hui sur `ListGame` : tout le monde répond à chaque question, 1 pt fixe, fin quand les questions sont épuisées. Ça ne ressemble pas à l'émission. On veut un moteur fidèle : buzzer, un seul joueur qui a la main, barème 1-2-3 puis 2 puis 3, qualification à 9 points.

## Objectifs

- Nouveau moteur serveur `NinePointsGame` avec buzzer arbitré côté serveur (websocket).
- Fonctionne **avec et sans présentateur** : bascule sur `room.withPresentator` (option `hostModeEnabled` de l'émission), comme `TimerGame` / `FaceAFaceDuelGame`.
- Nouveau type de quizz `NINE_POINTS`, sélectionnable uniquement depuis l'étape du blueprint QPUC (même principe que `COUP_PAR_COUP`).
- Le classement de fin de manche = ordre de qualification, pour que « Le 4 à la suite » (`activePlayersInLastRankingOrder`) récupère le bon ordre de passage.

## Non-objectifs

- Compensation de la latence réseau entre joueurs (premier buzz *reçu* par le serveur gagne).
- Habillage visuel QPUC (DA) : sujet séparé.
- Mode d'étape générique « buzzer » réutilisable hors blueprint.
- Lecture progressive du texte de la question (« question à tiroir ») côté client.

## Anti-objectifs

- Un buzz qui part chez deux joueurs à la fois (double main) : inacceptable.
- Une manche qui se bloque sans erreur visible (cf. bug historique du `forcedType` Coup par Coup dans `_Thread.startList`).

## Règles du jeu (validées)

Déroulé d'une question :

1. La question s'affiche. **Sans présentateur** : texte envoyé à tous. **Avec présentateur** : texte envoyé uniquement au présentateur (il le lit à voix haute), les joueurs voient « Question N » + valeur en jeu. Les buzzers s'ouvrent.
2. Premier `buzz` reçu par le serveur : ce joueur a la main, buzzers fermés pour les autres. **7 s** pour répondre.
   - Sans présentateur : il tape sa réponse, vérification automatique (`verify`, comme `ListGame`).
   - Avec présentateur : il répond à voix haute, le présentateur envoie `hostJudge` correct/wrong.
3. Bonne réponse : il marque la valeur en jeu, question suivante.
4. Mauvaise réponse ou 7 s écoulées : ce joueur est exclu des buzzers **pour cette question**, buzzers rouverts pour les autres joueurs en lice.
5. Personne ne trouve (tous les joueurs en lice exclus, ou **15 s** sans buzz depuis la (ré)ouverture) : révélation de la réponse, question suivante.
6. Un joueur atteint ou dépasse 9 points : **qualifié**, il ne joue plus (ne peut plus buzzer). La manche s'arrête quand le nombre de qualifiés = `outputCount` de l'étape.

Barème :

- Tant que personne n'est qualifié : valeur selon la position de la question dans le quizz, cycle **1, 2, 3, 1, 2, 3…** (index 0 → 1 pt). Le niveau de difficulté est ignoré ; c'est au créateur d'ordonner ses questions facile/moyen/difficile.
- Dès qu'au moins 1 joueur est qualifié : toutes les questions valent **2**.
- Dès qu'il ne reste que **2 joueurs en lice** (non qualifiés) : toutes valent **3**.
- Le cycle avance à chaque question, même non trouvée.
- Pas de points négatifs. Dépasser 9 (ex. 8 + 3 = 11) ne change rien d'autre.

Fin anticipée (questions épuisées avant `outputCount` qualifiés) : on complète avec les joueurs en lice par score décroissant ; égalité départagée par l'ordre d'atteinte de ce score (le premier à l'avoir atteint passe devant).

Classement final transmis à `finishWith` : qualifiés dans l'ordre de qualification, puis les autres (comblés puis éliminés) par la règle ci-dessus.

## Approches considérées

- **A. Drapeau d'étape `ninePointsStep`** sur n'importe quel quizz LIST : le moins de code, mais rompt la convention récente « le type du quizz choisit le moteur ».
- **B. Nouveau type de quizz `NINE_POINTS`** (retenue, choix d'Arthur) : cohérent avec `FOUR_IN_A_ROW` / `COUP_PAR_COUP` / `FACE_A_FACE_LIST` ; le moteur est choisi dans `_Thread.startList` au vu de `quizz.mode`.
- **C. Option buzzer dans `ListGame`** : écartée, mélange deux mécaniques opposées (réponse simultanée vs main unique).

## Ce qui est décidé sur le « comment »

### Données (serveur)

- `server/Interface/Quizz.ts` : `QuizzMode.NINE_POINTS = "NINE_POINTS"`.
- `server/Collection/quizz.ts` : discriminator `NinePointsQuizzModel` (`questions: [Number]`). Pas de `scoring` ni `answerDurationMs` configurables : le barème et les délais (7 s / 15 s) sont fixes, constantes dans le moteur.
- `server/function/quizzManager.ts` : create / update / get calqués sur Coup par Coup ; `getListFamilyQuizz` route `NINE_POINTS` ; garde-fou à la création : au moins 30 questions (même seuil que `minQuestionsRequired`).
- Types de questions acceptés : **réponse libre uniquement** : FREE, et DCC jouées de force en Cash (pas de choix Carré/Duo). Soit `forcedType: "CASH"` (cf. `FORCED_TYPE_ALLOWED_MODES`). QCM / VF / INTRUS / FACE_A_FACE refusés : avec un buzzer, une mauvaise réponse publique sur un VF ou un QCM donne des indices aux autres, et à la télé tout se répond à voix haute sans propositions. Vérifié à la création/édition (`assertOnlyNinePointsCompatible`, calqué sur `assertOnlyCoupParCoupCompatible`) ; cascade si une édition de question change son type, comme Coup par Coup. (Décision d'Arthur.)
- Pas d'arbitre (`room.withRef`) sur cette manche en v1 : contester une vérification auto après coup imposerait d'annuler l'exclusion et la réouverture des buzzers. (Mon choix.)

### Moteur

- `server/Class/List/NinePointsGame.ts` (+ `NinePointsGame.test.ts`), même squelette que `ListGame` (préchargement des questions, `setSocketIdResolver`, `onFinished`, `finishWith`), timers via la base existante (`startPhaseTimer`/`clearPhaseTimer`).
- Phases : `open` (buzzers ouverts) → `answering` (un joueur a la main) → `reveal` → question suivante ; `finished`.
- Arbitrage du buzz : Node traite les événements séquentiellement ; `buzz` n'est accepté que si `phase === "open"` et joueur en lice non exclu → passage immédiat en `answering`. Les buzz suivants sont ignorés.
- **Ordre de classement préservé** : `EmissionStepRunner.finalizeStep` re-trie aujourd'hui le classement par score avant de stocker `lastRankingOrder` (≈L164). Un qualifié 2e à 11 pts passerait devant le 1er qualifié à 9 pts. Ajout d'une option à `finishStep` / `finalizeStep` (ex. `{ keepOrder: true }`) qui conserve l'ordre fourni par le moteur ; les autres moteurs ne la passent pas, comportement inchangé. L'élimination par score (`applyStepElimination`) reste correcte telle quelle : un qualifié a ≥ 9, un non-qualifié < 9, et le comblement est déjà trié par score. (Mon choix.)
- `_Thread.startList` : si `quizz.mode === "NINE_POINTS"` → instancie `NinePointsGame` avec `hosted`, `presentatorName`, `qualifyCount = step.outputCount`.

### Websocket

- Nouveaux événements (constantes dans `shared-types`, comme `LIST_EVENTS` / `TIMER_ACTIONS`) :
  - réponse donnée par un joueur qui s'est trompé : visible de tous (sans risque, pas de propositions).
  - actions client → serveur : `buzz`, `answer` (sans présentateur, texte libre), `hostJudge` (présentateur uniquement, vérifié dans le moteur).
  - événements serveur → clients : `state` (phase, joueur qui a la main, exclus, scores, qualifiés, valeur en jeu, deadline), `question` (texte aux joueurs ou au présentateur seul selon le mode), `reveal`, `finished`.
- Branchement dans `server/GameFunction/ThreadFunction.ts` + `room.ts` + `_Thread.ts`, comme `timerHostJudge` / `duelHostJudge`.

### Client

- `NinePointsBoard` (joueur/spectateur) : gros bouton BUZZ, valeur en jeu, tableau des scores avec jauge /9 et marque « qualifié », champ de réponse quand on a la main (sans présentateur), compte à rebours.
- `NinePointsHostView` : texte de la question + réponse attendue, joueur qui a la main, boutons Correct / Faux.
- Sélection du board : là où `Room.tsx` choisit déjà le board LIST/Duel/Timer.
- Création du quizz : réutilise `ListFamilyStepEditor` avec `targetQuizzMode="NINE_POINTS"` ; `StepForm` reçoit un drapeau d'étape `ninePointsStep` qui force ce mode (comme `coupParCoupStep`). Rappel affiché au créateur : « ordonnez vos questions facile → moyenne → difficile ».
- Blueprint QPUC : étape « Les 9 points gagnants » → `ninePointsStep: true` (garde `minQuestionsRequired: 30`).

## Laissé au builder

- Nom exact des événements et forme précise des payloads.
- Mise en page des deux vues (style des boards existants).
- Découpage des tests, en couvrant au minimum : arbitrage du double buzz, exclusion après erreur, timeouts 7 s / 15 s, cycle 1-2-3, bascule 2 pts puis 3 pts, qualification et fin à `outputCount`, comblement par points avec départage, mode présentateur (hostJudge refusé pour un non-présentateur).
