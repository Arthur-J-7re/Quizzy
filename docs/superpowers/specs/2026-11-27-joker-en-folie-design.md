# « Joker en folie » : mode de jeu à jokers + type de quizz `JOKER`

Date : 2026-11-27 — statut : en attente de validation (questions du relecteur intégrées)

## Intention

Un nouveau mode de partie autonome où, en plus de répondre, les joueurs se mettent des bâtons dans les roues avec des jokers (block, steal, x2). La partie enchaîne trois manches de difficulté croissante : un QCM, un QCM de rapidité, puis un buzzer en réponse libre. L'intérêt est l'interaction entre joueurs : anticiper le thème, cibler le leader, se protéger. Les jokers rendus au dernier relancent la partie.

## Objectifs

- Nouveau moteur serveur `JokerGame` (manches + jokers), indépendant des moteurs existants.
- Nouveau type de quizz `JOKER` (famille Liste) : 2/3 de questions à choix, 1/3 de réponses libres.
- Jouable comme **partie autonome** dans un salon (nouveau mode de salon « Joker »).
- Correction **automatique** uniquement.

## Non-objectifs

- Étape d'émission ou modèle d'émission utilisant ce mode.
- Présentateur, arbitre (`withRef`), équipes.
- Jokers dans les autres modes de jeu.
- Compensation de la latence réseau (le premier événement *reçu* par le serveur fait foi, comme au 9 points).
- Barème ou durées configurables par le créateur du quizz (tout est fixe en v1).

## Anti-objectifs

- Un joker consommé sans effet visible, ou un joker perdu alors qu'il devait être rendu (block).
- Deux steals appliqués sur la même question.
- Un buzz qui donne la main à deux joueurs à la fois.
- Une partie qui se bloque sans erreur visible.

## Règles du jeu (validées avec Arthur)

### Déroulé général

- Le quizz est découpé en **trois manches d'un tiers chacune**, dans l'ordre :
  1. **QCM classique** (questions à choix) ;
  2. **QCM rapidité** (questions à choix) ;
  3. **Buzzer** (réponses libres).
- Chaque joueur commence avec **un exemplaire de chaque joker** (1 block, 1 steal, 1 x2).
- La partie se termine quand les questions sont épuisées ; le plus de points gagne.

### Avant chaque question : phase joker (8 s)

- On affiche le **1er tag** de la question (comme le thème du face à face ; « Sans thème » si aucun tag).
- Chaque joueur a **8 s** pour jouer **au plus un joker** sur cette question, ou n'en jouer aucun.
- **block** et **steal** demandent de choisir une cible (un autre joueur).
- **Un seul steal par question** : le premier steal reçu par le serveur est retenu, les suivants sont refusés sur le moment (le joueur garde son joker et peut en choisir un autre dans le temps restant). Si le steal retenu est ensuite annulé par un block, aucun steal ne s'applique sur la question ; les steals refusés ne sont pas repêchés (leurs joueurs n'ont rien perdu). (Mon choix.)
- Un joker joué est consommé, sauf s'il est annulé par un block (il est alors rendu).

### Effets des jokers

- **x2** : double le résultat du joueur sur la question, bonus **et malus** (−1 devient −2).
- **steal** : le voleur prend le résultat de sa cible sur la question, **x2 de la cible compris, malus compris**, en plus de son propre résultat ; la cible marque 0.
- **block** : la cible ne peut pas répondre (ni QCM, ni buzz) sur cette question ; si la cible avait joué un joker, il est **annulé et rendu** (steal compris).

### Barème

