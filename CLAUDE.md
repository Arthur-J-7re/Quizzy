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
| `sound.ts` | `play(name, { pitch })` : sons synthétisés (`tap`, `select`, `submit`, `correct`, `wrong`, `tick`, `tickUrgent`, `timeUp`, `whoosh`, `join`, `go`, `streak`, `eliminated`, `fanfare`, `victory`, `pop`). Mute : `toggleMuted`/`isMuted`, stocké dans localStorage `quizzy:muted`. `installAudioUnlock()` (appelé dans `main.tsx`) réveille l'AudioContext au premier geste. Anti-rafale : 40 ms par son. |
| `celebrate.ts` | `burst`, `burstFrom(el)`, `cannons`, `fireworks`, `vibrate`, `shake` (secoue `#root`), `reducedMotion()`. Les confettis respectent `prefers-reduced-motion`. |
| `hooks.ts` | `useHotkey(keys, handler, { enabled, allowInInputs, allowInModal })`, `useMuted()`, `isTypingTarget`, `modalOpen`. Par défaut, un raccourci est ignoré quand le focus est dans un champ ou qu'un Modal/Menu MUI est ouvert. |
| `GameFx.tsx` | Couche d'effets montée **une seule fois** dans `Room.tsx` (lobby + jeu). Écoute les `*:result`/`reveal` de **tous** les modes et transforme ceux du joueur (alias pseudo + id d'équipe) en toast « Bonne réponse ! +N », flash de bord d'écran, son, vibration, confettis, compteur de série (le son monte d'un cran par bonne réponse consécutive). Aussi : `whoosh` à chaque question, splash « C'est parti ! » sur `Starting game`. Purement décoratif. **Nouveau mode de jeu → ajouter ses événements ici.** |
| `CountdownBadge.tsx` | Compte à rebours de tous les plateaux : anneau de progression, chiffre animé, orange à ≤ 2×`urgentAt`, rouge pulsant + tic-tac à ≤ `urgentAt` (5 s), buzzer à 0. Le total est déduit de la plus grande valeur vue. Usage : `<CountdownBadge seconds={countdown} className="xxxCountdown" />`. |
| `AnimatedNumber.tsx` | Nombre qui défile vers sa nouvelle valeur (scores). `from={value}` pour ne pas animer le premier rendu. |
| `SoundToggle.tsx` | Bouton son : dans la `Banner`, et flottant en bas à droite dans un salon (`className="fxFloatingSound"`). |
| `GlobalShortcuts.tsx` | Monté dans le `Router` (`main.tsx`). Gère `?` (aide), `/` (focus sur le premier champ dont le libellé contient « recherch »), `M` (mute), la navigation `G` + lettre façon GitHub (`h` accueil, `p` jouer, `j` rejoindre, `s` créer un salon, `q` questions, `z` quizz, `t` thèmes, `e` émissions, `m` messages, `c` nouvelle question), et un « tap » sonore sur tout bouton (`data-sfx="off"` pour l'exclure). Composant `Kbd` pour afficher une touche. |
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

### Pistes pour la suite de l'upgrade

- Remplacer les `alert`/`window.confirm` (13 occurrences) par des toasts et dialogues animés.
- Bibliothèque : squelettes de chargement, états vides illustrés, actions optimistes, raccourcis de liste (`J`/`K`, `E` éditer, `N` nouveau).
- Formulaires de création : sauvegarde `Ctrl+S`, progression visible, célébration à la publication.
- Plateaux Grid, Pick & Ban, Duel, Timer : animer les cases et cartes elles-mêmes (retournement, sélection). Le feedback générique passe déjà par `GameFx`.
- Fin d'étape d'émission (`renderStepBanner` dans `Room.tsx`) : en faire un vrai écran de transition.
