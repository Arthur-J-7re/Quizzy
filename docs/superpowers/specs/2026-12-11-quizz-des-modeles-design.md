# Pages de création des quizz des modèles d'émission

## Pourquoi

Les modèles « 12 Coups de Midi » et « Questions pour un Champion » utilisent 4 types de quizz qui n'ont pas de page :
- 9 points gagnants ;
- Coup par Coup ;
- Face à face ;
- 4 à la suite.

On ne peut les créer qu'avec un petit formulaire caché dans l'étape d'émission. On ne peut ni les rouvrir pour les modifier, ni les retrouver une fois l'émission quittée.

Leurs règles ne sont pas toutes vérifiées. Au 4 à la suite, le formulaire accepte des thèmes d'une seule question, alors qu'il en faut au moins 12 par thème (règle donnée par l'utilisateur). Le moteur ne vérifie que « 4 thèmes ».

## Décisions de l'utilisateur

- Chacun de ces 4 quizz a sa page de création.
- Ces quizz **restent réservés aux modèles**. Pas de carte dans le choix du mode de quizz (`QuizzModeNav`) ni dans le menu de création. On y accède seulement depuis l'éditeur d'émission.
- Dans l'éditeur d'émission, « Créer un quizz » **redirige** vers la page, sans panneau.
- 4 à la suite : au moins **12 questions par thème**.

## Ce qu'on construit

1. **4 pages**, sur le modèle des autres éditeurs : `CreationPage`, cartes numérotées, « Avant d'enregistrer », `Ctrl+S`, bouton « i » avec son texte d'aide, et « Nouvelle question » / « Nouveau thème » sur place.

   | Quizz | Contenu | Règles vérifiées |
   |---|---|---|
   | 9 points gagnants | questions ordonnées (facile → difficile, valeurs 1, 2, 3 en boucle) | ≥ 30, libre ou DCC |
   | Face à face | questions ordonnées | ≥ 30, format Face à face |
   | Coup par Coup | questions ordonnées | Intrus à 7 entrées (pas de minimum ajouté) |
   | 4 à la suite | 4 thèmes, dont 1 mystère | exactement 4, ≥ 12 questions chacun |

   Adresses : `/quizz/9-points|face-a-face|coup-par-coup|4-a-la-suite/nouveau` et `/:id/modifier` (slugs ajoutés à `QUIZZ_MODE_SLUG`, donc `ROUTES.quizzNew/quizzEdit` marchent).

2. **Côté serveur**, le minimum de 12 questions du 4 à la suite est vérifié à la création, à la modification et au `preflightError`. Ainsi, un ancien quizz trop court est refusé dès le lobby.

3. **Dans l'éditeur d'émission** :
   - le formulaire caché des étapes 9 points, Coup par Coup, Face à face et 4 à la suite est remplacé par le sélecteur de quizz habituel, avec « Créer un quizz » et « Modifier ce quizz » (qui redirigent) ;
   - **brouillon d'émission** : avant de partir vers une page de quizz, l'éditeur garde son état en `sessionStorage`. Au retour, il le restaure et sélectionne dans l'étape d'origine le quizz qui vient d'être créé. La confirmation « vous allez perdre… » n'a donc plus lieu d'être.
   - Après « Créer » ou « Annuler », la page de quizz revient à l'émission.

## Non-buts

- Pas de place dans la bibliothèque ni dans le choix du mode.
- Pas de changement des moteurs de jeu, sauf la vérification des 12 questions.

## Choix laissés au constructeur (à vérifier)

- **Coup par Coup** : pas de minimum de questions ajouté, faute de règle connue. Seul le format Intrus à 7 entrées est contrôlé, comme aujourd'hui.
- Le brouillon d'émission sert aussi au bouton « Créer un quizz » des autres étapes (Grid, Timer…), ajouté juste avant.
- Les durées et barèmes de ces quizz gardent leurs valeurs par défaut. Un tour de 4 à la suite dure 90 s (`quizz.turnDurationMs`, conservé en modification).

## Approches envisagées

- **Pages dédiées + redirection + brouillon d'émission** : retenue.
- **Pages ouvertes dans un nouvel onglet** : rien à restaurer, mais deux onglets à gérer, et l'utilisateur a demandé une redirection.
- **Agrandir le formulaire de l'étape** : pas de modification possible après coup, et c'est ce qu'on veut quitter.
