# Import de questions par MCP : conception

## Intention

Arthur note des questions au fil de l'eau. Il veut pouvoir coller ses notes dans Claude Code et que les questions soient créées sur la **prod** (quizzy.bzh, sur son compte), sans les ressaisir dans le formulaire de création. Pour le moment, l'usage se limite à Claude Code. Plus tard, peut-être depuis un chatbot (claude.ai) : d'où un vrai serveur MCP plutôt qu'un script.

## Objectifs

- Coller des notes en vrac, dans n'importe quel format : c'est Claude qui en extrait les questions (format, réponses, propositions, tags, difficulté). Le MCP ne lit pas les notes.
- Claude montre la liste extraite et **attend la validation d'Arthur** avant toute création : les notes peuvent être ambiguës (quelle bonne réponse, quel format).
- Réutiliser les tags existants plutôt qu'en inventer de nouveaux, et signaler les doublons probables.
- Questions créées en statut `private`, le défaut de toute création. Arthur les relit dans « Mes créations » avant de les proposer ou de les approuver.

## Non-objectifs

- Pas d'approbation directe à l'import (possible plus tard, Arthur étant superadmin).
- Pas de modification ni de suppression de questions existantes, pas de rattachement à un quizz ou un thème, pas de dossier.
- Pas de version en ligne (MCP distant) pour l'instant.

## Anti-objectifs

- Ne jamais écrire directement dans la base Mongo de prod : tout passe par l'API HTTP et ses contrôles.
- Aucun secret dans le dépôt.

## Approches envisagées

- **A. Serveur MCP local (retenue)** : un dossier `mcp/` en Node/TS avec `@modelcontextprotocol/sdk`, transport stdio, qui appelle l'API de prod. Outils réutilisables dans toute session ; passage en ligne possible plus tard sans changer les outils.
- B. Script d'import d'un fichier JSON produit par Claude. Plus petit, mais sans outil réutilisable et à refaire pour un chatbot.
- Écartée : écriture directe en base via SSH (contourne les validations, risque pour la prod).

Arthur a choisi A.

## Ce qui est décidé

**Emplacement** : `mcp/` à la racine du dépôt, avec son propre `package.json`. Les dépendances sont `@modelcontextprotocol/sdk` et `zod` ; zod sert déjà côté serveur. Le MCP est déclaré dans `.mcp.json` à la racine (portée projet, versionné, sans secret).

**Configuration** : `mcp/.env`, ignoré par git, avec un `.env.example` versionné :
- `QUIZZY_API_URL` : `https://quizzy.bzh/local-api` pour la prod, `http://localhost:3000` pour tester en local ;
- `QUIZZY_USERNAME` et `QUIZZY_PASSWORD`.

**Connexion** : `POST /login { loginData: { username, password } }` au premier appel, jeton gardé en mémoire et envoyé en `Authorization` comme le fait le client. Sur une réponse 401, une seule reconnexion, puis l'appel est rejoué une fois. Le jeton expire au bout de 7 jours. Le serveur bloque après 10 échecs de connexion en 15 minutes : ne pas boucler sur une erreur d'identifiants.

**Outils** (noms et descriptions en français ; les descriptions rappellent à Claude la règle « montrer la liste et attendre la validation avant de créer ») :

| Outil | Appel API | Renvoie |
|---|---|---|
| `lister_tags` | `GET /tag` | les noms des tags existants |
| `chercher_questions { texte }` | `GET /question/search?search=…&scope=all&limit=10` | id, intitulé, format, statut des questions proches (doublons) |
| `creer_question { question }` | `POST /question/create` | `question_id`, ou l'erreur du serveur telle quelle |

**Forme d'une question** : une union zod discriminée par `mode`, qui reprend les clés de `buildPayload` (`client/src/component/CreateQuestion/questionDraft.ts`) et les règles de `draftChecklist` :
- commun à tous les formats : `title` non vide, `level` entre 1 et 10, `tags` (noms, au moins un ; le serveur les résout et crée ceux qui n'existent pas, via `resolveTags`) ;
- `QCM` : `choices { ans1..ans4 }` (tous remplis) et `answer` (1 à 4) ;
- `DCC` : `carre { ans1..ans4 }`, `answer`, `duo` (le leurre) et `cash` (au moins une réponse) ;
- `FREE` : `answers` (au moins une) ;
- `VF` : `truth` ;
- `INTRUS` : `entries` (le nombre fixé par `INTRUS_COUNT`), `intrusIndex` et `qcmTitle` ;
- `FACE_A_FACE` : `clues` (`CLUE_COUNT` indices) et `answers`.

La route `/question/create` ne valide pas la forme du corps : c'est donc le MCP qui la valide. Une question invalide est refusée avant l'appel, avec la liste de ce qui manque.

**Déroulé type** :
1. Arthur colle ses notes.
2. Claude appelle `lister_tags`, extrait les questions et affiche un tableau : intitulé, format, réponse, tags, difficulté.
3. Arthur corrige ou valide.
4. Pour chaque question, Claude appelle `chercher_questions`, signale les doublons probables, puis `creer_question`.
5. Claude fait un récapitulatif : questions créées, avec leur id, et questions refusées, avec la raison.

## Laissé au constructeur

- Comment lancer le MCP : `tsx`, ou un build `tsc` vers `dist/`, selon la version de Node.
- La forme exacte des messages d'erreur.
- Le test : un test unitaire du schéma zod (un cas valide et un cas invalide par format), puis un essai de bout en bout contre le serveur local (`npm run seed`), avant de basculer `QUIZZY_API_URL` sur la prod.
- Une ligne dans `CLAUDE.md` et le `README` pour dire comment configurer et utiliser le MCP.
