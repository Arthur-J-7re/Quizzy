# Équipes de salon — conception

## Pourquoi

Le chef de projet veut pouvoir jouer en équipes dans un salon, pas seulement après l'étape « Formation des équipes » d'une émission, et que **tous les modes pensés pour l'équipe le soient vraiment dans le code**. C'est aussi le socle du mode Conquête (document séparé `2026-12-07-conquete-design.md`), qui se joue en solo ou en équipes.

Aujourd'hui, seuls Pick & Ban et Timer savent jouer en équipe : un membre agit pour son équipe et les points vont à l'équipe. Les autres moteurs classent les joueurs un par un, même quand des équipes existent, et `EmissionStepRunner.finalizeStep` ne crédite une équipe que si le classement porte son id.

## Objectifs

- Former des équipes dans le lobby d'un salon : nombre d'équipes choisi par le chef, chaque joueur choisit la sienne, bouton « Répartir au hasard ».
- Équipes de toute taille (plus seulement des duos), avec une couleur et un nom par défaut (« Équipe rouge »).
- Jouables en équipe : **Quizz (LIST), Points, Grid, Pick & Ban, Timer, Joker, Cinq Étages**, et Conquête (document séparé).
- Classements, podium et récaps par équipe, avec les avatars des membres empilés (`PlayerAvatar` le fait déjà pour un id d'équipe).

## Non-objectifs

- **Battle Royale et Phare Ouest** ne se jouent pas en équipe (décision du chef de projet).
- Duel, Face à face, Masque-mot et 9 points gagnants restent individuels (duos ou buzzer par nature).
- Pas de chat d'équipe, pas de nom d'équipe personnalisé (couleur + nom par défaut suffisent pour cette version).
- Pas d'équipes persistantes entre salons.

## Anti-objectifs

- Qu'une équipe plus nombreuse marque plus du seul fait de son nombre : c'est pourquoi la réponse est commune (une seule réponse par équipe).
- Recopier la logique d'équipe dans chaque moteur (7 occasions de bugs différents).

## Approches envisagées

- **A. L'équipe est un « joueur » (choisie).** Le Thread traduit chaque action d'un membre en action de son équipe avant d'appeler le moteur ; les moteurs voient des « acteurs » qui sont des ids d'équipe. Les envois ciblés vont à un salon socket.io par équipe. Un relais générique partage la sélection en cours entre coéquipiers. Changement minime par moteur (sauf Timer, qui garde ses manches par membre) ; l'essentiel du travail par mode est côté plateau (comparer à « mon acteur » au lieu de « mon pseudo »).
- **B. Chaque moteur gère ses équipes**, comme Pick & Ban et Timer aujourd'hui (config `teams`). Contrôle fin, mais logique dupliquée dans 7 moteurs. Écartée.

## Comment ça marche (décidé)

### Formation dans le lobby

- À la création du salon (`CreateRoom`, étape « Options du salon ») : interrupteur « Jouer en équipes » et nombre d'équipes, **2 à 4**. Masqué pour Battle Royale et Phare Ouest. Le chef peut aussi l'activer ou le changer dans le lobby tant que la partie n'a pas commencé.
- Dans le lobby, la scène des joueurs devient des colonnes d'équipes à leur couleur. Chacun clique « Rejoindre » sur une colonne ; un nouveau venu est placé dans l'équipe la moins nombreuse. Le chef a « Répartir au hasard » (équilibré à ±1).
- Lancement refusé (`emission:error`) s'il y a moins de 2 équipes non vides. Les équipes vides au lancement sont retirées. Les équipes sont figées pendant la partie.
- Couleurs : rouge, bleu, vert, jaune (jetons ajoutés à `CommonCss.css`/`theme.ts`), avec un motif par équipe pour qui distingue mal les couleurs. Nom par défaut : « Équipe rouge », etc.

### Serveur

- `Team.members` devient `string[]`, `Team` gagne `color`. `Room.formTeams` accepte des équipes de toute taille ; l'étape TEAM_FORMATION continue de produire des duos.
- Le Thread expose `actorOf(username)` (id d'équipe, ou le pseudo hors équipes) et `playingActors()` (ids des équipes qui ont un membre joueur, sinon `playingPlayerNames()`). Toute action socket (choix, réponse, buzzer, joker…) passe par `actorOf` avant d'atteindre le moteur. Le moteur reçoit `playingActors()` au démarrage.
- Le `socketIdResolver` des moteurs peut renvoyer **plusieurs** sockets : pour un id d'équipe, ceux de tous ses membres ; `emitTo` les passe tels quels à `io.to(...)`. Pas de salon socket.io par équipe (rien à rejoindre ni quitter quand les équipes changent dans le lobby).
- `isConnected(teamId)` = au moins un membre connecté.
- **Réponse commune** : la première validation d'un membre est la réponse de l'équipe ; les moteurs ignorent déjà une seconde réponse du même acteur. Le relais `team:draft { selection }` renvoie la sélection en cours aux coéquipiers (pas aux adversaires) ; les composants de réponse l'affichent (case cochée par un coéquipier, avec son avatar) et se verrouillent à la validation d'un coéquipier.
- Un mode tour par tour (Grid, Pick & Ban, Cinq Étages, Conquête) : c'est l'équipe qui a la main ; n'importe quel membre choisit et répond, le premier qui agit l'emporte.
- `finalizeStep` crédite déjà l'équipe dont l'id est dans le classement : avec des acteurs-équipes, tous les modes alimentent le score d'équipe.
- `Thread.preflightError` refuse, dans un salon en équipes, les étapes BR, PHAREOUEST, DUEL, FACE_A_FACE, NINE_POINTS, MASQUEMOT, TEAM_FORMATION, et les étapes à thème par joueur (`dynamicThemeStep`).

### Par mode

| Mode | En équipe |
|---|---|
| Quizz (LIST), Points | Réponse commune. |
| Joker | Jokers et score par équipe ; au buzzer, n'importe quel membre buzze pour l'équipe, puis réponse commune. |
| Grid | Tour par tour, n'importe quel membre. |
| Pick & Ban | Garde sa config `teams` (un membre agit déjà pour l'équipe), généralisée aux équipes de toute taille ; comportement inchangé. |
| Timer | **Version actuelle conservée** (décision du chef de projet) : chaque membre joue sa propre manche, sur **son propre thème**, et l'équipe additionne. Il faut donc un thème par joueur, pas par équipe : le quizz Timer doit avoir au moins autant de thèmes que de joueurs. Le mécanisme commun ne s'applique pas aux manches du Timer ; il lit les équipes (taille libre) pour attribuer les scores. Conséquence assumée : une équipe plus nombreuse joue plus de manches. |
| Cinq Étages | Tour par tour, n'importe quel membre choisit le barreau et répond. |

### Client

- `Room` calcule `myActor` (id de mon équipe, sinon mon pseudo) et le fournit via `GamePlayersProvider`. Chaque plateau compare le tour, le répondant, « déjà répondu », etc. à `myActor`, plus à `username`.
- `LiveScoreboard`, `ResultReveal`, `AnswerReveal`, `FinalRanking` et l'arène affichent l'équipe (couleur, nom, avatars empilés). `GameFx` réagit déjà aux résultats de l'id d'équipe (alias pseudo + id d'équipe).
- Lobby : colonnes d'équipes, raccourcis ajoutés à l'aide `?`.

## Laissé au constructeur

- Où vit l'état de formation dans le lobby (Room) et ses événements (`team:join`, `team:shuffle`, `team:setCount`), validés côté serveur (chef seulement pour shuffle/setCount, avant le démarrage).
- Le détail visuel des colonnes du lobby et de l'affichage « sélection d'un coéquipier ».
- L'ordre de passage des 7 modes, mode par mode, chacun vérifié en partie réelle avec un bot.

## Contraintes

- Le serveur reste la seule source de vérité ; une action d'un joueur hors équipe ou d'un adversaire est ignorée.
- L'identité vient toujours de `socket.data`, jamais du payload.
- Toute la partie individuelle actuelle (salon sans équipes) doit rester identique.
