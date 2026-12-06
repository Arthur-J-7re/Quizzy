# Solo : entraînement et défis — conception

Date : 2026-12-05. Chantier 2 sur 3 (après la page Jouer et les duels, avant
le Masque-mot). Suite de `2026-12-05-page-jouer-et-duels-design.md`.

## Intention

La carte **Solo** de la page Jouer est encore « Bientôt ». Elle doit offrir
deux façons de jouer seul :

- **Entraînement** : réviser des thèmes à son rythme, sans pression.
- **Défis** : des quizz Liste créés par la communauté, validés par la
  modération, qui rapportent des points et alimentent un classement. C'est ce
  qui donne une raison de revenir jouer seul et de créer du contenu de qualité.

## Objectifs

- Une page Solo (`/jouer/solo`) avec deux cartes : Entraînement et Défis.
- Un entraînement sans chrono, sans fin, ouvert à tous.
- Un circuit complet de défi : proposer → modérer → jouer → points →
  classement.
- Des points impossibles à tricher : le serveur seul connaît les réponses et
  mesure le temps.

## Non-objectifs

- Pas de défis d'un autre type que Liste.
- Pas de classement de l'entraînement, ni d'historique d'entraînement en base.
- Pas de saisons ni de remise à zéro du classement des défis.
- Pas de commentaires, notes ou « j'aime » sur les défis.

## Anti-objectifs (échec même si « ça marche »)

- Des points gagnables en lisant les réponses dans le navigateur ou en
  trafiquant le temps côté client.
- Un défi long qui rapporte plus qu'un défi court (d'où la ramenée sur 1000).
- Toucher au moteur Liste des émissions (`ListGame`) : son barème reste tel quel.

## Décisions d'Arthur

### Défis

- Un défi est un **quizz Liste** proposé par son créateur.
- Bouton **« Créer et proposer en défi »** dans la création (et la
  modification) d'un quizz Liste, sur le modèle de « Enregistrer et publier »
  pour une question.
- Proposable **seulement si toutes ses questions sont publiques**
  (`status: "approved"`), puis un **admin approuve**.
- **Toute modification** du quizz (question en plus ou en moins, etc.) le
  **renvoie en modération**.
- **Seuls les défis approuvés** sont listés et jouables pour des points.
- **Seule la 1ʳᵉ tentative** rapporte des points.
- Points d'un défi = score du quizz : bonnes réponses + bonus de rapidité,
  **ramené sur 1000 points** quelle que soit la longueur, avec un ratio
  **80/20** (bonne réponse / rapidité).
- Le **créateur ne marque pas** de points sur son propre défi.
- **Comptes seulement** pour les points.
- Les points d'un défi qui n'est plus disponible sont **retirés** du
  classement, puis **rendus** s'il revient.
- **Garder les données brutes** (chaque réponse, juste ou non, temps de
  réponse) pour pouvoir **recalculer** les points si le barème change.
- Le classement additionne les points de tous les défis (disponibles).

### Entraînement

- Questions au hasard sur les thèmes choisis, **sans chrono**, sans classement.

### Approche retenue

**A. Partie solo par requêtes HTTP** (cf. « Approches » plus bas).

## Calls de Claude (validés en conversation, à vérifier à la lecture)

- Classement des défis : **onglet « Défis »** de la page Classements (déjà
  prévu par la spec des duels).
- Barème exact : chaque question vaut `1000 / N` ; une bonne réponse rapporte
  `0,8 × part + 0,2 × part × (temps restant / temps total)` ; une mauvaise
  réponse ou une absence de réponse, 0. Total arrondi à l'entier. Un sans-faute
  vaut donc entre 800 et 1000.
- Le temps par question d'un défi est le `answerDurationMs` du quizz Liste
  (20 s par défaut, choisi par le créateur), avec la marge réseau
  `ANSWER_GRACE_MS` côté serveur (une réponse dans la marge vaut un bonus de 0,
  pas un « trop tard »).
