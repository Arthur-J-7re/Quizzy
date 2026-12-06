# Import de questions par MCP : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un serveur MCP local (stdio) qui permet à Claude Code de lister les tags, chercher des doublons et créer des questions sur Quizzy via l'API HTTP.

**Architecture:** Le dossier `mcp/` est un mini-projet Node autonome. Il contient trois modules :
- `questionSchema.ts`, la validation zod d'une question par format ;
- `quizzyApi.ts`, un client HTTP qui gère la connexion et une seule reconnexion sur 401 ;
- `index.ts`, le serveur MCP qui expose les trois outils.

Node 22 exécute le TypeScript directement : on lance `node src/index.ts`, sans build ni `tsx`.

**Tech Stack:** Node 22 (strip-types natif, `--env-file`), `@modelcontextprotocol/sdk`, `zod`, vitest et typescript en dépendances de dev.

**Spec:** `docs/superpowers/specs/2026-12-06-mcp-import-questions-design.md`

## Global Constraints

- Noms d'outils, descriptions, messages d'erreur, commentaires et commits en français. Commits au format `type(mcp): …`.
- Le MCP n'écrit jamais en base : uniquement l'API HTTP (`QUIZZY_API_URL`).
- Pas d'outil de modification ni de suppression.
- Aucun secret versionné : `mcp/.env` est couvert par la règle `.env` du `.gitignore` racine. Le vérifier avec `git check-ignore`.
- Connexion : `POST {API}/login` avec le corps `{ loginData: { username, password } }`. La réponse est `{ success, data: { token } }`, puis le jeton part en `Authorization: Bearer <token>`. Le serveur bloque après 10 échecs en 15 minutes : jamais de boucle de reconnexion, au plus une reconnexion par appel.
- Les clés d'une question suivent `buildPayload` (`client/src/component/CreateQuestion/questionDraft.ts:95`). Les bornes viennent de ce même fichier : `INTRUS_COUNT = 7`, `CLUE_COUNT = 4`, `MAX_TAGS = 5`, propositions numérotées de 1 à 4.
- Les questions sont créées sans `publish`, sans `themeIds` et sans `quizzListIds` : elles arrivent donc en statut `private`.

## Review Focus

- Mauvais mot de passe : erreur claire « Connexion à Quizzy refusée », sans seconde tentative (test de la tâche 2).
- Jeton expiré en cours de session (401) : reconnexion une seule fois, puis l'appel est rejoué. Un second 401 remonte en erreur (tâche 2).
- Le serveur répond 400 ou 500 à la création : son `message` est renvoyé à Claude, sans plantage du MCP (tâche 2).
- DCC dont le leurre `duo` est la bonne réponse, ou tags vides, en blanc ou au-delà de 5 : refus avant l'appel (tâche 1).
- `QUIZZY_API_URL` avec un `/` final : pas de `//login` (tâche 2).

---

### Task 1: Projet `mcp/` et schéma des questions

**Files:**
- Create: `mcp/package.json`, `mcp/tsconfig.json`, `mcp/src/questionSchema.ts`
- Test: `mcp/src/questionSchema.test.ts`

**Interfaces:**
- Produces:
  - `questionSchema` : union zod discriminée sur `mode` ;
  - `type QuestionInput = z.infer<typeof questionSchema>` ;
  - `formatIssues(error: z.ZodError): string` : liste lisible des problèmes, un par ligne, avec le chemin du champ.

