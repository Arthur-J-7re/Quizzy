# Masque-mot — conception

Date : 2026-12-05. Chantier 3 sur 3 de la refonte de « Jouer », après la page
Jouer et les duels, puis le Solo. Idée de départ :
`docs/superpowers/idees/2026-12-03-prochaines-features.md`, chantier 5.

## Intention

Un jeu **à deux, en coopération, pour le fun**. L'un voit une question courte
et masque le plus de mots possible ; l'autre doit trouver la réponse avec les
seuls mots restés visibles. Moins on montre de mots, plus le duo marque. Le
score est **indicatif** : pas de classement, pas d'Elo, aucun enjeu.

## Objectifs

- La carte **Masque-mot** de la page Duo (`/jouer/duo`) n'est plus « Bientôt ».
- On joue **seulement avec un ami** : salon à 2 places, lien à partager,
  invitation depuis la bulle d'amis, comme le duel entre amis.
- 10 manches par défaut, rôles inversés à chaque manche.
- Le devineur ne peut rien apprendre de la question avant qu'elle soit
  affichée : ni les mots masqués, ni leur nombre.

## Non-objectifs

- Partenaire au hasard, file d'attente, classement, Elo, historique.
- Plus de deux joueurs, ou deux duos face à face.
- Un nouveau type de question, ou un champ « question courte » : on prend les
  questions existantes assez courtes.

## Anti-objectifs (échec même si « ça marche »)

- Le devineur peut compter les mots de la question (rectangles synchronisés
  avec ceux de l'émetteur, nombre de cases qui varie, données visibles dans la
  console).
- L'étape `MASQUEMOT` apparaît ailleurs : éditeur d'émission, création de
  salon, émission enregistrée.
- Toucher au comportement des autres modes de jeu.

## Décisions d'Arthur

### Règles

- Deux rôles : **l'émetteur** voit la question et masque des mots ;
  **le devineur** répond. **Les rôles s'inversent à chaque manche.**
- **10 manches par défaut, réglable.**
- Questions de **10 mots au plus**.
- **Le devineur tape toujours sa réponse**, que la question soit un QCM, une
  réponse libre ou une DCC. Pour un QCM, la réponse tapée est comparée à la
  bonne réponse attendue.
- **Points** : une bonne réponse rapporte `100 − 10 × (nombre de mots
  affichés)`. Une mauvaise réponse rapporte 0. Le score est indicatif.
- **Temps réglable, sans limite par défaut**, pour l'émetteur comme pour le
  devineur.
- **Option de partie** : afficher ou non le **premier thème (tag)** de la
  question.

### Écran de l'émetteur

- La question est posée sur **10 cases**, avec un **rectangle au-dessus de
  chaque mot**.
- Un clic sur un mot ou sur son rectangle **cache le mot** : le rectangle
  descend et vient le couvrir. Un nouveau clic le découvre.
- **Les cases vides sont toujours masquées** (cases 9 et 10 pour une question
  de 8 mots).
- Bouton **« Afficher la question »** : il envoie la question au devineur.
- **L'émetteur ne voit pas la réponse pendant qu'il masque** ; il la découvre
  une fois la question envoyée.

### Écran du devineur

- Il ne voit **pas les mots**, seulement 10 rectangles qui se déplacent,
  **pas au même rythme** que ceux de l'émetteur : sinon il en déduirait le
  nombre de mots de la question.
- Quand l'émetteur clique sur « Afficher la question », les mots qui ne sont
  pas couverts apparaissent à leur place, avec le **champ de réponse**.

### Approche retenue : A, un nouveau mode dans le moteur des émissions

Une étape `MASQUEMOT` jouée par le moteur existant (`_Thread`), dans un salon
ordinaire à 2 places. **Ce type d'étape n'est utilisable nulle part
ailleurs.**

## Approches

