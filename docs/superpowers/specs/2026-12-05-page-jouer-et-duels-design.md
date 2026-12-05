# Page Jouer, page Duo et duels classés — conception

Chantier 1 sur 3 de la refonte de « Jouer » (cf.
`docs/superpowers/idees/2026-12-03-prochaines-features.md`, chantiers 4 et 5/6).
Les chantiers suivants, conçus à part : **Solo** (entraînement et défis), puis
**Masque-mot** (mode duo façon *In a Nutshell*). Décisions prises avec Arthur
le 2026-12-04/05. Maquettes : `.superpowers/brainstorm/*/content/parcours-duo-v10.html`.

## Pourquoi

Aujourd'hui, `/jouer` ne propose que « Créer un salon » et « Rejoindre un
salon ». Un salon se joue à plusieurs (seul, c'est interdit en prod depuis
`Thread.aloneError`). On veut trois entrées claires (seul, à deux, à
plusieurs) et, à deux, pouvoir affronter **un inconnu** et se mesurer dans un
**classement**. Ce chantier pose la page Jouer, la page Duo et les duels
complets ; Solo et Masque-mot y apparaissent en « Bientôt ».

## Objectifs

- Page Jouer à trois cartes : Solo, Duo, Multi.
- Page Duo : carte **Duel** (avec un ami ou adversaire au hasard) et carte
  **Masque-mot** (« Bientôt »).
- Trois duels, chacun avec ses variantes : **Points** (15, 20 ou 25 questions),
  **Battle Royale** (3 ou 5 vies), **Chrono** (60, 90 ou 120 s chacun).