| Manche | Bonne réponse | Mauvaise réponse | Pas de réponse |
|---|---|---|---|
| 1. QCM | +1 | 0 | 0 |
| 2. QCM rapidité | +3 / +2 / +1 pour les 3 premières bonnes réponses dans l'ordre d'arrivée, 0 ensuite | −1 | 0 |
| 3. Buzzer | +4 (la question s'arrête) | −1, le joueur ne peut plus buzzer sur cette question | 0 |

- Les jokers s'appliquent sur la ligne du barème (x2 puis steal).
- Manche 3 : 5 s pour taper sa réponse après le buzz ; délai dépassé = mauvaise réponse.

### Recharge

- Toutes les **5 questions**, le joueur **le plus bas au classement** reçoit **un joker tiré au hasard** parmi les trois. On peut cumuler plusieurs exemplaires du même joker.

## Approches considérées

- **A. Moteur dédié `JokerGame`** (retenue, choix d'Arthur) : une classe qui hérite de `PhaseTimerEngine` et gère phase joker → question → résultat pour les trois manches. Réutilise `verify`, les cartes de réponse et le style du buzzer côté client. Tout le risque reste dans le nouveau mode, et les règles des jokers se testent d'un bloc.
- **B. Assembler `ListGame` + un moteur buzzer avec une couche jokers** : plus de réutilisation, mais aucun des deux moteurs ne gère le classement par ordre d'arrivée de la manche 2 ; `NinePointsGame` embarque sa propre logique (qualification, plafond) ; il faudrait des points d'accroche dans deux moteurs en production. Écartée.
- **C. Couche jokers branchable sur tous les modes** : écartée, Arthur veut un mode à part.

## Ce qui est décidé sur le « comment »

### Données (serveur)

- `server/Interface/Quizz.ts` : `QuizzMode.JOKER = "JOKER"`.
- `server/Collection/quizz.ts` : discriminator `JokerQuizzModel` (`questions: [Number]` + `choiceCount: Number`), sans barème ni durée configurables.
- `server/function/quizzManager.ts` : create / update / get calqués sur `NINE_POINTS` ; `getListFamilyQuizz` route `JOKER`.
- Types de questions et validation (`assertOnlyJokerCompatible`, calqué sur `assertOnlyNinePointsCompatible`, appliqué à la création et à l'édition ; le type d'une question est figé après sa création, il n'y a donc pas de cascade sur un changement de type) :
  - **questions à choix** (manches 1 et 2) : QCM, DCC jouée de force en **Carré**, INTRUS transformée en QCM 4 choix — c'est l'ensemble `FORCED_TYPE_ALLOWED_MODES.QCM` ;
  - **réponses libres** (manche 3) : FREE, DCC jouée de force en **Cash** — l'ensemble `FORCED_TYPE_ALLOWED_MODES.CASH` ;
  - une DCC compte dans la moitié où elle est placée (voir l'ordre ci-dessous) ;
  - refusés : VF (2 propositions seulement, steal et rapidité trop aléatoires) et FACE_A_FACE (mon choix pour VF).
- **Composition exigée** : nombre total multiple de 3, exactement 2/3 de questions à choix, au moins **15 questions** (5 par manche, ce qui garantit au moins une recharge par manche). (Mon choix pour le minimum.)
- **Une liste, deux colonnes** : le quizz garde le champ `questions` habituel (lu par le code partagé : `addQuizzToQuestion`, cascade de publication, getters), rangé **questions à choix d'abord, puis réponses libres**, avec `choiceCount` = nombre de questions à choix. L'éditeur affiche deux colonnes « à choix » / « réponse libre » ; une DCC peut aller dans l'une ou l'autre, et c'est sa colonne qui décide si elle est jouée en Carré ou en Cash. (Mon choix : lève l'ambiguïté des DCC sans toucher au code partagé.)
- **Ordre** : manche 1 = première moitié des questions à choix, manche 2 = seconde moitié, manche 3 = les réponses libres, chacune dans l'ordre de la liste.
- **Quizz devenu invalide** (question supprimée ou repassée en privé : plus un multiple de 3, plus 2/3 de questions à choix, moins de 15) : le lancement de la partie est **refusé avec une erreur visible** dans le salon (« ce quizz Joker ne respecte plus la composition »), sans correction automatique ; le créateur le corrige dans l'éditeur, qui affiche le même message. Le nettoyage de la liste `questions` à la suppression reste celui des autres quizz Liste ; `choiceCount` est recalculé à ce moment-là (une question à choix supprimée le décrémente). (Mon choix.)

### Moteur

- `server/Class/List/JokerGame.ts` (+ `JokerGame.test.ts`), même squelette que `NinePointsGame` (préchargement des questions, `setSocketIdResolver`, `onFinished`, `finishWith`, `sendStateTo`), timers via `startPhaseTimer` / `clearPhaseTimer`.
- Phases par question : `joker` (8 s) → `question` → `reveal` (≈ 3 s, réponse et détail des points par joueur) → question suivante ; `finished`.
  - Manches 1 et 2 : `question` dure **15 s** au maximum, ou se termine dès que tous les joueurs non bloqués ont répondu. Une réponse par joueur, non modifiable. (Mon choix pour la durée.)
  - Manche 3 : `question` ouvre les buzzers ; premier buzz reçu → `answering` (5 s), les autres buzzers sont fermés ; mauvaise réponse ou délai → le joueur est exclu, buzzers rouverts ; personne ne trouve (tous exclus/bloqués, ou **15 s** sans buzz depuis la (ré)ouverture) → `reveal`. (Mon choix pour les 15 s, comme au 9 points.)
- **Résolution des jokers**, à la fin de la phase joker, **dans l'ordre chronologique des choix** :
  - un block retenu bloque sa cible et annule/rend le joker de la cible, s'il en a joué un ;
  - un joker annulé n'a plus aucun effet : si B bloque A puis A bloque B, A est bloqué, le block de A est rendu, B n'est pas bloqué ;
  - plusieurs blocks sur la même cible sont tous consommés (mon choix : simple et lisible) ;
  - pas de cible soi-même.
- **Calcul des points d'une question** : résultat brut selon le barème → x2 si le joueur l'a joué → steal (le voleur reçoit le résultat final de sa cible, la cible passe à 0). Le voleur garde aussi **son propre résultat** sur la question (validé par Arthur).
- **Recharge** : après les questions 5, 10, 15…, le joueur au plus petit score reçoit un joker aléatoire ; égalité au plus bas → chacun des ex æquo en reçoit un. (Mon choix.)
- **Classement final** : par score décroissant ; égalité = même rang.
- **Joueurs** : au moins **2 joueurs** pour lancer la partie (refus visible sinon). Avec 2 joueurs, block et steal visent forcément l'adversaire, c'est accepté. Un joueur déconnecté reste dans la partie (il récupère l'état en se reconnectant, `sendStateTo`) : les jokers qui le ciblent s'appliquent, il ne répond pas (0 pt), un buzz en cours expire normalement, il compte pour la recharge et le classement. Pas d'arrivée en cours de partie. (Mon choix.)
- `_Thread.startList` : si `quizz.mode === "JOKER"` → instancie `JokerGame`.

### Websocket

- Constantes dans `shared-types/joker.ts` (`JOKER_EVENTS` / `JOKER_ACTIONS`), comme `NINE_POINTS_EVENTS`.
- Actions client → serveur : `useJoker { joker, target? }`, `answer` (manches 1-2 : index de proposition ; manche 3 : texte), `buzz`.
- Événements serveur → clients : `state` (manche, phase, tag, deadline, scores, jokers en main de chacun, jokers joués visibles **après** la phase joker, joueurs bloqués, buzzer/exclus en manche 3), `question` (sans la réponse), `reveal` (réponse attendue + détail par joueur : brut, x2, volé/volant, total), `finished`.
- Pendant la phase joker, les choix des autres restent **cachés** jusqu'à la résolution (mon choix : évite qu'on réagisse au joker d'un autre).
- Branchement dans `server/GameFunction/ThreadFunction.ts` + `room.ts` + `_Thread.ts`, comme le 9 points.

### Client

- **Création du quizz** : nouvel onglet « Joker en folie » dans `QuizzModeNav` (`/create-a-joker-quizz`) ; éditeur à deux colonnes (à choix / réponse libre) basé sur le sélecteur de questions existant, avec un compteur « 10 à choix / 5 libres » et le rappel des règles de composition.
- **Création du salon** : nouveau mode « Joker » dans `CreateRoom` (liste des quizz `JOKER`, même schéma que Grid / Pick & Ban : émission synthétique d'une étape `mode: "LIST"`).
- **`JokerBoard`** :
  - en-tête : manche (1/2/3), question N / total, barème de la manche ;
  - scores de tous les joueurs avec leurs jokers en main (icônes + nombre) ;
  - phase joker : tag de la question, compte à rebours 8 s, trois boutons de joker (grisés si non disponibles ou steal déjà pris), choix de la cible pour block/steal ;
  - phase question : cartes de réponse QCM (manches 1-2), bouton BUZZ puis champ de réponse 5 s (manche 3) ; message « Vous êtes bloqué par X » si bloqué ;
  - reveal : réponse attendue et détail des points par joueur, avec les jokers appliqués ;
  - classement final (`FinalRanking`).
- Sélection du board dans `Room.tsx`, là où le board 9 points est déjà choisi.

## Laissé au builder

- Nom exact des événements et forme précise des payloads.
- Mise en page du board et de l'éditeur (style des boards existants).
- Découpage des tests, en couvrant au minimum : composition du quizz refusée/acceptée ; phase joker 8 s et un seul joker par joueur ; un seul steal par question ; block qui annule et rend (ordre chronologique) ; x2 sur bonus et malus ; steal avec x2 et malus de la cible ; barème des trois manches (ordre d'arrivée en manche 2, exclusion et délai 5 s en manche 3) ; recharge toutes les 5 questions avec ex æquo ; fin de partie et classement.