- [ ] **Step 1: Scaffold.**
  - `package.json` : `"type": "module"`, `"private": true` ;
  - scripts : `"start": "node --env-file=.env src/index.ts"`, `"test": "vitest run"`, `"typecheck": "tsc --noEmit"` ;
  - `tsconfig.json` : `strict`, `module`/`moduleResolution` `nodenext`, `allowImportingTsExtensions`, `noEmit`, `erasableSyntaxOnly` (ce que Node sait retirer : pas d'`enum`) ;
  - lancer `npm install @modelcontextprotocol/sdk zod` et `npm install -D vitest typescript @types/node`.

- [ ] **Step 2: Write the failing tests** in `questionSchema.test.ts`. La base commune vaut `{ title: "Capitale de la France ?", level: 3, tags: ["géographie"] }`.

  Doivent passer :
  - un exemple valide par format :
    - `QCM` : `choices { ans1..ans4 }`, `answer: 2` ;
    - `DCC` : `carre`, `answer: 1`, `duo: 3`, `cash: ["Paris"]` ;
    - `FREE` : `answers: ["Paris"]` ;
    - `VF` : `truth: true` ;
    - `INTRUS` : 7 `entries`, `intrusIndex: 6`, `qcmTitle` ;
    - `FACE_A_FACE` : 4 `clues`, `answers` ;
  - les espaces autour de `title`, des tags et des réponses sont retirés (`trim`).

  Doivent échouer :
  - `level: 0` et `level: 11` ;
  - `tags: []`, `tags: ["  "]`, et 6 tags ;
  - `QCM` avec `ans3: ""` ;
  - `QCM` avec `answer: 5` ;
  - `DCC` avec `duo === answer`, qui doit donner le message « Le leurre du Duo doit être une mauvaise proposition. » ;
  - `DCC` avec `cash: []` ;
  - `FREE` avec `answers: [""]` ;
  - `INTRUS` avec 6 entrées, ou `intrusIndex: 7` ;
  - `FACE_A_FACE` avec 3 indices ;
  - un `mode` inconnu (`"BUZZ"`).

  Enfin, `formatIssues` sur un `QCM` sans `ans3` contient `choices.ans3`.

- [ ] **Step 3: Run** `cd mcp && npx vitest run`. Expected: FAIL (module absent).

- [ ] **Step 4: Implement** `mcp/src/questionSchema.ts`. Messages en français. Le refinement `duo !== answer` porte sur la branche DCC (`superRefine` sur l'union, ou `.refine` après la branche si zod 4 le permet sur une union discriminée).

- [ ] **Step 5: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS, 0 erreur.

- [ ] **Step 6: Commit** `feat(mcp): schéma de validation des questions à importer` (inclure `package-lock.json`, vérifier que `node_modules` est ignoré).

### Task 2: Client de l'API Quizzy

**Files:**
- Create: `mcp/src/quizzyApi.ts`
- Test: `mcp/src/quizzyApi.test.ts`

**Interfaces:**
- Consumes: `QuestionInput` (tâche 1).
- Produces: `createQuizzyApi(cfg: { baseUrl: string; username: string; password: string; fetch?: typeof fetch })`, qui renvoie :
  - `listTags(): Promise<string[]>` : `GET /tag`, noms seulement ;
  - `searchQuestions(texte: string): Promise<{ question_id: number; title: string; mode: string; status: string }[]>` : `GET /question/search?search=…&scope=all&limit=10`, à partir des `items` ;
  - `createQuestion(q: QuestionInput): Promise<number>` : `POST /question/create`, renvoie le `question_id` ;
  - en cas d'échec, une `Error` dont le message est le `message` du serveur, sinon « Erreur HTTP <code> ».

- [ ] **Step 1: Write the failing tests** with a fake `fetch` qui enregistre les appels et rejoue des réponses scriptées :
  - `connexion paresseuse` : le premier `listTags` appelle `/login` puis `/tag` avec `Authorization: Bearer T1` ; un second `listTags` n'appelle plus `/login`.
  - `reconnexion unique sur 401` : `/tag` répond 401, puis `/login` (T2), puis `/tag` 200 ; le résultat est correct et le second `/tag` porte `Bearer T2`.
  - `second 401` : 401, login, 401, et ça rejette sans 3ᵉ login.
  - `mauvais identifiants` : `/login` répond 401 `{ success:false }`, ça rejette avec « Connexion à Quizzy refusée », un seul appel `/login`.
  - `erreur serveur à la création` : 400 `{ message: "Mode de question inconnu." }` rejette avec ce message.
  - `slash final` : avec `baseUrl: "http://x/api/"`, l'URL appelée est `http://x/api/login`.
  - `corps de création` : `createQuestion` envoie le JSON de la question tel quel (`mode`, `title`, `level`, `tags`, champs du format), sans `publish` ; il renvoie `42` pour `{ success:true, question_id: 42 }`.
  - `recherche` : `searchQuestions("Paris")` encode le texte dans l'URL et ne renvoie que les 4 champs listés.

- [ ] **Step 2: Run** `npx vitest run src/quizzyApi.test.ts`. Expected: FAIL (module absent).

- [ ] **Step 3: Implement** `mcp/src/quizzyApi.ts`. `fetch` global par défaut ; jeton gardé dans la closure ; `GET /tag` sans authentification n'en a pas besoin, mais passer par le même chemin reste simple.

- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 5: Commit** `feat(mcp): client de l'API Quizzy avec reconnexion`.

### Task 3: Serveur MCP, configuration et documentation

**Files:**
- Create: `mcp/src/index.ts`, `mcp/.env.example`, `.mcp.json` (racine)
- Modify: `CLAUDE.md` (une sous-section « Import de questions (MCP) »), `README.md` (une ligne qui renvoie vers `CLAUDE.md`)

**Interfaces:**
- Consumes: `questionSchema`, `formatIssues` (tâche 1) ; `createQuizzyApi` (tâche 2).

- [ ] **Step 1: Implement `mcp/src/index.ts`.**
  - Il lit `QUIZZY_API_URL`, `QUIZZY_USERNAME` et `QUIZZY_PASSWORD`, et sort en erreur (stderr) si l'une manque.
  - Il crée un `McpServer` nommé `quizzy`, avec `StdioServerTransport`.
  - Il enregistre trois outils :
    - `lister_tags` ;
    - `chercher_questions { texte }` ;
    - `creer_question { question }`. Son entrée est validée par `questionSchema` dans le handler, pour que l'erreur détaillée de `formatIssues` revienne à Claude comme résultat `isError`, et non comme rejet opaque du SDK.
  - Toute erreur de l'API devient un résultat `isError` avec son message.
  - Rien sur stdout hors du protocole : les logs vont sur stderr.

  La description de `creer_question` contient mot pour mot : « Avant de créer, montre à l'utilisateur la liste des questions extraites et attends sa validation. Appelle chercher_questions pour signaler les doublons probables. » Elle décrit aussi les champs de chaque format, en reprenant la spec.

- [ ] **Step 2: Configuration.**
  - `mcp/.env.example` contient les 3 variables, avec `QUIZZY_API_URL=http://localhost:3000` et, en commentaire, la prod `https://quizzy.bzh/local-api`.
  - `.mcp.json` :
    ```json
    { "mcpServers": { "quizzy": { "command": "node", "args": ["--env-file=mcp/.env", "mcp/src/index.ts"] } } }
    ```
  - Vérifier que Claude Code lance le serveur depuis la racine du dépôt. Sinon, passer à `"cwd"` ou à des chemins absolus, et noter le choix dans `CLAUDE.md`.
  - `git check-ignore mcp/.env`. Expected: la commande affiche le chemin.

- [ ] **Step 3: Vérification de bout en bout en local.**
  1. Mongo, `npm run seed` et le serveur de dev sont lancés.
  2. `mcp/.env` est pointé sur `http://localhost:3000` avec le compte `Dev` / `quizzydev`.
  3. Lancer `npx @modelcontextprotocol/inspector --cli node --env-file=.env src/index.ts --method tools/list` depuis `mcp/`. Expected: les 3 outils.
  4. Puis `--method tools/call --tool-name creer_question` avec un QCM valide. Expected: un `question_id`.
  5. La question apparaît dans « Mes créations » de `Dev` en statut privé.
  6. Le même appel avec `duo === answer` en DCC donne une erreur `isError` qui contient le message du leurre.

- [ ] **Step 4: Documentation.** Dans `CLAUDE.md`, en 5 à 8 lignes : à quoi sert le MCP, `cd mcp && npm install`, copier `.env.example` en `.env`, la prod est `https://quizzy.bzh/local-api`, les questions arrivent en privé, et le déroulé « coller ses notes, valider le tableau, création ».

- [ ] **Step 5: Run** `cd mcp && npx vitest run && npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 6: Commit** `feat(mcp): serveur MCP d'import de questions`.

Le passage sur la prod (mettre ses identifiants dans `mcp/.env`) est fait par Arthur, hors plan.