| | Principe | Pour | Contre |
|---|---|---|---|
| **A (retenue)** | Nouvelle étape `MASQUEMOT` dans le moteur, classe de jeu serveur, événements `masquemot:*` ; la page Duo crée un salon de 2 places entre amis, comme le duel entre amis (`duelEmission`). | On récupère tout : lien et QR, invitation par la bulle d'amis, lobby, animateur et règles, reconnexion, `GameFx`, kit `GameUI`. | Un jeu coopératif à rôles alternés dans un moteur pensé pour des adversaires ; il faut garder l'étape hors des émissions ordinaires. |
| B | Salon dédié hors du moteur, avec ses propres échanges socket. | Liberté totale, aucun risque pour les autres modes. | Lobby, invitations, reconnexion et règles à refaire : beaucoup de code en double. |
| C (écartée) | Partie par requêtes HTTP, comme le Solo. | Simple côté serveur. | Pas de temps réel : les deux joueurs doivent se voir agir. |

## Fonctionnement

### Entrée dans le jeu

- Carte Masque-mot de la page Duo : bouton **« Jouer avec un ami »**, qui ouvre
  un écran de réglages (même habillage que `DuelSetup`) :
  - nombre de manches (10 par défaut) ;
  - temps de l'émetteur et temps du devineur (« Sans limite » par défaut) ;
  - afficher le premier thème (oui/non).
- « Créer le salon » crée un salon ordinaire **à 2 places** avec une émission
  d'une seule étape `MASQUEMOT`, construite par un helper partagé
  (`masqueMotEmission(settings)`, sur le modèle de `duelEmission`). On arrive
  dans le lobby avec la carte « Invite tes amis ».
- La partie se lance comme dans tout salon : le chef clique « Commencer »,
  l'animateur explique les règles (section `[regles_masque_mot]`), puis la
  partie démarre. Elle ne peut démarrer qu'à **exactement 2 joueurs**.

### Une manche

1. Le serveur tire une question et l'envoie **à l'émetteur seul**, découpée en
   10 cases, **sans la bonne réponse** : l'émetteur masque sans la connaître
   (décision d'Arthur). Le devineur reçoit seulement « l'émetteur prépare la question »,
   et le thème si l'option est active.
2. L'émetteur masque et découvre des mots. **Ces clics restent sur son
   client** : rien n'est envoyé au serveur ni au devineur avant l'envoi.
   Chez le devineur, les rectangles bougent au hasard, animés par son propre
   client.
3. « Afficher la question » (ou temps de l'émetteur écoulé) : l'émetteur
   envoie la liste des cases visibles. Le serveur l'applique (cases vides
   toujours masquées) et envoie **au devineur** les 10 cases, chacune avec son
   mot ou masquée. Il ne lui envoie jamais les mots masqués, ni la réponse.
   **L'émetteur reçoit alors la bonne réponse** (décision d'Arthur) : il la
   voit pendant que le devineur cherche.
4. Le devineur tape une réponse et valide (une seule tentative). Temps écoulé :
   réponse vide, donc fausse.
5. Les deux joueurs voient le même résultat : question entière, mots qui
   étaient masqués, bonne réponse, réponse tapée, points de la manche et total.
   Un bouton **« Manche suivante »** s'affiche chez les deux joueurs : le
   premier qui appuie lance la manche suivante, avec les rôles inversés
   (décision d'Arthur).

### Fin de partie

- Écran de fin commun : **total du duo** et récap des manches. Pas de cérémonie
  de podium : un classement à deux n'a pas de sens dans un jeu coopératif.
- Retour au salon : on peut relancer une partie.

## Calls de Claude (à vérifier à la lecture)

- **Découpage en mots** : par espaces. Un signe de ponctuation isolé (`?`,
  `!`, `:`, `«`, `»`) est collé au mot précédent ou suivant et ne compte pas
  comme un mot. « Combien y a-t-il de tortues ninja ? » fait donc 6 mots
  (`a-t-il` en est un seul).
- **Questions éligibles** : approuvées, en QCM, réponse libre ou DCC, et de
  10 mots au plus selon ce découpage. Les **Vrai/Faux sont exclus** : on
  devine « vrai » ou « faux » à pile ou face. Pas de répétition dans une
  partie. Pas assez de questions pour toutes les manches : refus dès le lobby,
  avec un message clair.
- **Bonnes réponses acceptées** : QCM → le texte de la bonne proposition ;
  réponse libre → toutes ses réponses ; DCC → les réponses « cash » et le
  texte de la bonne proposition du carré. Comparaison avec `normalizeText`
  (majuscules, accents et espaces ignorés). **Pas de tolérance aux fautes de
  frappe** : c'est la règle actuelle des réponses libres (je l'avais annoncée à
  tort plus tôt dans la conversation).
