# Quizzy — notes pour Claude

Plateforme de quiz multijoueur en temps réel. Le setup, l'organisation et les modes de jeu sont détaillés dans [README.md](README.md) ; la dette technique et les phases dans [ROADMAP.md](ROADMAP.md) et [CODE_QUALITY.md](CODE_QUALITY.md). Les specs et plans de features sont dans `docs/superpowers/`.

## Conventions

- Code, commentaires, commits et UI **en français**. Les commentaires expliquent le *pourquoi* (bug évité, contrainte serveur), pas le quoi.
- Commits : `type(portée): message` (`feat(client): …`, `fix(sécurité): …`, `perf(server): …`).
- `client/` (React 18 + Vite + MUI 6), `server/` (Express + Socket.io + Mongoose), `shared-types/` (contrat commun, alias dans `client/tsconfig.app.json` **et** `client/vite.config.ts`).
- Le serveur est la seule source de vérité du jeu : les plateaux client ne font qu'afficher les événements `<mode>:state|question|result|finished`.

## Lancer en local

1. `docker compose up -d` : MongoDB sur `localhost:27017`, mongo-express sur http://localhost:8081.
2. `server/.env` (copie de `.env.example`, avec un `JWT_SECRET`), puis `cd server && npm run dev` : API et socket sur le port 3000.
3. `cd client && npm run dev` : http://localhost:5180 (proxy `/local-api` et `/socket.io` vers le port 3000).
4. **Base neuve : `cd server && npm run seed`.** Crée le compte superadmin `Dev` (mot de passe `quizzydev`, la connexion se fait au pseudo) et 45 questions approuvées (QCM, VF, libre, DCC, intrus) sur 7 tags. Le seed est idempotent et refuse de tourner en production. Sans lui, tout mode à tirage aléatoire (Points, BR, Joker dynamique, émission auto) échoue avec « Aucune question ne correspond aux tags choisis. », car le tirage ne prend que des questions `approved`.

Pas besoin de `client/.env` : sans `VITE_SERVER_URL`, `requestScheme.ts` passe par le proxy `/local-api`. Avant ce correctif, chaque appel HTTP partait vers `undefined/…` en local.

Le client fait un `server.warmup` sur `main.tsx`/`PlayRoutes.tsx` : sans lui, la pré-optimisation à froid des dépendances (MUI) prenait environ 15 s à la première visite et déclenchait le filet d'erreur d'`index.html`. Ce filet attend 30 s en dev et 6 s en prod. Importer les icônes par chemin (`@mui/icons-material/Add`), jamais depuis le barrel `@mui/icons-material`. Sous Windows, arrêter la tâche `npm run dev` peut laisser tourner le `node` de Vite sur le port 5180 : le tuer explicitement.

## Vérifications avant commit

| | serveur | client |
|---|---|---|
| Types | `npm run typecheck` | `npx tsc -b` |
| Build | `npm run build` | `npm run build` |
| Tests | `npm test` | — |
| Lint | — | `npm run lint` (des `any` existaient déjà dans `Room.tsx` et `formatGivenAnswer.ts`) |

**Tolérance réseau** : les phases de réponse (List, Points, BR, Grid, Pick & Ban) passent `ANSWER_GRACE_MS` (600 ms) à `startPhaseTimer`. Le chrono client démarre à la réception de la question, un peu après celui du serveur, et une réponse donnée à la dernière seconde était sinon jetée et comptée « trop tard ». `phaseEndsAt`, donc le temps affiché, ne change pas.

Le `dev` du serveur tourne en `--transpile-only` : il ne signale pas les erreurs de types.

Tests serveur : les lancer **depuis PowerShell** avec un port libre (`$env:PORT='3999'; npm test`). Sous Git Bash, le chemin en `/c/...` (lettre de lecteur en minuscule) charge vitest en double et les 35 fichiers échouent avec « Cannot read properties of undefined (reading 'config') ». Sans `PORT`, ils entrent en collision avec le serveur de dev (`EADDRINUSE :3000`).

