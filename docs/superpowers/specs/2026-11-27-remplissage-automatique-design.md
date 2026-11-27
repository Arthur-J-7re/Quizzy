# Remplissage automatique des quizz et des thèmes

Date : 2026-11-27 — statut : en attente de validation

## Intention

Créer un quizz ou un thème demande aujourd'hui de choisir chaque question (ou chaque thème) à la main. On réutilise l'idée du tirage au hasard des étapes Points / Battle Royale pour **pré-remplir** les éditeurs : le créateur règle quelques critères, clique, et obtient une sélection qui respecte déjà les règles du type de quizz. Il garde la main ensuite : il réordonne, ajoute, retire avant d'enregistrer.

Au passage, on corrige une faille du tirage en partie : il peut aujourd'hui servir une question privée d'un utilisateur qui n'est pas dans le salon.

## Objectifs

- Un panneau « Remplissage automatique » dans **tous** les éditeurs :
  - par questions : Liste, Coup par Coup, Face à face, 9 points gagnants (ces trois-là via l'éditeur d'étape `ListFamilyStepEditor`), Joker en folie, création de thème, et les questions neutres du Grid ;
  - par thèmes : Grid, Pick & Ban, Timer, 4 à la suite (on choisit des thèmes **existants**, jamais créés à la volée).
