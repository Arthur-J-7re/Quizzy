# Conquête — conception

## Pourquoi

Nouveau mode de salon (et étape d'émission) façon « peinture de territoire » : on colorie une grille à sa couleur, et la couleur qui couvre le plus de cases à la fin gagne. Il se joue en solo ou en équipes ; il s'appuie donc sur les équipes de salon (`2026-12-07-equipes-salon-design.md`), à construire avant.

## Règles (décidées par le chef de projet)

- Une grille carrée, **de 5×5 à 8×8**. Chaque case cache une question.
- Ce qu'on voit sur une case libre : son **indice** (quizz fait à la main) ou le **tag** de sa question (grille générée).
- Chacun son tour, le joueur ou l'équipe qui a la main choisit une case libre ; **seul lui répond**, les autres voient la question.
- **Bonne réponse** : la case et ses 4 voisines (haut, bas, gauche, droite, dans la grille) prennent sa couleur, **même si elles étaient déjà coloriées**, grises comprises.
- Une case coloriée, choisie ou recouverte en tant que voisine, **perd son indice et ne peut plus être choisie**.
- **Mauvaise réponse** : la case devient grise ; elle ne peut plus être choisie, mais une voisine juste peut encore la colorier.
- **Fin** quand il ne reste aucune case libre (ni coloriée, ni grise).
- **Classement** : nombre de cases à sa couleur ; à égalité, nombre de bonnes réponses ; encore à égalité, les ex æquo gagnent ensemble (même rang).
- **Duo-Carré-Cash** : un réglage « Cash » ou « QCM » ; les DCC sont servis en Cash ou en Carré selon ce choix. Jamais Duo.

## Propositions retenues (non contredites)

- Ordre fixe ; chrono de choix de 15 s, puis une case libre tirée au hasard pour l'acteur. Temps de réponse réglable (10 à 60 s, 20 par défaut), comme Cinq Étages.
- Un intrus est servi en QCM (`resolveIntrusAsQcm`), comme dans Cinq Étages. L'arbitre peut corriger une réponse libre ou un Cash.
- Jouable en salon et en étape d'émission.
- Une couleur par joueur (ou par équipe) bien distincte, avec un motif pour qui distingue mal les couleurs. En solo, jusqu'au nombre maximal de joueurs du salon (10) : palette de 10 couleurs + motifs.

## Deux sources de questions

- **Quizz Conquête** (nouveau type de quizz, éditeur dédié) : le créateur choisit la taille (5 à 8), puis pour chaque case une question de sa bibliothèque **et son indice, écrit au moment où il pose la question sur la case** (texte court, obligatoire, 40 caractères au plus). Le quizz n'est valide que si toutes les cases ont une question et un indice.
- **Grille générée** : taille choisie à la création du salon, tags voulus / exclus comme Cinq Étages ; une question approuvée tirée par case (QCM, VF, libre, DCC, intrus), sans doublon ; la case affiche le nom du tag de sa question. Tirée au lobby (`preflightError`) pour qu'un manque de questions bloque le lancement.

## Approche

Une seule approche raisonnable : un moteur `PhaseTimerEngine` sur le modèle de `CinqEtagesGame` (tour par tour, choix puis réponse puis pause de révélation), avec ses règles pures dans `server/function/conqueteRules.ts` (voisines, coloriage, cases libres, fin, classement), testées. Les acteurs sont des joueurs ou des équipes via le mécanisme commun des équipes de salon. Réutiliser le tirage par tags de `cinqEtagesBoard.ts` en le généralisant plutôt que de le recopier.

## Plateau

- La grille au centre, chaque case libre montre son indice ou son tag ; les cases grises sont neutres ; les cases coloriées prennent la couleur et le motif de l'acteur.
- Bonne réponse : la couleur « éclabousse » la case puis ses voisines (animation en `transform`/`opacity` seulement). Mauvaise : la case se grise.
- Une barre de territoire (part de cases par couleur) et le classement à côté ; `GameHud` avec le chrono.
- Choix au clic, et au clavier (flèches pour se déplacer dans la grille, Entrée pour choisir).
- Sur téléphone, une grille 8×8 fait environ 44 px par case : l'indice complet s'affiche quand on touche la case, et un second toucher (ou « Choisir ») confirme.

## Laissé au constructeur

- Les noms exacts des événements (`conquete:*`), des réglages et du type de quizz (`CONQUETE`), sur le modèle de Cinq Étages.
- La palette exacte de 10 couleurs et ses motifs (lisibles en clair et en sombre).
- La section de règles de l'animateur `[regles_conquete]` (placée après l'en-tête de `repliques.txt`), l'entrée de `RULES_SECTION`, l'événement de résultat dans `fx/outcomes.ts`, la 10ᵉ carte de `CreateRoom` (la touche 0) et l'étape dans l'éditeur d'émission.

## Contraintes

- Le serveur seul décide du coloriage et du classement ; le client affiche.
- Une case non libre ne peut pas être choisie, même par un client modifié.
- Le mode ne casse rien du jeu individuel existant.