- Un **invité** peut jouer un défi, sans score enregistré ; bandeau
  « Connecte-toi pour marquer des points ». Le créateur peut jouer son défi
  (pour tester), sans points non plus.
- On peut **rejouer** un défi pour le plaisir ; le score affiché est celui de
  la partie, mais seul le premier compte (« Tes points sur ce défi : N »).
- Entraînement :
  - choix des **tags** (ou « Tous les thèmes ») et des **formats** (QCM, VF,
    libre, DCC, intrus ; tous cochés par défaut) ;
  - questions approuvées au hasard, **sans répétition** dans la série ;
  - après chaque réponse : juste/faux, **la bonne réponse en grand**, puis
    « Question suivante » (`Entrée`) ;
  - **série sans fin** ; « Arrêter » affiche un récap (bonnes réponses / total,
    détail par tag) ;
  - **ouvert aux invités**, rien en base ;
  - même habillage que les plateaux (carte question, `ResultReveal`) et mêmes
    sons, sans confettis. Plus de questions disponibles : « Tu as fait le tour
    de ces thèmes ! » puis le récap.

## Approches

| | Principe | Pour | Contre |
|---|---|---|---|
| **A (retenue)** | Requêtes HTTP : le serveur envoie une question sans sa réponse et note l'heure ; le client répond ; le serveur corrige, mesure le temps, renvoie verdict + bonne réponse. | Serveur seul juge (anti-triche) ; pas de salon/lobby/animateur à contourner ; reprise possible ; ne touche pas `ListGame`. | Un petit plateau solo à écrire (avec les briques existantes). |
| B | Salon à une place faisant tourner `ListGame`. | Réutilise le moteur et le plateau Liste. | Contourner « pas seul en prod », lobby, chef, animateur ; un moteur d'entraînement neuf ; bonus de rapidité à ajouter dans un moteur partagé avec les émissions. |
| C (écartée) | Le client télécharge le quizz et calcule son score. | Trivial. | Réponses lisibles dans le navigateur : classement trichable. |

## Fonctionnement

### Modération du défi

- Nouveau champ sur le quizz Liste : `challenge` = `none` (défaut) | `pending`
  | `approved` | `rejected`, plus `challengeRejectReason` (texte facultatif).
- « Créer et proposer en défi » enregistre le quizz puis demande la
  proposition. Refus serveur (message clair) si :
  - une question n'est pas approuvée (« N questions ne sont pas encore
    publiques ») — réutiliser `getQuizzBlockingCount` ;
  - le quizz est privé (un défi est public par nature : la proposition le rend
    public, `private: false`) — *call de Claude* ;
  - le quizz a moins de **5 questions** — *call de Claude*, pour éviter les
    défis vides.
- Espace admin, onglet **Modération** : une section « Défis » à côté des
  questions, avec aperçu (titre, questions et réponses, temps par question),
  Approuver / Refuser (motif facultatif).
- Un défi refusé peut être reproposé : le modifier, ou recliquer sur « Proposer
  en défi », le remet en `pending`.
- Notification au créateur (`challenge_approved`, `challenge_rejected`),
  en direct comme les autres (`notification:new`).
- **Toute modification** d'un défi `pending`/`approved`/`rejected` le remet en
  `pending` (et le retire de la liste publique). Le créateur en est averti dans
  le formulaire avant d'enregistrer.
- Une question d'un défi qui **cesse d'être publique** (supprimée, refusée,
  repassée privée) renvoie le défi en `pending` (*call de Claude*, aligné sur
  `publicationCascade.ts`). Suppression du quizz : le défi disparaît.
- Après une nouvelle approbation, la **1ʳᵉ tentative déjà jouée reste celle
  qui compte** (*call de Claude*).

### Partie de défi (approche A)

- `POST /solo/challenge/:id/start` → crée (ou reprend) une tentative ; renvoie
  le nombre de questions, le temps par question, et si elle compte pour des
  points (`ranked: boolean` et la raison sinon : invité, créateur, déjà joué).