- Une sélection pré-remplie qui respecte les règles du type (nombre, types de question, alternance des niveaux, proportions).
- Une visibilité appliquée côté serveur, à la création comme en partie.
- Des **tags de thème canoniques** : même système que les tags de question (collection, noms normalisés, sélecteur), mais une collection **séparée** de celle des questions (décision d'Arthur).
- Une zone « Thèmes sélectionnés » sous la liste des thèmes disponibles dans les 4 éditeurs par thèmes, avec le champ d'image dans cette zone pour le Pick & Ban.

## Non-objectifs

- Générer et enregistrer un quizz complet sans passer par l'éditeur.
- Créer des thèmes à la volée.
- Pondérer le tirage (popularité, questions jamais jouées…) : tirage uniforme.
- Changer les règles de validation existantes à l'enregistrement : elles restent le dernier mot.

## Anti-objectifs

- Une question privée d'un autre utilisateur qui apparaît dans un éditeur, ou une question privée tirée au hasard en partie.
- Un remplissage qui écrase ce que le créateur avait déjà choisi.
- Un remplissage qui échoue en silence quand la base n'a pas assez de questions.

## Règles validées avec Arthur

### Visibilité

- **À la création** (quizz ou thème) : questions publiques approuvées (`status: "approved"`) + questions du créateur connecté, quel que soit leur statut. Jamais une question privée d'un autre utilisateur. Thèmes : publics + ceux du créateur.
- **En partie** (tirage au hasard des étapes Points / Battle Royale) : **uniquement les questions publiques approuvées**. Une question privée peut être une ébauche, elle n'est jamais tirée au hasard. Elle reste utilisable quand son créateur l'a mise lui-même dans un quizz ou une émission privés : il la considère alors comme terminée. (Décision d'Arthur.)

### Niveaux

On reprend le code couleur existant (`levelColor`, `shared-types/scoring.ts`) : **facile = 1 à 3** (vert), **moyen = 4 à 7** (orange), **difficile = 8 à 10** (rouge). Une question sans niveau compte comme niveau 1, comme `levelColor`.

### Panneau « Remplissage automatique »

- **Combien** : nombre de questions ou de thèmes ; pré-rempli au minimum exigé par le type (30 pour le 9 points, 15 pour le Joker, 4 pour le 4 à la suite…).
- **Tags voulus / exclus** : même sélecteur que les étapes Points / Battle Royale (`TagFilterPicker`). Pour les thèmes, il propose les **tags de thème**, pas ceux des questions.
- **Niveau** : tous, facile, moyen, difficile, ou mélangé. Le 9 points gagnants **impose** l'alternance facile → moyen → difficile.
- **Type de question** : seulement quand l'éditeur ne l'impose pas (Liste classique, création de thème).
- **Compléter, pas remplacer** : la sélection en cours est gardée, le tirage exclut ses questions et ne tire que ce qui manque jusqu'au nombre demandé.
- **Manque de questions** : on remplit ce qu'on peut et on affiche combien il en manque (« 4 questions difficiles manquantes avec ces critères »).
- Le résultat atterrit dans la sélection de l'éditeur, modifiable comme une sélection manuelle (ordre, ajout, retrait).

### Zone « Thèmes sélectionnés »

Dans Grid, Pick & Ban, Timer et 4 à la suite :
- **En haut** : thèmes disponibles (recherche + remplissage automatique) ; un thème choisi n'y apparaît plus.
- **En dessous** : thèmes sélectionnés dans l'ordre, chacun avec monter/descendre et retirer.
- **Pick & Ban** : le champ d'URL d'image et son aperçu vivent dans la zone des sélectionnés.
- **4 à la suite** : le choix du thème mystère reste dans l'éditeur, parmi les sélectionnés.

## Approches considérées

- **A. Tirage côté serveur** (retenue, choix d'Arthur) : routes dédiées, visibilité dans la requête Mongo, règles par type dans des fonctions pures partagées. Tirage uniforme sur toute la base, sécurité indépendante du navigateur, et le même filtre corrige le tirage en partie.
- **B. Tirage dans le navigateur** à partir de `/question/search` : presque pas de code serveur, mais plafond de 200 résultats (on pioche toujours dans les mêmes sur une grosse base), règles dupliquées côté client, et le tirage en partie n'est pas corrigé. Écartée.
- **C. Génération directe d'un quizz enregistré** : écartée, Arthur veut pré-remplir l'éditeur.

## Ce qui est décidé sur le « comment »

### Règles par type (pures, partagées)

`shared-types/autoFill.ts` :
- `levelTier(level)` → `"easy" | "medium" | "hard"` (mêmes bornes que `levelColor`).
- `AutoFillRequest` : `{ profile, count, wantedTags, excludedTags, level: "all" | "easy" | "medium" | "hard" | "mixed", forcedType?, excludedIds: number[], currentCount, currentChoice?, currentFree? }`. Les modes autorisés sont **déduits du profil côté serveur** (jamais pris du client) ; `forcedType` ne sert qu'aux profils Liste et thème. `currentCount` permet de reprendre le cycle du 9 points là où la sélection s'arrête, `currentChoice` / `currentFree` de respecter la proportion du Joker. (Mon choix.)
- **Profils** par éditeur (`AUTO_FILL_PROFILES`) : modes autorisés, nombre minimal, niveau imposé ou non, découpage éventuel. Valeurs :
  - Liste : `FORCED_TYPE_ALLOWED_MODES` du type choisi (défaut `ALL`), pas de minimum ;
  - Coup par Coup : `INTRUS` à exactement 7 entrées ;
  - Face à face : `FACE_A_FACE` ;
  - 9 points gagnants : `FREE`, `DCC` ; minimum 30 ; niveau imposé, position `i` → facile / moyen / difficile selon `i % 3`, **en continuant le cycle après les questions déjà choisies** ;
  - Joker en folie : deux tirages, colonne à choix (`JOKER_CHOICE_MODES`) et colonne libre (`JOKER_FREE_MODES`), répartis pour que le total visé soit 2/3 – 1/3 (sélection actuelle comprise) ; minimum 15 ;
  - Création de thème : type au choix ;
  - Questions neutres du Grid : `FORCED_TYPE_ALLOWED_MODES.ALL`.
- **Mélangé** : on vise une répartition égale facile / moyen / difficile, et ce qui manque dans une tranche est complété par les autres.

### Tags de thème

- Nouvelle collection `ThemeTag` calquée sur `Tag` (`server/Collection/tag.ts`) et un `themeTagManager` calqué sur `tagManager` (`findOrCreate`, `lookupTagIds`, liste pour le sélecteur). Route `GET /theme-tag` comme `GET /tag`.
- `ThemeSchema.tags` passe de noms libres à des ids de `ThemeTag`. Les thèmes **embarqués** dans les quizz (copies) gardent ce qu'ils avaient, ils ne sont pas filtrés par le remplissage automatique.
- Migration `server/scripts/migrateThemeTags.ts` calquée sur `migrateQuestionTags.ts` : chaque nom libre existant devient un tag de thème canonique. (Mon choix : ne rien perdre des tags existants.)
- `CreateThemeForm` utilise le même éditeur de tags que les questions, branché sur les tags de thème ; les lectures de thème renvoient les noms (comme `attachTagNames` pour les questions).

### Serveur

- `POST /question/auto-fill` (auth) : body `AutoFillRequest` (validé avec zod) → `{ questions: Question[], missing: number }` dans l'ordre de tirage. Visibilité de création. Tirage par `$sample` filtré (tags, modes, niveau, `question_id ∉ excludedIds`).
- `POST /theme/auto-fill` (auth) : `{ count, wantedTags, excludedTags, minQuestions, excludedIds }` (tags = noms de tags de thème) → `{ themes, missing }`. Visibilité : thèmes du créateur + thèmes publics (même règle que `getAvailableThemes`), filtrés sur `questions.length >= minQuestions`.
- Le 9 points et le Joker sont composés à partir de plusieurs tirages (un par tranche de niveau ou par colonne) ; la composition vit côté serveur, dans une fonction appelée par la route.
- **Tirage en partie** : `getterPlay.getRandomDocWithTags` filtre toujours sur `status: "approved"`.

### Client

- `AutoFillPanel` (`client/src/component/AutoFill/`) : combien, tags, niveau, type (si non imposé), bouton « Remplir », message de manque. Props : le profil, la sélection actuelle, un callback qui reçoit les questions à ajouter.
- Branché dans `QuizzCreation` (Liste), `ListFamilyStepEditor` (Coup par Coup, Face à face, 9 points), `JokerQuizzCreation` (les deux colonnes en un clic), `CreateThemeForm`, et le sélecteur des questions neutres de `GridQuizzCreation`.
- `ThemeAutoFillPanel` + `SelectedThemesArea` (mêmes dossiers) pour `GridQuizzCreation`, `PickBanQuizzCreation`, `TimerQuizzCreation`, `FourInARowStepEditor`. `SelectedThemesArea` prend une prop optionnelle de rendu par thème (le champ image du Pick & Ban, le choix du mystère du 4 à la suite).

## Laissé au builder

- Mise en page du panneau et de la zone (style des éditeurs existants).
- Découpage exact des fonctions pures et des tests, en couvrant au minimum :
  - la visibilité, aussi bien à la création qu'en partie ;
  - l'alternance des niveaux du 9 points, y compris quand on complète une sélection existante ;
  - la proportion du Joker en complétant ;
  - « compléter sans remplacer » ;
  - le message de manque ;
  - les contraintes des thèmes (minimum de questions, Grid `cellsPerTheme`, Pick & Ban au moins 2).
