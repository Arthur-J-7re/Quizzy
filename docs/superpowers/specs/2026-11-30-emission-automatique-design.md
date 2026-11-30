# Émission automatique

Date : 2026-11-30. Statut : en attente de validation.

## Intention

Aujourd'hui, pour jouer une émission, il faut d'abord l'enregistrer, et chaque étape doit pointer vers un quizz qu'on a créé ou choisi à la main. On veut pouvoir lancer une émission complète depuis « Créer un salon » sans rien préparer. On choisit un modèle ou on compose les étapes. Au lancement, le serveur génère le contenu de chaque étape à partir des questions publiques. Une question n'apparaît jamais deux fois dans l'émission.

## Objectifs

- Ajouter un mode « Émission automatique » dans « Créer un salon ».
- Composer l'émission comme dans l'éditeur d'émission, de deux façons :
  - un modèle (`EMISSION_BLUEPRINTS` : 12 Coups de Midi, Questions pour un Champion) ;
  - une suite d'étapes libre, avec pour chaque étape le nom, le mode, les entrées / sorties, la remise à zéro des points et les réglages propres au mode.
- Ne pas mettre de sélecteur de quizz dans les étapes : le contenu est généré.
- Un bouton **« Plus de détails »** sur chaque étape déroule les réglages du quizz qui sera généré : longueur de la liste, nombre de thèmes et dimensions de la Grid, barème, etc. Ce sont les mêmes réglages que dans l'éditeur du mode, sans le choix des questions (demande d'Arthur). Ces réglages sont **validés pour rester cohérents avec l'émission** : par exemple au moins un thème par joueur qui entre dans l'étape. Les épreuves des modèles (9 points gagnants, Coup par Coup, Face à face, 4 à la suite) n'ont **pas** ce bouton : leur format est fixe (décision d'Arthur).
- Un **seul filtre de tags global** pour toute l'émission : tags voulus et tags exclus, avec le sélecteur `TagFilterPicker` des tags de **question** (décision d'Arthur).
- Générer **tout au lancement**, avant « Starting game », pour être sûr d'avoir assez de questions jusqu'à la fin (décision d'Arthur).
- **Unicité** : une question ne peut pas apparaître plus d'une fois dans l'émission, que ce soit dans plusieurs étapes, dans plusieurs thèmes ou parmi les questions neutres du Grid.
- Créer des **thèmes automatiques** pour les étapes qui en demandent (Grid, Pick & Ban, Timer, 4 à la suite). Un thème regroupe des questions publiques qui partagent un tag, et le nom du tag sert de titre (décision d'Arthur, pour l'instant).
- Garder les quizz et les thèmes générés **éphémères** : ils vivent en mémoire dans le salon et disparaissent avec lui (approche A, choisie par Arthur).

## Non-objectifs

- Enregistrer l'émission générée ou ses quizz, ou permettre de les relire avant de jouer.
- Mettre un filtre de tags par étape.
- Proposer les étapes « dynamiques » à thème par joueur (`dynamicThemeStep`), ni dans les modèles ni en composition libre.
- Ajouter le mode Joker en folie aux émissions (il reste réservé aux parties autonomes).
- Enregistrer des statistiques de quizz (parties jouées, meilleurs joueurs) pour les quizz générés.

## Évolution prévue (hors périmètre)

Quand la base aura assez de questions, il faudra resserrer les thèmes automatiques sur un sujet plus précis que le tag, en regardant les mots-clés des questions (demande d'Arthur). Le regroupement doit donc rester dans une seule fonction qu'on pourra remplacer.

## Anti-objectifs

- Une question vue deux fois dans la même émission.
- Une question privée, ou non approuvée, tirée dans une émission automatique.
- Une émission qui démarre puis s'arrête faute de questions au milieu de la partie.
- Un quizz ou un thème généré qui apparaît dans la bibliothèque, la recherche, les statistiques ou la publication.

## Approches envisagées

- **A. Quizz en mémoire, générés tous au lancement (choisie).** Le serveur construit les objets quizz et les garde dans le salon. Les étapes les lisent à la place de `quizzManager.get…(step.quizz)`. Les thèmes sont embarqués dans les quizz (`EmbeddedThemeSchema`), donc aucun thème n'est enregistré. Rien n'est écrit en base, donc il n'y a rien à nettoyer et aucun risque de fuite. En contrepartie, les statistiques de quizz sont ignorées.
- **B. Quizz enregistrés marqués « éphémère », supprimés en fin de partie.** Les moteurs restent inchangés, mais il faut filtrer une dizaine de listes et recherches et prévoir un nettoyage après un plantage. Écartée.
- **Moment de la génération :** tout au lancement plutôt qu'au début de chaque étape, pour refuser la partie avant de commencer plutôt qu'au bout de deux épreuves (décision d'Arthur).

## Règles

### Visibilité

Seules les questions **publiques approuvées** sont utilisées, comme pour tout tirage en partie. On utilise `runAutoFill(…, null, …)`, déjà en place pour le Joker dynamique.

### Contenu généré par type d'étape

Chaque étape reçoit un quizz de la même forme que celui que l'éditeur correspondant enregistrerait, et qui respecte ses règles de validation. Les nombres ci-dessous sont les **valeurs par défaut** du panneau « Plus de détails ». Le panneau refuse une valeur incohérente et affiche le problème sous l'étape, comme les éditeurs le font aujourd'hui.

- **Liste classique** : profil `LIST`, 15 questions. Réglages : nombre de questions, type de question imposé, barème.
- **Coup par Coup** (`coupParCoupStep`) : profil `COUP_PAR_COUP`, au minimum exigé par l'éditeur. **Non modifiable.**
- **9 points gagnants** (`ninePointsStep`) : profil `NINE_POINTS`, 30 questions avec l'alternance de niveaux imposée. **Non modifiable.**
- **Face à face** (`faceAFaceStep`, en Liste ou en Duel) : profil `FACE_A_FACE`, 30 questions. **Non modifiable.**
- **Duel classique** : il rejoue un quizz Liste, qui est généré avec le profil `LIST` et 30 questions. Réglages : nombre de questions, en plus du temps par joueur déjà présent dans l'étape.
- **Grid** : thèmes automatiques et questions neutres. Réglages : largeur, hauteur, cases par thème et nombre de thèmes. Les règles de l'éditeur Grid s'appliquent (thèmes × cases ≤ cases de la grille, le reste en questions neutres), et il faut au moins un thème par joueur qui entre dans l'étape. Les durées et le barème sont les champs `grid…` déjà présents dans `Step`.
- **Pick & Ban, Timer** : thèmes automatiques. Réglages : nombre de thèmes (au moins 2, et au moins un par joueur qui entre dans l'étape pour le Timer) et nombre de questions par thème (au moins le minimum de l'éditeur). Les durées et le barème sont les champs `timer…` déjà présents dans `Step`.
- **4 à la suite** : exactement 4 thèmes, dont 1 marqué mystère, chacun au minimum de questions exigé par l'éditeur. **Non modifiable.**
- **Formation d'équipes** : aucun contenu.

### Thèmes automatiques

- Un thème est formé de questions publiques approuvées qui partagent un tag de question, en respectant le filtre global et sans reprendre une question déjà prise.
- Son titre est le nom du tag.
- Deux thèmes d'une même étape ont des tags différents.
- Une question n'appartient qu'à un seul thème de toute l'émission.

### Unicité

Toutes les étapes partagent un ensemble des ids de questions déjà pris, rempli dans l'ordre des étapes. Chaque tirage exclut cet ensemble (`excludedIds`). Dans une même étape, les thèmes, puis les questions neutres, l'enrichissent aussi au fur et à mesure.

### Faisabilité, tentatives et échec (décision d'Arthur)

1. **Test de faisabilité d'abord.** On compare le nombre de questions publiques approuvées qui passent le filtre global au nombre total de questions demandé par toutes les étapes. S'il n'y en a pas assez, l'échec est immédiat, sans tentative. Le message donne les deux nombres, par exemple : « 42 questions correspondent à ces tags, l'émission en demande 75. »
2. **Puis jusqu'à 5 tentatives de génération.** Le tirage est aléatoire, donc une tentative peut échouer alors qu'une autre réussit, par exemple quand une étape précédente a pris les questions d'un tag dont un thème avait besoin. Chaque tentative repart de zéro, avec un ensemble « déjà pris » vide.
3. **Après 5 échecs**, rien ne démarre. Le salon affiche un message qui nomme l'étape bloquante de la dernière tentative et ce qui manque, envoyé par `emission:error` dans le lobby comme pour le Joker dynamique. Par exemple : « Pas assez de questions pour « Le 4 à la suite » : 2 thèmes sur 4 avec ces tags. »

## Fonctionnement attendu

1. Dans « Créer un salon », on choisit le mode « Émission automatique ».
2. On choisit un modèle ou la composition libre. On règle les étapes sans sélecteur de quizz, puis on règle le filtre de tags global.
3. On crée le salon : l'émission (étapes, filtre global) est envoyée comme les autres parties autonomes.
4. Au premier « Commencer la partie » :
   - le serveur fait le test de faisabilité, puis jusqu'à 5 tentatives de génération de toutes les étapes, dans l'ordre ;
   - en cas d'échec, il renvoie l'erreur au lobby et rien ne démarre ;
   - en cas de succès, il garde les quizz générés dans le salon, et chaque étape joue le sien.
5. Les étapes suivantes utilisent les quizz déjà générés, sans nouveau tirage.
6. Les quizz générés disparaissent quand le salon est détruit.

## Choix laissés au constructeur

- Où vivent les quizz générés (champ du `Thread` ou de la `Room`) et comment une étape le signale (par exemple `step.quizz` remplacé par l'objet, ou un index).
- Le découpage en fonctions pures testables : génération par étape, regroupement des thèmes par tag, et accumulation de l'unicité. Les tests couvrent au minimum :
  - l'unicité entre étapes, entre thèmes et avec les questions neutres ;
  - l'échec qui nomme l'étape ;
  - le 4 à la suite à 4 thèmes avec 1 mystère ;
  - l'alternance des niveaux du 9 points.
- La façon de réutiliser `StepForm` dans « Créer un salon » sans son sélecteur de quizz.
- Les endroits qui écrivent des statistiques sur `step.quizz` (`statsManager`…) doivent ignorer les quizz générés.

## Décisions prises par Claude (à vérifier)

- **Nombres par défaut :** 15 questions pour une Liste classique, 30 pour un Duel classique. Pour les autres types, le minimum exigé par leur éditeur. Tous ces nombres se changent dans « Plus de détails ».
- **Moment du test de faisabilité :** il est fait au lancement, côté serveur. On pourrait aussi l'afficher en direct dans le formulaire ; ce n'est pas prévu pour l'instant.
- **Composition libre :** on peut choisir les modes de l'éditeur d'émission (`EMISSION_STEP_EDITOR_MODES`). Les variantes Coup par Coup, 9 points, Face à face et 4 à la suite ne viennent que des modèles, comme dans l'éditeur d'émission aujourd'hui.
- **Présentateur et arbitre :** ce sont les cases du formulaire du salon qui s'appliquent, comme pour les autres parties autonomes. Choisir un modèle coche par défaut « présentateur » si le modèle le prévoit (`hostModeEnabled`).
- **Tags trop restrictifs :** le filtre est figé à la création du salon. Après 5 échecs, il faut recréer le salon avec d'autres tags.
