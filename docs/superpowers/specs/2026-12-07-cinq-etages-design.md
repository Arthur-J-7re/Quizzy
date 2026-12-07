# Cinq Étages — conception

## Intention

Un jeu de plateau à la carte, sans buzzer : plusieurs thèmes, chacun une **échelle de 5 barreaux** de difficulté croissante (1 à 5 points). Chacun son tour, un joueur choisit un barreau et **lui seul** y répond. On choisit donc sa cible et son risque : viser 5 points ou assurer 1 point. Il remplace le type de quizz « Big Bucket », dont le projet n'a pas les droits sur le nom.

## Règles (décidées avec le chef de projet)

- **Plateau** : N thèmes × 5 barreaux, valeurs 1 (bas) à 5 (haut).
- **Tour** : ordre de passage **fixe** (le même à chaque tour). Le joueur dont c'est le tour choisit un barreau libre, puis répond seul. Tout le monde voit la question, le chrono et le résultat.
- **Points** : bonne réponse = valeur du barreau. Mauvaise réponse ou pas de réponse = 0, ou − valeur si la **pénalité** est activée (réglage).
- **Barreau joué** : il devient gris, qu'il ait été réussi ou raté. Pas de nom ni de ✓/✗ dessus.
- **Fin** : quand il reste moins de barreaux libres que de joueurs dans l'ordre de passage (on ne peut plus faire un tour complet), vérifié au début de chaque tour. Classement par points, podium habituel (`FinalRanking`).
- **Deux sources de plateau** :
  - **quizz préparé** de type `CINQETAGES` : des thèmes, chacun 5 questions placées sur les barreaux 1 à 5 ;
  - **plateau généré** : les thèmes sont des tags tirés au hasard (tags voulus/exclus en option), et les 5 questions suivent le niveau : 1-2 → barreau 1, 3-4 → 2, 5-6 → 3, 7-8 → 4, 9-10 → 5. Le chef de projet fait confiance aux niveaux.

## Visuel (validé sur maquette)

- Une **échelle en bois** par thème, style dessiné des avatars (trait `#1f2937`, barreaux un peu de travers), barreaux à la couleur du thème avec leur valeur, nom du thème dessous.
- Barreau joué : gris.
- Bandeau « À X de choisir un barreau », scores en pastilles sous le plateau.
- **Animation** : l'avatar du joueur grimpe jusqu'au barreau choisi, puis la question s'affiche. Bonne réponse : petit saut ; mauvaise : il glisse en bas. Le barreau devient gris.
- L'échelle est dessinée en JSX (géométrie calculée), comme le podium : pas en fichier `.svg`.

## Approche retenue : B, tout renommer en `CINQETAGES`

Écartée — A (garder `BIGBUCKET` en interne, ne renommer que l'affichage) : moins de travail, mais le nom sans droits reste dans le code et en base.

Retenue — B : le type de quizz `BIGBUCKET` est remplacé par `CINQETAGES` (thèmes de 5 questions ordonnées, sans `width`/`height`). Aucun écran ne crée de quizz Big Bucket aujourd'hui ; un script de migration convertit ceux qui existeraient en base (créés par l'API directe). Le mode de jeu et l'étape d'émission s'appellent aussi `CINQETAGES`.

## Où on y joue

- **Mode de salon** : 9ᵉ carte de `CreateRoom` (touche 9), plateau au hasard ou un de mes quizz.
- **Étape d'émission** : avec un quizz `CINQETAGES` ou un plateau généré (éditeur d'émission, `StepForm`).
- Présentateur et arbitre **en option**, comme les autres modes multi : le présentateur ne joue pas, l'arbitre corrige les réponses libres.

## Réglages

| Réglage | Bornes | Défaut |
|---|---|---|
| Nombre de thèmes (plateau généré) | 3–6 | 4 |
| Temps pour choisir un barreau | — | 15 s |
| Temps de réponse | 10–60 s | 20 s |
| Pénalité en cas d'erreur | oui/non | non |
| DCC servi en | Selon la marche / Carré / Cash | Selon la marche |
| Tags voulus / exclus (plateau généré) | — | aucun |

## Formats de question

Tous : QCM, Vrai/Faux, libre, DCC, Intrus, via `AnswerCard`. Réponses libres corrigées par `verify` (et l'arbitre s'il y en a un).

**Duo-Carré-Cash** (décision du chef de projet) : réglage « DCC servi en » : *Carré* (QCM à 4 propositions), *Cash* (réponse libre) ou *Selon la marche* (défaut) : barreaux 1, 2 et 3 en Carré, barreaux 4 et 5 en Cash. Jamais en Duo. Une bonne réponse rapporte la valeur du barreau, quel que soit le format.

## Cas limites (décisions de Claude, à vérifier)

- **Pas de choix en 15 s** : le serveur prend le barreau libre **le plus bas** (le plus petit thème en cas d'égalité), et le joueur a son temps de réponse.
- **Joueur déconnecté** au début de son tour : son tour est **sauté**, sans barreau consommé ni pénalité. Il reste dans l'ordre de passage et rejoue s'il revient.
- **Plateau généré** : seuls les tags ayant au moins 5 questions approuvées dans les formats autorisés sont candidats. Si une tranche de niveau est vide, on prend la question la plus proche en niveau, en gardant l'échelle croissante. Pas assez de tags → erreur « Pas assez de thèmes pour ce plateau. » dès le lobby (`preflightError`).
- **Quizz préparé** : chaque thème doit avoir exactement 5 questions ; l'éditeur refuse d'enregistrer sinon. Quizz absent ou inaccessible : refus dès le lobby (comme Grid/Pick & Ban).
- **Égalité au classement** : même rang, comme les autres modes.
- Règles expliquées par l'animateur du chef (section `[regles_cinq_etages]` de `repliques.txt`, **pas dans le commentaire d'en-tête**).

## Non-objectifs

- Pas de vol de question par les autres joueurs.
- Pas de mode équipe ni d'intégration dans l'Émission auto (générateur) pour l'instant.
- Pas de classement en direct animé au-delà des pastilles de score.

## Pour le constructeur

- Moteur `server/Class/CinqEtages/CinqEtagesGame.ts` sur `PhaseTimerEngine` (`ANSWER_GRACE_MS` sur la phase de réponse), règles de score et de fin dans une fonction pure testée.
- Contrat `shared-types/cinqEtages.ts` (`cinqetages:state|pick|question|result|finished|error`).
- Tirage du plateau généré à côté de `buildQuestionDrawer`.
- `outcomes.ts` reçoit le résultat ; `hostLines.ts` la section de règles ; raccourcis (choix de barreau au clavier) ajoutés à l'aide `?`.
- Éditeur de quizz sur le modèle de `PickBanQuizzCreation.tsx`, 5 emplacements numérotés par thème.
- Branche `feat/cinq-etages`, empilée sur `feat/phare-ouest` (PR #10 non mergée, mêmes fichiers touchés : `CreateRoom`, `_Thread`, `Room`, `outcomes`).