## Front-end : style et « dopamine » (branche `feat/front-dopamine`)

**Décisions produit (2026-12-02)** :
- **On garde le style actuel** : palette shadcn « zinc » + vert logo `#22c55e`, indigo `#5850e0` en couleur d'appoint, fond vert pâle à pois. Les jetons sont dans `client/src/pages/CommonCss.css` et `client/src/theme.ts`, à garder synchronisés. L'upgrade ajoute du mouvement, du son et du feedback, pas une nouvelle identité visuelle.
- **Sons synthétisés** en Web Audio (aucun fichier audio), avec un bouton mute mémorisé par navigateur.
- **Dépendances validées** : `framer-motion` (transitions, listes, compteurs) et `canvas-confetti`.

### Le module `client/src/fx/`

Tout effet passe par ce module, ne pas réimplémenter ailleurs.

| Fichier | Rôle |
|---|---|
| `sound.ts` | `play(name, { pitch, volume, duration })` : sons synthétisés (`tap`, `select`, `submit`, `correct`, `wrong`, `tick`, `tickUrgent`, `timeUp`, `whoosh`, `join`, `go`, `streak`, `eliminated`, `fanfare`, `victory`, `pop`, ainsi que `notify` et `errorSoft` pour les toasts). Sons comiques pour les ratés des autres joueurs : `boing`, `honk`, `wahwah`, joués avec `volume` < 1. Bruitages des taunts : `TAUNT_SOUNDS` (8 sons, un par figure). Sons de cérémonie : `drumroll` et `riser` (durée réglable par `duration`), `crash`, `heartbeat`, `impact`. Mute : `toggleMuted`/`isMuted`, stocké dans localStorage `quizzy:muted`. `installAudioUnlock()` (appelé dans `main.tsx`) réveille l'AudioContext au premier geste. Anti-rafale : 40 ms par son. |
| `celebrate.ts` | `burst`, `burstFrom(el)`, `cannons`, `fireworks`, `vibrate`, `shake` (secoue `#root`), `reducedMotion()`. Les confettis respectent `prefers-reduced-motion`. |
| `BodyPortal.tsx` | **Tout calque en `position: fixed` passe par `<BodyPortal>`** : arène, `GameFx`, toasts, bouton son flottant, indice `G…`. `shake()` anime un `transform` sur `#root`, et un ancêtre transformé devient la référence des éléments fixed : la barre des avatars sautait en bas de la page à chaque mauvaise réponse. |
| `hooks.ts` | `useHotkey(keys, handler, { enabled, allowInInputs, allowInModal })`, `useMuted()`, `isTypingTarget`, `modalOpen`. Par défaut, un raccourci est ignoré quand le focus est dans un champ ou qu'un Modal/Menu MUI est ouvert. |
| `outcomes.ts` | `onOutcomes(socket, handler)` traduit les `*:result`/`reveal` de **tous** les modes en une liste commune d'`Outcome { player, verdict, points, detail, compact }`. Il est partagé par `GameFx` (le joueur courant) et `PlayersArena` (les autres joueurs). **Un nouveau mode de jeu ajoute son événement de résultat ici.** |
| `GameFx.tsx` | Couche d'effets montée **une seule fois** dans `Room.tsx` (lobby + jeu). Reçoit les résultats via `onOutcomes` et transforme ceux du joueur (alias pseudo + id d'équipe) en toast « Bonne réponse ! +N », flash de bord d'écran, son, vibration, compteur de série (le son monte d'un cran par bonne réponse consécutive). **Pas de confettis sur une bonne réponse** (décision produit) : ils sont réservés au classement final. Aussi : `whoosh` à chaque question, splash « C'est parti ! » sur `Starting game`. Purement décoratif. Les sons de question (`whoosh`) restent branchés ici, événement par événement. |
| `CountdownBadge.tsx` | Compte à rebours de tous les plateaux : anneau de progression, chiffre animé, orange à ≤ 2×`urgentAt`, rouge pulsant + tic-tac à ≤ `urgentAt` (5 s), buzzer à 0. Le total est déduit de la plus grande valeur vue. Usage : `<CountdownBadge seconds={countdown} className="xxxCountdown" />`. **Le son n'est joué que pour qui doit encore agir** : `GameHud countdownSound`, qui vaut par exemple `!hasAnswered` ou `myTurn`. Sinon, un joueur qui avait déjà répondu entendait le buzzer « temps écoulé » avant son résultat, comme une faute. |
| `AnimatedNumber.tsx` | Nombre qui défile vers sa nouvelle valeur (scores). `from={value}` pour ne pas animer le premier rendu. |
| `SoundToggle.tsx` | Bouton son : dans la `Banner`, et flottant en bas à droite dans un salon (`className="fxFloatingSound"`). |
| `GlobalShortcuts.tsx` | Monté dans le `Router` (`main.tsx`). Gère `?` (aide), `/` (focus sur le premier champ dont le libellé contient « recherch »), `M` (mute), la navigation `G` + lettre façon GitHub (`h` accueil, `p` jouer, `j` rejoindre, `s` créer un salon, `q` questions, `z` quizz, `t` thèmes, `e` émissions, `m` messages, `c` nouvelle question), et un « tap » sonore sur tout bouton (`data-sfx="off"` pour l'exclure). Composant `Kbd` pour afficher une touche. |
| `toast.ts` + `Toaster.tsx` | **Seul système de notification** : `toast.success/error/warning/info(msg, { celebrate, duration, action, title })` et `await confirmDialog({ title, message, danger, confirmLabel })`, qui remplace `window.confirm`. `<Toaster />` et `<ConfirmHost />` sont montés dans `main.tsx`. Les toasts survivent à la navigation : on appelle `toast.success(...)` puis `navigate(-1)` tout de suite. Un même message relancé secoue le toast existant au lieu d'en empiler un second, et il y a au plus 4 toasts visibles. La barre de progression ferme le toast et se met en pause au survol. Filet global : toute `ApiError` rejetée sans `catch` devient un toast d'erreur. `errorMessage(err, fallback)` pour formater une erreur. **Plus de `alert`, `window.confirm` ni de toast local par page.** Le style est en CSS pur (pas de framer, le composant est dans le chunk principal). |
| `fx.css` | Importé globalement. Fournit les variables `--fx-spring` et `--fx-out`, l'enfoncement et la levée des boutons MUI et natifs, `.fxPulse` (halo sur le bouton principal), `.fxKbd`/`.fxKbdHint`, `.fxPage` (entrée de page), `.fxStagger` (cascade via `style={{ "--i": i }}`, base optionnelle `--stagger-base`), `.fx-shake`, et les styles des toasts et du compte à rebours. Bloc `prefers-reduced-motion` et bloc `@media (hover: none)` (pas de touches affichées ni de survol collant sur écran tactile). |

### Raccourcis en jeu

- `AnswerCard` (socle QCM/VF/Intrus/DCC/Free) : `1`–`9` (ou `A`–`D` jusqu'à 4 options) pour choisir, `Entrée` pour valider, double-clic pour choisir et valider d'un coup. Badge de touche sur chaque tuile, état verrouillé après envoi (pas de renvoi en double de la même réponse), le bouton Valider reste désactivé tant que rien n'est choisi, autofocus sur le champ libre.
- Présentateur (List, Points, BR) : `Espace` ou `→` pour la question suivante.
- Lobby (hôte) : `Entrée` lance la partie.
- L'aide (`?`) liste tout. **Un nouveau raccourci doit y être ajouté.**

### Autres points d'implémentation

- `FinalRanking` (commun à tous les modes et à la fin d'émission) est une cérémonie façon remise de prix d'environ 10 s, sur un **vrai podium dessiné en SVG** (`PodiumDrawing` : marches or/argent/bronze en perspective, dessus en fuite, chiffres gravés, socle commun, halo doré derrière la 1ʳᵉ marche). Les avatars sont des éléments HTML posés sur le dessus des marches, positionnés en % du `viewBox`, avec une taille qui suit la largeur rendue (`ResizeObserver`). Le nom et le score sont sur une plaque, sur la face avant. **Thème clair du site** (un fond noir a été essayé, puis refusé). **N'animer que `transform`/`opacity`** : les faisceaux floutés, filtres et ombres animées saccadaient. Déroulé :
  1. intro sur un `riser` ;
  2. places 4+ dévoilées du dernier au 4ᵉ ;
  3. roulement de tambour, puis la 3ᵉ marche ;
  4. **finale** : les deux premiers face à face, dans un ordre alphabétique pour ne rien trahir, et le projecteur hésite entre eux de plus en plus vite (battements de cœur, roulement) ;
  5. coup de cymbale : le vainqueur monte sur la 1ʳᵉ marche.

  Viennent ensuite un badge « À N pts près ! » quand l'écart en tête est serré, puis un message personnel (« Tu termines 5ᵉ sur 8 · à 3 pts du podium »). Le bouton « Passer » ou `Espace`/`Entrée` saute directement à la fin. Avec `celebrate={false}` ou `prefers-reduced-motion`, le classement s'affiche sans mise en scène. En fin d'émission, `onContinue` affiche « Revenir au salon » (ou `Entrée`) une fois la cérémonie finie. De retour au salon, le chef peut relancer : `Thread.start` sur une émission terminée la remet à zéro (`EmissionStepRunner.restart` : 1ʳᵉ étape, scores, éliminés et équipes effacés, questions régénérées pour une émission automatique).
- **Arène des joueurs** (`component/GameUI/PlayersArena.tsx`, montée par `Room` pendant la partie) : tous les avatars restent visibles en bas d'écran (sans présentateur, arbitre ni éliminés de l'émission).
  - Bonne réponse : aura verte, saut et pastille « +N » en bas à droite de l'avatar.
  - Raté : aura rouge, secousse et « ✗ » ; absence de réponse : « zzz » ; élimination en BR : « KO », puis l'avatar reste grisé.
  - Les ratés des **autres** jouent un son comique à volume réduit (au plus 2 par question, joués après le son du joueur), et leurs bonnes réponses un `pop` discret.
  - En duo, l'id d'équipe est étendu à ses membres.
  - `.gArenaList` défile horizontalement, donc `overflow-x: auto` rogne aussi à la verticale. La marge intérieure (30 px en haut), compensée par une marge négative, laisse la place aux sauts et aux auras. Les pastilles restent posées sur l'avatar : ne pas les faire sortir par le haut.
  - **Taunts** : bouton « Chambrer » ou `T`. **Pas de texte** (décision produit) : le client envoie `player:taunt { kind }`, l'index d'une figure tirée au hasard dans `TAUNT_FIGURES` (`shared-types/avatar.ts` : salto arrière, salto avant, vrille, super saut, toupie, dandinement, trampoline, gelée). Le serveur valide avec `sanitizeTaunt`, limite à un taunt toutes les `TAUNT_COOLDOWN_MS` (2,5 s) par socket et relaie `player:taunted { name, kind }` au salon. Chez chacun, le taunteur fait sa figure (classe `.fig-<nom>` dans `GameUI.css`, montée de 24 px au plus à cause du rognage de la liste, 1,4 s au plus), les autres avatars sautillent en cascade, et le bruitage de la figure joue (`TAUNT_SOUNDS` dans `sound.ts`, même index : na-na-nère, kazoo, sifflet à coulisse, canard, klaxon, prout de bouche, coucou, cloche à vache). **Nouvelle figure = l'ajouter à `TAUNT_FIGURES`, écrire sa `.fig-<nom>` et lui associer un son.** Le bouton affiche une jauge de recharge.
  - L'arène est masquée sur `*:finished` pour laisser la place à la cérémonie. `.roomInGame` lui réserve de la place en bas.
- **Échec de démarrage** : `Thread.preflightError` refuse dès le lobby (`emission:error`) une étape LIST/GRID/PICKANDBAN/TIMER/DUEL non dynamique dont le quizz est absent ou inaccessible. Avant, le refus partait après « Starting game » sur `<mode>:error`, et le plateau, toujours sans état, restait sur son écran d'attente (« La grille se prépare »). Filet côté client : `Room` écoute `socket.onAny`. Un `*:error` reçu après « Starting game » mais avant tout `*:state|question|memorize|…` affiche « La partie n'a pas pu démarrer » avec un bouton de retour au salon. L'éditeur d'émission refuse aussi d'enregistrer une étape sans quizz.
- Tableaux de scores en direct (Points, BR) : `motion.li layout` pour que les lignes glissent quand le classement change.
- Lobby : joueurs qui apparaissent en « pop » avec un son `join`, compteur de joueurs, bouton Commencer qui pulse.
- **Code splitting** : `PlayRoutes` et `PickBanInGamePreview` sont en `lazy()`. framer-motion ne doit pas revenir dans le chunk principal : ne pas importer un plateau ou un composant `fx` animé (`GameFx`, `CountdownBadge`, `AnimatedNumber`) depuis une page hors `/play` sans `lazy()`. Les modules `sound`, `hooks` et `celebrate` peuvent être importés partout.
- **Création de question** (`pages/QuestionForm/QuestionCreationForm.tsx`, styles `QuestionCreation.css`, préfixe `qf`) : cartes numérotées (format en 6 cartes à la création, question + difficulté 1-10, réponses propres au format, tags + rattachement), et à droite une colonne collante avec « Avant d'enregistrer » (liste de ce qui manque, barre de progression), les boutons d'enregistrement (`Ctrl+S`) puis l'aperçu côté joueur. Un seul état `QuestionDraft` pour les 6 formats (`component/CreateQuestion/questionDraft.ts` : `draftFromSeed`, `buildPayload` qui garde les clés attendues par le serveur, `draftChecklist`) ; éditeurs dans `QuestionEditors.tsx`, aperçu dans `QuestionPreview.tsx`. `TagEditor`, `AnswerListEditor` et `QcmChoiceGrid` ne servent plus qu'à la correction admin (`QuestionBacklog`). Les champs utilisent `.qfInput.qfInput` : `CreateQuestionCss.css` stylise tous les `input` avec un sélecteur plus spécifique qu'une classe.
- `KeyedRoutes` (dans `main.tsx`) et `PlayRoutes` enveloppent les routes dans `<div key=… className="fxPage">`. La clé garde le remontage voulu (formulaire neuf à chaque adresse, socket conservé sous `/play`).

### Header, avatars, salon

- **Header unique** : `component/Banner/Banner.tsx` est monté **une seule fois** dans `main.tsx`, et n'est plus inclus page par page. Il est masqué sur `/play/room/*` et `/play/show/*`, qui sont plein écran. Il est sticky avec une ombre qui s'accentue au défilement. Tous ses boutons font 40 px de haut : `.bannerButton.primary/.outline` pour les boutons texte + icône, `.bannerIconButton` pour les boutons icône seule. Le bouton Profil affiche l'avatar du joueur. **Ne pas remettre `<Banner />` dans une page.** Le sticky tient parce que `html, body` sont en `overflow-x: clip` (`CommonCss.css`) : un `overflow-x: hidden` sur les deux fait de body un conteneur de défilement qui ne défile jamais, et le header partait avec la page. Dans les salons, où il est masqué, `RoomLogo` (logo en haut à gauche) ramène à l'accueil, avec confirmation une fois le salon rejoint.
- **Avatars** : `shared-types/avatar.ts` définit `AvatarConfig` (des index de traits), avec `sanitizeAvatar`, `defaultAvatar(nom)` (stable pour un même pseudo) et `randomAvatar`. Le rendu est dans `component/Avatar/Avatar.tsx` (créature originale : 10 couleurs, 4 formes, 6 yeux, 6 bouches, 8 accessoires), qui superpose les fichiers `.svg` de `component/Avatar/svg/`, et l'éditeur dans `AvatarEditor.tsx` (onglets, aperçus, bouton aléatoire, ← →). `avatarStore.ts` mémorise l'avatar du joueur dans localStorage (`quizzy:avatar`). **Pour un compte connecté, l'avatar est enregistré sur le serveur** (`users.avatar`, `GET`/`PUT /user/avatar`, validé par `sanitizeAvatar`) : il se règle dans **Paramètres du compte** (`/modify-account`, `pages/Profil/AccountUpdate.tsx` : éditeur, Enregistrer/Annuler, `Ctrl+S`). `avatarAccount.ts` (`AvatarAccountSync`, monté une fois dans `main.tsx`) recharge l'avatar du compte à chaque connexion : celui du serveur l'emporte, et un compte sans avatar reprend celui du navigateur. Il enregistre aussi, après 800 ms de pause, les changements faits dans l'éditeur du salon. Les invités gardent seulement le localStorage. Côté serveur, l'avatar est envoyé avec `tryConnect`, modifiable via `player:setAvatar` (limité à un envoi toutes les 250 ms par socket), validé par `sanitizeAvatar`, puis diffusé dans `infoRoom.player[nom].avatar`. **Ajouter une variante = déposer `N-nom.svg` dans le dossier du trait, augmenter `AVATAR_OPTION_COUNTS` et ajouter son libellé** (cf. `svg/LISEZMOI.md`).
- **Création de salon** (`component/CreateRoom`, route `/play/test`) :
  - 3 étapes : choix du jeu parmi 7 cartes illustrées (`ModeArt.tsx`, touches 1-7), réglages du mode (`Stepper` −/+ et `Segmented`), options du salon.
  - Récap collant à droite, avec le nom du salon pré-rempli (dé pour en tirer un autre) et `Ctrl+Entrée` pour créer.
  - **Plus de champ « votre nom dans la partie »** : l'hôte invité choisit son pseudo et son avatar à l'entrée du salon, comme tout le monde.
  - Changer de mode présélectionne un quizz du bon type.
- **Salon** :
  - `RoomHub` (entrée) : éditeur d'avatar et pseudo. Sur téléphone, le formulaire passe en premier.
  - `Room` (lobby) : titre centré avec des pastilles d'info, scène de cartes joueurs avec avatar animé, badge de rôle et places libres en pointillés, bouton crayon sur sa propre carte pour modifier son avatar, « En attente que X lance la partie », carte « Invite tes amis » (`tools/RoomLink.tsx` : code copiable, lien, QR, partage natif, mot de passe).

### Dessins SVG : des fichiers, pas du JSX

Les avatars (`component/Avatar/svg/`), les animateurs (`component/Host/hosts/<id>/`) et les illustrations des modes (`component/GameUI/modes/<clé>.svg`) sont des **fichiers `.svg` autonomes**, modifiables dans un éditeur. Ils sont importés en `?raw` (ou par `import.meta.glob` en `?raw`), puis injectés par `dangerouslySetInnerHTML` (helpers dans `component/svgAsset.ts`). Ce sont des fichiers du dépôt inclus au build, jamais du SVG venant d'un utilisateur. Le composant ne garde que l'assemblage : ordre des calques, classes animées par le CSS (qui sont sur le `<g>` englobant, pas dans les fichiers), couleur du joueur via `var(--av-body)`/`var(--av-dark)`. Pas d'`id` dans ces fichiers (un même avatar est affiché plusieurs fois par page). Le podium du classement final, le chrono et l'horloge restent en JSX, car leur géométrie est calculée.

### Plateaux de jeu : kit `component/GameUI`

Les 9 plateaux (List, Points, BR, Grid, Pick & Ban, Timer, Duel, Face à face, 9 points, Joker) partagent le même habillage. **Un nouveau plateau doit l'utiliser** :
- `gamePlayers.tsx` : `GamePlayersProvider` est fourni par `Room` (avatars des joueurs et `displayName` pour les ids d'équipe). `useGamePlayers()` et `<PlayerTag name you ring size />` affichent avatar + nom + « Toi ». **Toujours passer par `<PlayerAvatar name />`** (utilisé par `PlayerTag`, `GameWaiting` et `FinalRanking`), jamais `avatars[name]` à la main : un nom venu du serveur peut être un id d'équipe (avatars des deux membres empilés). `Room` garde aussi un cache des avatars déjà vus, pour qu'un joueur parti garde le sien dans les classements.
- `GameHud` : bandeau collant avec l'illustration du mode (`ModeArt.tsx`, partagé avec la création de salon), la phase, la barre de progression (segmentée jusqu'à 20 questions) et le `CountdownBadge`. Le slot `right` sert aux pastilles propres au mode (thème, valeur, survivants…).
- `GameWaiting` : attente animée avec avatar (avant le lancement, réponse verrouillée, un autre joueur répond…).
- `ResultReveal` : un seul bloc après chaque question. Il contient l'intitulé, **la bonne réponse en grand** (`correctAnswerText`), le verdict du joueur courant (sa réponse s'il s'est trompé, ses points), puis les autres joueurs triés (justes, faux, absents) avec badge et action (bouton d'arbitre). Le prop `next` intègre l'attente de la suite en pied de carte. List, Points et BR ne superposent plus de second bloc « Question suivante » : leur `gStage` est masqué pendant la révélation.
- `LiveScoreboard` : classement animé (`layout`), avatars avec la couleur du joueur, `highlight` pour qui a la main, `dim` pour les éliminés.
- `HostBar` : barre sombre du présentateur (action principale + vues du grand écran).
- Classes de mise en page : `.gBoard` (conteneur), `.gLayout.withSide` (scène + classement à droite), `.gMainColumn`, `.gStage` (carte de question), `.gTurn` (bandeau « à qui le tour »), `.gError`, `.gChip`.
- Les plateaux à buzzer (9 points, Face à face, Joker) se buzzent au clavier avec `Espace` ou `B`.
- List et Timer n'ont volontairement **pas** de classement en direct (suspense jusqu'au récap d'étape) : ne pas en ajouter.

### Les animateurs : explication des règles (`component/Host/`)

**Décision (2026-12-02)** : l'animateur ne commente plus la partie (le patron trouvait ça nul) et ne se promène plus. Il apparaît **uniquement avant une partie, pour en expliquer les règles**, puis s'en va. **Il y a plusieurs animateurs (2026-12-03)**, tous loufoques, dessinés dans le style des avatars (trait `#1f2937`, reflet, proportions absurdes) :
- **Hank, le Texan** : un dur (sourcils froncés, jamais de sourire), minuscule tête, bouc géant jusqu'aux genoux, et un **chapeau de 10 gallons démesuré**, cinq fois plus haut que lui, avec un oiseau qui niche dessus ;
- **Sir Reginald, le Lord** : moustache en guidon trois fois plus large que sa tête, monocle géant, minuscule haut-de-forme ;
- **Nonna Pina, la Mamma** : chignon-tour trois fois plus haut qu'elle (aiguilles à tricoter, pelote), énormes lunettes ;
- **Blorp, l'Extraterrestre** : cyclope vert à trois pattes, un seul sourcil, antennes qui oscillent.

- **Registre** : `hosts.ts` (`HOSTS`) déclare, pour chacun, nom, sous-titre, couleur de bulle, `viewBox`, calques (fichiers `hosts/<id>/*.svg`, animation et centre de rotation de chaque partie) et voix. `HostCharacter` (props `host`, `height`, `talking`, `mood` : `neutral`, `happy`, `shocked`) assemble les calques. Les animations sont génériques dans `Host.css` (`host-sway`, `host-wobble`, `host-stretch`, `host-lift`, `host-brows`, `host-mouthOpen/Closed`). Les ids autorisés sont dans `HOST_IDS` (`shared-types/rules.ts`). **Nouvel animateur : voir `hosts/LISEZMOI.md`.**
- **Déroulé** : le chef du salon clique « Commencer » (ou Entrée). `Room.requestStart` tire un animateur (`pickHostId`, jamais deux fois de suite le même) et émet `rules:start { host }`. Le serveur (`room.showRules`) n'accepte que le créateur du salon, avant le démarrage, au plus une fois par seconde. Il valide l'id avec `sanitizeHost` (un id inconnu donne Hank) et relaie `rules:show { host }` à tout le salon, qui voit donc le même animateur. `HostRules`, monté dans `fxLayer`, affiche un écran plein (fond vert pâle) : l'animateur en grand (hauteur proportionnelle à l'écran) et une bulle à sa couleur, avec la progression. Il dit une réplique de son intro au hasard, **toutes** les lignes de la section du mode dans l'ordre, puis une réplique de son outro. À la fin, le client du chef appelle `startGame`. Le chef peut passer à tout moment (bouton « Passer et lancer », Espace, Entrée ou nouveau clic sur Commencer). Les autres joueurs voient « Le chef du salon peut passer les règles ». L'écran se ferme sur « Starting game » ou `emission:error`. Un mode sans section de règles (ou avec une section vide) démarre directement.
- **Répliques** : `component/Host/repliques.txt`, **complété à la main**. Il contient une section `[nom]`, puis une réplique par ligne ; `#` sert aux commentaires. Sections : `[intro_<id>]` et `[outro_<id>]` par animateur, et `[regles_<mode>]`, communes à tous (`regles_quizz`, `regles_points`, `regles_battle_royale`, `regles_grid`, `regles_pick_ban`, `regles_timer`, `regles_duel`, `regles_joker`, `regles_equipes`). La correspondance avec le `mode` du salon est dans `hostLines.ts` (`RULES_SECTION`, `MODE_LABEL`). **Un nouveau mode de jeu = ajouter sa section et l'entrée de `RULES_SECTION`.**
- **Voix** (`hostVoice.ts`) : synthèse vocale avec une **voix étrangère** qui lit le français, d'où l'accent : américaine pour Hank, britannique pour Reginald, italienne pour Pina, et n'importe quelle voix anglaise poussée dans les aigus pour Blorp. Hauteur et débit sont propres à chacun. Sans voix disponible, l'animateur marmonne (`mumble`, à sa hauteur). Chaque bulle avance à la fin de la phrase, avec un filet de sécurité si `onend` ne vient jamais. Cliquer sur l'animateur coupe ou rétablit la voix (localStorage `quizzy:hankVoice`, clé historique), et le mute global coupe tout.
- **Vérifier un dessin** : une page temporaire servie par Vite (`client/xxx.html` + un `.tsx` qui monte `HostCharacter` ou `HostRules` avec un faux socket), puis une capture avec Edge en headless (`msedge --headless --screenshot --virtual-time-budget=8000`). En headless, la fenêtre fait au moins ~500 px de large : une capture plus étroite est rognée.
- **`fxLayer` doit rester le 1er enfant du `GamePlayersProvider` dans toutes les branches de `Room`** (lobby, jeu, échec de démarrage). Sinon React démonte GameFx et HostRules à chaque « Starting game » ou fin d'étape.

### Pistes pour la suite de l'upgrade

- Bibliothèque : squelettes de chargement, états vides illustrés, actions optimistes, raccourcis de liste (`J`/`K`, `E` éditer, `N` nouveau).
- Formulaires de création : sauvegarde `Ctrl+S`, progression visible, célébration à la publication.
- Plateaux Grid, Pick & Ban, Duel, Timer : animer les cases et cartes elles-mêmes (retournement, sélection). Le feedback générique passe déjà par `GameFx`.
- Fin d'étape d'émission (`renderStepBanner` dans `Room.tsx`) : en faire un vrai écran de transition.