- **Adversaire au hasard** : files d'attente côté serveur, par mode **et**
  variante, en deux familles : **classée** (comptes seulement, compte pour
  l'Elo) et **libre** (tout le monde, sans Elo).
- **Elo par mode** (Points, BR, Chrono ; les variantes d'un mode partagent son
  Elo) et une page **Classements** à onglets.

## Non-objectifs

- Solo (entraînement, défis) et Masque-mot : chantiers suivants. Leurs cartes
  sont affichées, désactivées, avec une pastille « Bientôt ».
- Appariement par niveau : la file prend le premier joueur qui attend la même
  chose (peu de joueurs en ligne pour l'instant).
- Choix des thèmes/tags pour un duel : toujours **toutes les questions
  approuvées**, au hasard.
- Saisons, récompenses, historique des duels visible par le joueur.

## Anti-objectifs (échec même si « ça marche »)

- Un joueur qui monte son Elo en se faisant gagner par un compte ami ou des
  invités jetables.
- Un joueur bloqué dans un salon de duel parce que l'autre est parti.
- Recopier un moteur de jeu ou un plateau : les duels réutilisent les moteurs,
  plateaux, arène, animateur et cérémonie existants.

## Approches envisagées

- **A. Un duel est un salon (retenue).** Salon de 2 places portant une émission
  automatique à une seule étape. Avec un ami : salon normal pré-réglé, code et
  carte « Invite tes amis ». Au hasard : le serveur apparie et crée lui-même le
  salon. Tout l'existant (plateaux, arène, taunts, règles, cérémonie, revanche)
  sert tel quel ; le neuf se limite à la file d'attente, au lobby « Prêt » et à
  l'Elo.
- **B. Circuit de duel à part, sans salon.** Plus léger en apparence, mais
  plateaux, arène et fin de partie supposent un salon : beaucoup de code en
  double.
- **C. Le serveur apparie, un client crée le salon.** Réglages trafiquables par
  un joueur, et l'autre reste bloqué si ce client plante. Écartée.

Arthur a choisi **A**.

## Ce qui existe et sur quoi on s'appuie

- `Room` (`server/Class/Room.ts`) porte une `emission` ; `Thread` la joue étape
  par étape. `numberOfParticipantMax` borne le salon.
- **Émissions automatiques** : `room.emission.auto` présent → `Thread` génère au
  premier lancement un quizz en mémoire par étape (`generateAutoEmission`,
  `server/function/autoEmission.ts`), en tirant des questions **approuvées**
  (`autoFillQuestions`). Les genres `POINTS`, `BR` et `DUEL` sont déjà gérés
  (`autoStepKind`, `autoStepSettings` dans `shared-types/autoEmission.ts`).
  Un duel = une émission auto d'**une étape**, filtre de tags vide.
- Moteurs : `PointsGame`, `BrGame` (vies : `shared-types/br.ts`), `DuelGame`
  (Chrono : chrono propre à chacun, qui ne tourne que pendant son tour ; bonne
  réponse = la main passe ; mauvaise = on la garde ; chrono à 0 = défaite ;
  questions épuisées = le plus de temps restant gagne). Temps par joueur :
  `step.duelTimePerPlayerMs`.
- Fin d'étape : chaque moteur appelle `onFinished(ranking)` → `Thread.finishStep`.
- Joueurs : `room.players[nom]` a `userId` (compte) ou non (invité),
  `connected`, `socketId`. `disconnect` met `connected = false` ; la reprise
  par jeton existe déjà.
- Le seuil « 2 joueurs en prod » (`Thread.aloneError`) reste valable.
- Social : `/social` (présence, invitations), `emitToUser`.

## Parcours et écrans

### Page Jouer (`/jouer`, remplace `GameHomePage`)

Trois cartes (maquette ①), chacune illustrée par les **créatures des avatars**
(composant `<Avatar>` avec des configurations fixes, rien de nouveau à
dessiner), sur une pastille gris clair :

| Carte | Illustration | Action |
|---|---|---|
| Solo | 1 créature ronde verte (Menthe), yeux joyeux | « Bientôt » (désactivée) |
| Duo | 2 créatures **carrées** : bleue (Lagon, grands yeux) et rouge (Cerise, clin d'œil) | → page Duo |
| Multi | 5 créatures : 3 au fond (bleu, vert, rouge), 2 devant (jaune Citron **avec le nœud**, rose Bonbon) | « Créer un salon » et « Rejoindre avec un code » (routes actuelles) |

Les raccourcis `G S` / `G J` restent sur les boutons Multi.

### Page Duo (`/jouer/duo`)

- **Carte Duel** (illustration `Duel` de `GameUI/modes`) : boutons
  « Adversaire au hasard » et « Jouer avec un ami » ; pour un compte connecté,
  son Elo par mode et un lien « Classements ».
- **Carte Masque-mot** : icône MUI `VisibilityOffOutlined` (œil barré) en
  pastille, « Bientôt ».

### Choix du duel (commun aux deux boutons)

Trois cartes, illustrations `Points`, `BR`, `Timer` de `GameUI/modes`, avec un
`Segmented` pour la variante. Puis :
- « Chercher un adversaire » (classé ou libre, cf. Contraintes) → recherche ;
- « Créer le duel » (avec un ami) → crée le salon et y entre.

### Duel avec un ami

Salon normal de 2 places, créé avec l'émission auto du duel choisi. Le créateur
est chef, partage le code (carte « Invite tes amis », `RoomLink`), lance la
partie comme dans tout salon. **Ne compte pas pour l'Elo.**

### Adversaire au hasard

1. **Recherche** : écran d'attente (compteur, « Annuler »). Après 1 min sans
   adversaire, il suggère d'inviter un ami (lien vers « Jouer avec un ami »
   avec le même mode pré-choisi) ; la recherche continue.
2. **Adversaire trouvé** : le serveur crée le salon et envoie l'id aux deux.
   Chacun passe par l'entrée normale du salon (`RoomHub` : pseudo, avatar).
3. **Lobby du duel** : les deux cartes face à face (« VS »), Elo de chacun (ou
   « Invité »), un bouton **« Prêt »** à la place de « Lancer la partie ». Pas
   de chef. **30 s** pour que les deux soient prêts, compte à rebours affiché.
   - Les deux prêts → explication des règles par l'animateur, puis la partie.
     Sans chef, chacun peut passer les règles de son côté ; la partie démarre
     quand les deux ont fini ou passé. *Choix de Claude.*
   - 30 s écoulées : le joueur prêt retourne **en tête** de la file, l'autre
     est renvoyé à la page Duo (toast d'explication). Si aucun n'est prêt, les
     deux sont renvoyés.
4. **Revanche** : « Revenir au salon » après la cérémonie ramène au lobby du
   duel ; il faut à nouveau que les deux soient prêts (mêmes 30 s). Une
   revanche classée compte pour l'Elo comme un duel. Si l'un quitte le salon,
   l'autre est renvoyé à la page Duo. *Choix de Claude.*

### Abandon pendant la partie (duel au hasard)

- La partie **continue** pendant l'absence : l'absent perd ce qu'il perdrait
  normalement (son chrono tourne en Chrono, il perd des vies en BR, il ne
  marque pas en Points).
- Ne concerne que les duels au hasard : un duel entre amis garde le
  comportement d'un salon normal.
- Revenu dans les **30 s** (reprise par jeton existante) : il reprend sa place.
- Sinon : **victoire par forfait** de l'autre. La partie s'arrête, le
  classement final s'affiche avec « Victoire par abandon ».

## Elo et classements

- Un Elo **par mode** : Points, BR, Chrono. Départ **1000**.
- **Seuls comptent** les duels issus de la **file classée**, qui n'accepte que
  des comptes connectés. Un duel de la file libre, ou entre amis par code, ne
  change rien.
- **Calcul des échecs (Elo FIDE)**, décision d'Arthur : score attendu
  `E = 1 / (1 + 10^((Elo adverse − Elo) / 400))`, nouvel Elo
  `Elo + K × (S − E)`, arrondi à l'entier. `S` = 1 pour une victoire, 0 pour
  une défaite. Forfait = défaite pour l'absent.
- Coefficient `K` comme à la FIDE, par mode : 40 pendant les 30 premiers duels
  classés, puis 20. Sans le palier FIDE à 10 au-delà de 2400 (presque jamais
  atteint ici).
- **Égalité** (possible en Points) : **+0 pour les deux**, décision d'Arthur.
  Écart volontaire avec les échecs, où une nulle entre joueurs de niveaux
  différents fait bouger les deux Elo. Le duel est quand même enregistré et
  compte dans le nombre de duels joués.
- **Tout est enregistré** pour pouvoir revoir le calcul plus tard : chaque duel
  classé stocke les deux joueurs (userId, pseudo), le mode, la variante, les
  scores, le gagnant, l'abandon éventuel, la date, et l'Elo de chacun avant et
  après. L'Elo courant est une valeur dérivée (stockée pour l'affichage, mais
  recalculable depuis l'historique).
- **Fin de partie** : le classement final affiche la variation (« +14 Elo »)
  pour les comptes concernés.

### Page Classements (`/jouer/classements`)

Un onglet par mode (Points, Battle Royale, Chrono) ; un onglet « Défis »
viendra avec le Solo. Top 50 : rang, avatar, pseudo, Elo, nombre de duels. Ne
figurent que les joueurs ayant **au moins 5 duels** dans le mode. Si le joueur
connecté n'est pas dans le top 50, sa ligne est ajoutée en bas.

## Contraintes

- Le serveur reste seul juge : file, appariement, création du salon, « Prêt »,
  forfait et Elo se décident côté serveur. Le client n'envoie que des
  intentions (`chercher`, `annuler`, `prêt`).
- Validation des entrées : mode et variante contrôlés contre la liste fermée
  (Points 15/20/25, BR 3/5, Chrono 60/90/120).
- Un socket ne peut être que dans une file à la fois ; se déconnecter le retire
  de la file.
- **Deux files séparées** (décision d'Arthur) : la file **classée** refuse côté
  serveur tout socket sans compte (identité tirée du JWT, jamais du client) ;
  la file **libre** accepte tout le monde, comptes compris. Sur l'écran de
  choix du duel, un compte connecté choisit « Classé » (par défaut) ou
  « Libre » ; un invité ne voit que « Libre », avec une incitation à se
  connecter pour être classé. *Choix de Claude pour l'écran.*
- Deux joueurs ne sont appariés que s'ils sont dans la même file : même
  famille, même mode, même variante (soit 16 files).
- Conventions du projet : français partout, routes dans `client/src/routes.ts`,
  contrat socket dans `shared-types/`, nouveaux raccourcis ajoutés à l'aide
  `?`, `framer-motion` hors du chunk principal (pages de `/jouer` déjà en
  `lazy`).

## Laissé au constructeur

- Nom et forme des événements socket de la file (namespace principal ou
  dédié), et du « Prêt ».
- Où stocker l'Elo (champ sur `users` ou collection dédiée) et le schéma exact
  de l'historique, tant qu'il garde les champs listés ci-dessus.
- Comment le salon de duel se distingue d'un salon normal (drapeau sur `Room`).
- Réglage exact des étapes auto (nombre de questions tirées pour le Chrono :
  assez pour ne presque jamais s'épuiser ; vies BR via la config du moteur).
- Mise en page fine des écrans, dans le style actuel (kit `GameUI`, jetons de
  `CommonCss.css`/`theme.ts`).