- **Aucun mot affiché** : c'est permis et rapporte 100 si la réponse est juste,
  comme le prévoit le barème.
- **Premier émetteur** : le chef du salon. Ensuite, les rôles alternent. Avec
  un nombre de manches impair, le chef a une manche d'émetteur de plus.
- **Réglages** : manches de 2 à 20 ; temps « Sans limite », 30 s, 60 s ou
  90 s pour l'émetteur, « Sans limite », 15 s, 30 s ou 60 s pour le devineur ;
  thème **masqué par défaut** (le jeu reste plus dur). Les réglages sont
  choisis à la création du salon.
- **Pendant que le devineur écrit**, l'émetteur voit une attente
  (`GameWaiting`) avec les mots qu'il a laissés visibles et la bonne réponse,
  sans voir la saisie en direct.
- **Partenaire parti** : la partie est mise en pause. Absent plus de 30 s,
  elle s'arrête et le joueur restant revient au salon avec un message. Il n'y a
  ni vainqueur ni perdant.
- **Reconnexion** : l'état de la manche est renvoyé au joueur qui revient,
  selon son rôle : l'émetteur retrouve sa question (sans ses masquages, qui
  n'étaient que chez lui), le devineur ses cases.
- **Raccourcis** : émetteur, `1`–`9` puis `0` pour les cases 1 à 10 et
  `Entrée` pour afficher la question ; devineur, autofocus sur le champ et
  `Entrée` pour valider. À ajouter à l'aide `?`.
- **Effets** : `masquemot:result` ajouté à `fx/outcomes.ts`. Un même verdict
  pour les deux joueurs, puisqu'ils gagnent ou perdent ensemble.

## Garder l'étape hors des autres usages

- Côté serveur, la création de salon n'accepte une étape `MASQUEMOT` que si
  l'émission n'a que cette étape et que le salon a 2 places.
- La validation des émissions enregistrées (création, modification,
  émission automatique) refuse le mode `MASQUEMOT`.
- Côté client, le mode n'est proposé ni dans l'éditeur d'émission ni dans la
  création de salon (`CreateRoom`).
- Le salon refuse un 3ᵉ joueur (2 places).

## Contraintes

- Conventions du projet : français, commits `type(portée)`, routes dans
  `routes.ts`, toasts via `fx/toast`, raccourcis ajoutés à l'aide `?`, icônes
  par chemin, kit `GameUI` (`GameHud`, `GameWaiting`, `ResultReveal`,
  `PlayerTag`), `framer-motion` hors du chunk principal.
- **N'animer que `transform`/`opacity`** pour les rectangles.
- Le serveur reste la seule source de vérité : réponses, temps, points.
- Le devineur ne reçoit jamais la question entière ni la réponse avant le
  résultat ; l'émetteur ne reçoit la réponse qu'après avoir envoyé la question.
- Section `[regles_masque_mot]` dans `component/Host/repliques.txt`, entrées
  `MASQUEMOT` dans `RULES_SECTION` et `MODE_LABEL` (`hostLines.ts`).
- Illustration du mode : la pastille œil barré prévue par la spec des duels
  (`VisibilityOffOutlined`), ou un fichier `component/GameUI/modes/<clé>.svg`
  si on veut une vraie illustration dans le `GameHud`.
- Tests serveur (vitest) : découpage en mots, éligibilité des questions,
  barème, cases vides toujours masquées, le devineur ne reçoit que les mots
  visibles, alternance des rôles, temps écoulés, refus de l'étape hors du
  salon Masque-mot.

## Laissé au constructeur

- Le nom de la classe de jeu et le découpage des fichiers (sur le modèle de
  `server/Class/Points/PointsGame.ts`), les types partagés
  (`shared-types/masqueMot.ts`).
- L'animation exacte des rectangles leurres chez le devineur, pourvu qu'elle
  ne trahisse pas le nombre de mots.
- Le texte des répliques de règles de l'animateur.