- `POST /solo/attempt/:attemptId/next` → la question suivante **sans
  réponse** (`stripAnswerFields`/`sanitizeQuestionForBroadcast`) ; le serveur
  note `servedAt`. Redemander la même question renvoie la même, sans remettre
  le chrono à zéro.
- `POST /solo/attempt/:attemptId/answer { given }` → vérifie avec `verify`
  (et `enforceDccMode`), calcule le temps côté serveur, enregistre la réponse,
  renvoie verdict, bonne réponse, points de la question et total.
- Pas de réponse avant la fin du temps (+ marge) : la question est comptée
  sans réponse quand le client demande la suivante.
- Dernière question : la tentative passe `finished`, avec le total. Si elle
  compte, elle devient le score du joueur sur ce défi.
- Tentative abandonnée en cours : elle reste ouverte et reprend à la question
  suivante (la question en cours, dont le temps est écoulé, compte 0).
- Le client : un plateau solo (`GameHud` + `CountdownBadge`, `AnswerCard`,
  `ResultReveal`), puis un écran de fin : score sur 1000, détail, « Tes points
  sur ce défi », lien Classements.

### Entraînement (approche A)

- `POST /solo/training/start { tags, formats }` → crée une série **en
  mémoire** (identifiant, questions déjà vues) ; refus si aucune question ne
  correspond.
- `POST /solo/training/:id/next` et `.../answer` comme pour le défi, sans
  chrono ni points. Série oubliée après 1 h d'inactivité (*call de Claude*).

### Données (pour recalculer)

- Collection `challengeAttempts` : `user_id` (absent pour un invité : pas
  enregistré du tout, *call de Claude*), `quizz_id`, `ranked`, `startedAt`,
  `finishedAt`, `answers[]` = `{ question_id, servedAt, answeredAt, given,
  correct, durationMs (temps autorisé) }`, `points` (calculés avec le barème du
  moment), `scoringVersion`.
- Le score de classement d'un joueur sur un défi = `points` de sa tentative
  `ranked` terminée. Le classement filtre sur les défis `approved` : un défi
  retiré fait disparaître ses points, qui reviennent avec l'approbation, sans
  rien effacer.
- Changer le barème = recalculer `points` depuis `answers` (script), en
  montant `scoringVersion`.

### Classement des défis

- Onglet **« Défis »** de `/jouer/classements` (`?mode=DEFIS`) : top 50 par
  somme de points, nombre de défis joués, ligne du joueur s'il est hors top.
  Minimum pour apparaître : **1 défi** (*call de Claude*).

### Page Solo et liste des défis

- `/jouer/solo` : carte Entraînement et carte Défis (illustrations : la
  créature verte de la carte Solo, `ModeArt` pour le reste).
- Liste des défis approuvés : titre, créateur (avatar), nombre de questions,
  nombre de joueurs, ton score si déjà joué (badge « Fait · 812 pts »). Tri par
  défaut : les plus récents ; filtre « Pas encore joués ». Recherche par titre.
- Carte Solo de la page Jouer : n'est plus « Bientôt ».

## Contraintes

- Conventions du projet (français, commits `type(portée)`, routes dans
  `routes.ts`, toasts via `fx/toast`, raccourcis ajoutés à l'aide `?`,
  icônes par chemin, kit `GameUI`, `framer-motion` hors chunk principal).
- Le serveur est la seule source de vérité des réponses et du temps.
- Tests serveur (vitest) pour le barème, la vérification de proposition, la
  remise en modération et le cycle de tentative.

## Laissé au constructeur

- Le découpage exact des fichiers et des types partagés (`shared-types/solo.ts`).
- La présentation de la section « Défis » de la modération, dans le style de
  l'espace admin existant.
- Les limites de débit des routes `/solo/*` (avec `createLimiter`).
