# Créer une question ou un thème sans quitter l'éditeur — design

## Intention

En construisant un quizz, un thème ou une étape d'émission, il manque souvent une question (ou un thème pour les modes à thèmes). Aujourd'hui il faut quitter la page, créer, revenir — et un quizz pas encore enregistré perd son brouillon. On veut créer **sur place** et que le résultat soit **directement ajouté** à ce qu'on construit. Deux usages, tous deux voulus par l'utilisateur : une question ponctuelle, et une série écrite d'affilée pour remplir le quizz.

## Décidé avec l'utilisateur

- **Règle** : partout où l'on peut **chercher une question**, un bouton pour **en créer une** ; partout où l'on peut **chercher un thème**, un bouton pour **en créer un**.
- **Forme** (validée sur prototype, branche `spike/creation-sur-place`) : un panneau qui glisse depuis la droite, par-dessus l'éditeur ; l'éditeur reste visible derrière ; `Échap` ou clic à côté ferme.
- **Panneau question** : « Créer et ajouter » (`Ctrl+S`, ferme le panneau) et « Créer, ajouter et en écrire une autre » (`Ctrl+Entrée`, vide le formulaire en gardant format, difficulté et tags ; compteur « N questions créées dans cette série »).
- **Panneau thème** : titre, tags (facultatifs), recherche et choix de **questions existantes** seulement — **on ne crée pas de question depuis le panneau thème**. « Créer le thème et l'ajouter au quizz » (`Ctrl+S`).
- Fonctionne pour un objet **pas encore enregistré** : le résultat est ajouté à la sélection en mémoire de l'éditeur, pas rattaché côté serveur.
- **Approche A** (voir Approches).

## Où

| Recherche de questions → bouton « + Nouvelle question » | Recherche de thèmes → bouton « + Nouveau thème » |
|---|---|
| Quizz Liste (`QuizzCreation`) | Grid (`GridQuizzCreation`, min = `cellsPerTheme`) |
| Grid, questions neutres | Pick & Ban (min 2) |
| Joker, les deux listes (choix : `JOKER_CHOICE_MODES`, libres : `JOKER_FREE_MODES`) | Timer (min 1) |
| Conquête (la question créée remplit la case sélectionnée) | Cinq Étages (min `CINQ_ETAGES_RUNGS` = 5) |
| Éditeur de thème (`CreateThemeForm`) | Étape « 4 à la suite » (`FourInARowStepEditor`, min 1) |
| Étape d'émission famille Liste (`ListFamilyStepEditor`, liste propre, verrouillée sur `questionMode`) | |
| Panneau « Nouveau thème » lui-même : **non** (décision ci-dessus) | |

Les minimums de thème reprennent ceux du remplissage automatique (`ThemeAutoFillPanel minQuestions`) de chaque éditeur.

## Conquête (décidé avec l'utilisateur)

- **Série** : la question créée remplit la case sélectionnée ; avec « en écrire une autre », le panneau passe à la **case vide suivante** (ordre de lecture) ; plus de case vide ⇒ le panneau se ferme.
- **Indice** (obligatoire, 40 caractères au plus, `CONQUETE_HINT_MAX`) : champ « Indice de la case B3 » en haut du panneau, compteur, **pré-rempli avec le premier tag** de la question (comme la grille tirée par tags), modifiable ; dans la liste « il manque ». En série, l'indice repart vide pour la case suivante puis se pré-remplit avec le tag conservé.
- **Coordonnées façon échecs** : une case se nomme par la lettre de sa colonne et le numéro de sa ligne (`B3`), partout dans l'éditeur Conquête (titre de la carte de case, panneau, grille de l'éditeur) au lieu de « Case 1 · 2 ». Mon choix, à confirmer : `A1` en haut à gauche (lecture de la grille à l'écran), lettres de gauche à droite, chiffres de haut en bas.

## Contraintes

- **Formats autorisés** : le panneau question ne propose que les formats acceptés là où il est ouvert : `forcedType` du quizz (« ALL » = tous), listes Joker, `questionMode` d'une étape. Un seul format autorisé ⇒ pas de choix de format affiché.
- Questions créées **privées** (comme « Enregistrer (privée) » de la page) ; l'envoi en validation reste celui de la page ou de l'envoi en masse.
- Raccourcis : le panneau est un dialogue (`aria-modal`) pour que les raccourcis de la page dessous (`Ctrl+S` de la page question par ex.) ne se déclenchent pas ; ses propres raccourcis passent avec `allowInModal`. Nouveaux raccourcis ajoutés à l'aide (`?`).
- `Ctrl/Cmd+Entrée` dans le champ des tags n'est plus intercepté (corrigé dans `ChipListInput` pendant le prototype, à garder).
- Code splitting : les panneaux n'embarquent pas framer-motion ; animation en CSS.
- Mobile : panneau pleine largeur.

## Approches

- **A (retenue)** : le bouton vit dans les composants de recherche. `QuestionPicker` reçoit `onCreate` (et `allowedModes`) et ouvre lui-même le panneau : les 5 éditeurs qui l'utilisent l'ont d'un coup, `ListFamilyStepEditor` le branche à la main. Les thèmes n'ont pas de sélecteur commun : bouton branché éditeur par éditeur (5). Le formulaire du panneau est **extrait de la page de création de question** (même composant pour la page et le panneau : 6 formats, pastilles de difficulté, éditeurs de réponses, tags, liste « il manque »), plus de version simplifiée.
- B (écartée) : panneau global ouvert depuis n'importe où (store façon toasts) avec rappel vers l'éditeur — plus indirect, chaque éditeur doit de toute façon dire où ranger le résultat ; inutile pour 11 endroits connus.

## Non-objectifs

- Pas de création de question depuis le panneau thème.
- Pas de modification d'une question ou d'un thème existant depuis le panneau.
- Pas de nouvelle route serveur : `POST /question/create`, `POST /theme/create`, `GET /question/by-ids`, `GET /theme/by-ids` suffisent.
- Pas d'image de thème dans le panneau (Pick & Ban garde son réglage d'image par thème dans l'éditeur).

## Choix faits à la relecture (à vérifier)

- **Étape Coup par Coup** : `ListFamilyStepEditor` exige des Intrus à exactement 7 entrées (`extraFilter`). Le formulaire extrait accepte une contrainte en plus des formats autorisés, qui s'ajoute à sa liste « il manque » : une question créée là est toujours éligible.
- Le bloc « Ajouter directement à… » (rattachement) n'apparaît pas dans le panneau : la cible est l'éditeur qui l'a ouvert.
- Fermer le panneau sans créer garde le brouillon tant que l'éditeur reste ouvert.
- Les questions proposées dans le panneau thème ne sont pas filtrées par le `forcedType` du quizz, comme la sélection de thèmes aujourd'hui.

## Laissé au builder

- Découpage exact de l'extraction (`QuestionFormFields` ou équivalent) tant que la page de création garde son rendu actuel.
- Libellé du bouton selon la cible (« au quizz », « au thème », « à l'étape », « à la case »).
- Retirer le code du prototype (`spike/creation-sur-place`) au profit de la version propre.
