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

Le `dev` du serveur tourne en `--transpile-only` : il ne signale pas les erreurs de types.

## Front-end : style et « dopamine » (branche `feat/front-dopamine`)

**Décisions produit (2026-12-02)** :
- **On garde le style actuel** : palette shadcn « zinc » + vert logo `#22c55e`, indigo `#5850e0` en couleur d'appoint, fond vert pâle à pois. Les jetons sont dans `client/src/pages/CommonCss.css` et `client/src/theme.ts`, à garder synchronisés. L'upgrade ajoute du mouvement, du son et du feedback, pas une nouvelle identité visuelle.
- **Sons synthétisés** en Web Audio (aucun fichier audio), avec un bouton mute mémorisé par navigateur.
- **Dépendances validées** : `framer-motion` (transitions, listes, compteurs) et `canvas-confetti`.

### Le module `client/src/fx/`

Tout effet passe par ce module, ne pas réimplémenter ailleurs.

| Fichier | Rôle |
|---|---|
| `sound.ts` | `play(name, { pitch })` : sons synthétisés (`tap`, `select`, `submit`, `correct`, `wrong`, `tick`, `tickUrgent`, `timeUp`, `whoosh`, `join`, `go`, `streak`, `eliminated`, `fanfare`, `victory`, `pop`, ainsi que `notify` et `errorSoft` pour les toasts). Mute : `toggleMuted`/`isMuted`, stocké dans localStorage `quizzy:muted`. `installAudioUnlock()` (appelé dans `main.tsx`) réveille l'AudioContext au premier geste. Anti-rafale : 40 ms par son. |
| `celebrate.ts` | `burst`, `burstFrom(el)`, `cannons`, `fireworks`, `vibrate`, `shake` (secoue `#root`), `reducedMotion()`. Les confettis respectent `prefers-reduced-motion`. |
| `hooks.ts` | `useHotkey(keys, handler, { enabled, allowInInputs, allowInModal })`, `useMuted()`, `isTypingTarget`, `modalOpen`. Par défaut, un raccourci est ignoré quand le focus est dans un champ ou qu'un Modal/Menu MUI est ouvert. |
| `GameFx.tsx` | Couche d'effets montée **une seule fois** dans `Room.tsx` (lobby + jeu). Écoute les `*:result`/`reveal` de **tous** les modes et transforme ceux du joueur (alias pseudo + id d'équipe) en toast « Bonne réponse ! +N », flash de bord d'écran, son, vibration, confettis, compteur de série (le son monte d'un cran par bonne réponse consécutive). Aussi : `whoosh` à chaque question, splash « C'est parti ! » sur `Starting game`. Purement décoratif. **Nouveau mode de jeu → ajouter ses événements ici.** |
| `CountdownBadge.tsx` | Compte à rebours de tous les plateaux : anneau de progression, chiffre animé, orange à ≤ 2×`urgentAt`, rouge pulsant + tic-tac à ≤ `urgentAt` (5 s), buzzer à 0. Le total est déduit de la plus grande valeur vue. Usage : `<CountdownBadge seconds={countdown} className="xxxCountdown" />`. |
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

- `FinalRanking` (commun à tous les modes et à la fin d'émission) : podium révélé du 3ᵉ au 1ᵉʳ avec marches qui montent, scores animés, fanfare, canons à confettis si on est sur le podium, feu d'artifice et `victory` si on gagne. `celebrate={false}` pour un affichage secondaire.
- Tableaux de scores en direct (Points, BR) : `motion.li layout` pour que les lignes glissent quand le classement change.
- Lobby : joueurs qui apparaissent en « pop » avec un son `join`, compteur de joueurs, bouton Commencer qui pulse.
- **Code splitting** : `PlayRoutes` et `PickBanInGamePreview` sont en `lazy()`. framer-motion ne doit pas revenir dans le chunk principal : ne pas importer un plateau ou un composant `fx` animé (`GameFx`, `CountdownBadge`, `AnimatedNumber`) depuis une page hors `/play` sans `lazy()`. Les modules `sound`, `hooks` et `celebrate` peuvent être importés partout.
- `KeyedRoutes` (dans `main.tsx`) et `PlayRoutes` enveloppent les routes dans `<div key=… className="fxPage">`. La clé garde le remontage voulu (formulaire neuf à chaque adresse, socket conservé sous `/play`).

### Header, avatars, salon

- **Header unique** : `component/Banner/Banner.tsx` est monté **une seule fois** dans `main.tsx`, et n'est plus inclus page par page. Il est masqué sur `/play/room/*` et `/play/show/*`, qui sont plein écran. Il est sticky avec une ombre qui s'accentue au défilement. Tous ses boutons font 40 px de haut : `.bannerButton.primary/.outline` pour les boutons texte + icône, `.bannerIconButton` pour les boutons icône seule. Le bouton Profil affiche l'avatar du joueur. **Ne pas remettre `<Banner />` dans une page.**
- **Avatars** : `shared-types/avatar.ts` définit `AvatarConfig` (des index de traits), avec `sanitizeAvatar`, `defaultAvatar(nom)` (stable pour un même pseudo) et `randomAvatar`. Le rendu SVG est dans `component/Avatar/Avatar.tsx` (créature originale : 10 couleurs, 4 formes, 6 yeux, 6 bouches, 8 accessoires) et l'éditeur dans `AvatarEditor.tsx` (onglets, aperçus, bouton aléatoire, ← →). `avatarStore.ts` mémorise l'avatar du joueur dans localStorage (`quizzy:avatar`). Côté serveur, l'avatar est envoyé avec `tryConnect`, modifiable via `player:setAvatar` (limité à un envoi toutes les 250 ms par socket), validé par `sanitizeAvatar`, puis diffusé dans `infoRoom.player[nom].avatar`. **Ajouter un trait = augmenter `AVATAR_OPTION_COUNTS` et dessiner la variante.**
- **Création de salon** (`component/CreateRoom`, route `/play/test`) :
  - 3 étapes : choix du jeu parmi 7 cartes illustrées (`ModeArt.tsx`, touches 1-7), réglages du mode (`Stepper` −/+ et `Segmented`), options du salon.
  - Récap collant à droite, avec le nom du salon pré-rempli (dé pour en tirer un autre) et `Ctrl+Entrée` pour créer.
  - **Plus de champ « votre nom dans la partie »** : l'hôte invité choisit son pseudo et son avatar à l'entrée du salon, comme tout le monde.
  - Changer de mode présélectionne un quizz du bon type.
- **Salon** :
  - `RoomHub` (entrée) : éditeur d'avatar et pseudo. Sur téléphone, le formulaire passe en premier.
  - `Room` (lobby) : titre centré avec des pastilles d'info, scène de cartes joueurs avec avatar animé, badge de rôle et places libres en pointillés, bouton crayon sur sa propre carte pour modifier son avatar, « En attente que X lance la partie », carte « Invite tes amis » (`tools/RoomLink.tsx` : code copiable, lien, QR, partage natif, mot de passe).

### Pistes pour la suite de l'upgrade

- Bibliothèque : squelettes de chargement, états vides illustrés, actions optimistes, raccourcis de liste (`J`/`K`, `E` éditer, `N` nouveau).
- Formulaires de création : sauvegarde `Ctrl+S`, progression visible, célébration à la publication.
- Plateaux Grid, Pick & Ban, Duel, Timer : animer les cases et cartes elles-mêmes (retournement, sélection). Le feedback générique passe déjà par `GameFx`.
- Fin d'étape d'émission (`renderStepBanner` dans `Room.tsx`) : en faire un vrai écran de transition.
