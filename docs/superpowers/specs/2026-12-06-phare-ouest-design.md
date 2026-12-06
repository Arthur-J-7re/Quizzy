# Phare Ouest : conception

## Intention

Phare Ouest est un nouveau mode de salon multi. Il mélange 9 points gagnants (on accumule des points) et Battle Royale (on a des vies). Chaque bonne réponse donne le droit d'agir : prendre le point, tirer sur un adversaire, ou se protéger. Le mode a un ton western (duel de saloon, « Dégainez ! »). Tout le sel est dans la lecture des autres : qui va me viser, qui est près des 10 points, qui est à une vie.

## Règles (décidées par Arthur)

- Questions en **QCM ou réponse libre**. Tout le monde commence avec **3 vies et 0 point**.
- À chaque question, chacun envoie **sa réponse et son action en même temps** :
  - **prendre le point** (par défaut) ;
  - **tirer** sur un joueur en vie, autre que soi ;
  - **se protéger**.
- L'action ne compte que si la réponse est bonne. Une mauvaise réponse ou une absence de réponse ne déclenche **aucune action**, mais le joueur **reste une cible**.
- Les actions sont résolues **simultanément**. Un tireur touché à la même question tire quand même.
- Un joueur **touché sans s'être protégé** perd une vie et ne gagne pas son point.
  - Touché plusieurs fois à la même question, il ne perd **qu'une vie**.
  - Un joueur protégé ne perd rien, mais ne gagne pas de point non plus.
  - Un tireur ne gagne pas de point.
- À 0 vie, le joueur est éliminé : il ne répond plus et ne peut plus être visé.
- **Fin de partie**, vérifiée après chaque résolution et dans cet ordre :
  1. Un ou plusieurs joueurs atteignent **10 points** sur la même question : ils **gagnent ensemble**.
  2. Il ne reste **plus aucun joueur** en vie : **tout le monde perd**.
  3. Il ne reste **qu'un survivant** : il gagne seul s'il a **5 points ou plus**, sinon **tout le monde perd**.
- **Mode de salon seulement** : il n'est ni une étape de l'éditeur d'émission, ni dans les émissions automatiques.

## Écrans (décidés avec Arthur sur maquettes)

**Pendant la question** (option B) :
- à gauche, la question et ses réponses, ou le champ libre ;
- à droite, un **petit cercle des joueurs** en vie, avec avatar, vies et points :
  - cliquer un adversaire = le viser (trait pointillé rouge de soi vers lui) ;
  - cliquer sur soi = se protéger (anneau bleu) ;
  - un bouton **« Prendre le point »** annule un clic malheureux et revient à l'action par défaut ;
  - ne rien cliquer = prendre le point.
- « Valider » envoie la réponse et l'action ensemble.
- **À la fin du chrono, une réponse sélectionnée mais pas envoyée part automatiquement avec l'action choisie.** Aujourd'hui, seul le Masque-mot le fait. Le serveur accepte déjà cet envoi tardif grâce à la marge `ANSWER_GRACE_MS`.

**Résolution** (option B, mise en scène d'environ 3 s) :
- les avatars en **cercle**, la bonne réponse au centre ;
- d'abord, les anneaux **verts** (point pris) et **bleus** (protégé) ;
- puis **chaque tir l'un après l'autre**, avec un trait du tireur vers sa cible et un bruitage :
  - tir réussi : trait rouge fléché, la cible passe au **rouge** ;
  - tir sur un joueur protégé : trait bleu en pointillés, ricochet ;
- enfin, les cœurs perdus tombent et les points s'ajoutent.

Propositions de Claude, montrées sur la maquette, sans objection d'Arthur :
- un tireur non touché a un anneau gris avec 🎯 ;
- un joueur qui s'est trompé ou n'a pas répondu est grisé avec ✗, et passe au rouge s'il est touché ;
- un éliminé reste dans le cercle, en transparence.

## Non-objectifs

- Pas de présentateur ni d'arbitre : les réponses libres sont corrigées automatiquement (`verify`). Les cases Présentateur et Arbitre sont masquées pour ce mode dans la création de salon.
- Pas d'Elo, pas de duel classé, pas de statistiques en base.

## Anti-objectifs

- Ne pas toucher au comportement de Battle Royale (approche B écartée pour ça).
- Ne pas révéler pendant la question l'action ni la réponse des autres : tout se découvre à la résolution.

## Approches envisagées

- **A. Moteur à part `PhareOuestGame` (retenue)** : étape `PHAREOUEST` réservée au salon, moteur sur `PhaseTimerEngine` comme `BrGame`, règles dans une fonction de résolution pure, testée cas par cas.
- B. Options ajoutées à `BrGame` : réutilise plus, mais les règles s'opposent (en BR, une erreur coûte une vie), et elle risque de casser BR.
- Écartée : partir du moteur 9 points (buzzer, un joueur à la fois).

## Ce qui est décidé pour la construction

**Contrat** `shared-types/phareOuest.ts` :
- les actions `point`, `shoot` (avec `target`) et `protect` ;
- les événements `phareouest:state|question|result|finished|error`, et l'action client `phareouest:answer { answer, action }` ;
- les réglages et leurs bornes ;
- `phareOuestRoomError` (refus hors salon à étape unique), sur le modèle de `masqueMotRoomError`.

**Règles** : une fonction pure (par exemple `resolvePhareOuestRound(players, submissions, settings)`) qui renvoie :
- le nouvel état des joueurs ;
- la liste ordonnée des événements à rejouer (points pris, protections, tirs réussis ou bloqués, vies perdues) ;
- l'éventuelle fin : gagnants, ou « tout le monde perd » avec sa raison.

C'est elle qui porte les tests :
- tirs croisés ;
- tir sur un protégé ;
- double tir sur la même cible ;
- tir sur un joueur qui s'est trompé ;
- tireur touché ;
- les 3 fins et leur ordre ;
- un survivant à 4 points contre un à 5 ;
- une action envoyée avec une mauvaise réponse (ignorée) ;
- une cible invalide (soi, un éliminé, un inconnu : l'action devient « prendre le point »).

**Moteur** `server/Class/PhareOuest/PhareOuestGame.ts` :
- il hérite de `PhaseTimerEngine` et suit le déroulé de `BrGame` (question, chrono avec `ANSWER_GRACE_MS`, résolution, question suivante) ;
- une seule soumission par joueur et par question ; une action est validée côté serveur, jamais crue du client ;
- la pause de résolution dure assez longtemps pour la mise en scène (environ 3 s) plus la lecture : **8 s** ;
- **à court de questions**, la partie s'arrête sans vainqueur.

**Tirage** : celui de Battle Royale (`buildQuestionDrawer`, tags choisis ou bloqués). Seuls les QCM, les réponses libres et l'Intrus servi en QCM sont retenus.

**Branchement** :
- `_Thread` ajoute `startPhareOuest` ;
- `Thread.preflightError` exige au moins 2 joueurs ;
- `room.create` et les routes `/emission/create|update` refusent l'étape hors d'un salon à étape unique, comme pour le Masque-mot.

**Création de salon** : une 8ᵉ carte « Phare Ouest » (`MODES` de `CreateRoom.tsx`, touche 8) avec l'accroche « Prends le point, tire ou protège-toi. Dernier debout… s'il a 5 points. », et une illustration `component/GameUI/modes/PhareOuest.svg`. Réglages :

| Réglage | Défaut | Bornes |
|---|---|---|
| Vies | 3 | 1–5 |
| Points pour gagner | 10 | 5–20 |
| Seuil du dernier survivant | 5 | 1 à « points pour gagner » |
| Temps par question | 20 s | 10–60 s |
| Tags | choisir ou bloquer, comme BR | |

**Plateau** `client/src/component/PhareOuest/` : il utilise le kit `GameUI` (`GameHud`, `CountdownBadge`, `PlayerAvatar`) et le socle des réponses (`AnswerCard`, réponse libre). Le cercle, en SVG calculé en JSX comme le podium, sert aux deux écrans : petit pendant la question, grand à la résolution.

**Le reste du site** :
- `fx/outcomes.ts` traduit `phareouest:result`, pour les toasts et pour l'arène ;
- deux sons synthétisés dans `fx/sound.ts` : un coup de revolver et un ricochet ;
- une section `[regles_phare_ouest]` dans `repliques.txt` et son entrée dans `RULES_SECTION` et `MODE_LABEL` (`hostLines.ts`) ;
- **Animateur imposé (demande d'Arthur)** : tant que Hank, le Texan, fait partie des animateurs (`"hank"` dans `HOST_IDS`), c'est **toujours lui** qui explique les règles de Phare Ouest, quel que soit l'animateur choisi par le chef du salon. Le choix se fait dans `Room.requestStart`, là où `pickHostId()` est appelé aujourd'hui. Si Hank est un jour retiré, on revient au choix habituel ;
- les raccourcis dans l'aide `?` : 1-4 et Entrée comme ailleurs, `P` pour « Prendre le point ».

**Fin** : un écran `PhareOuestEnd` (sur le modèle de `MasqueMotEnd`) qui remplace le podium dans `Room`. Il affiche les gagnants ensemble, ou « Tout le monde a perdu », avec la raison (« Plus personne debout », ou « Le dernier survivant n'avait que 4 points »), le cercle final, puis « Revenir au salon ».

## Choix de Claude à vérifier

- Une cible invalide (soi, un éliminé, un nom inconnu) est traitée comme « prendre le point ». Ce n'est pas une erreur.
- La fin à 10 points est vérifiée avant « plus personne » et « dernier survivant ». Quelqu'un qui atteint 10 points a forcément pris son point sans être touché, il est donc en vie.
- Pas de présentateur ni d'arbitre, et au moins 2 joueurs.
- Un écran de fin dédié plutôt que le podium. Le podium couronnerait quelqu'un même quand tout le monde a perdu.
- Un joueur déconnecté compte comme n'ayant pas répondu : il reste une cible.

## Laissé au constructeur

- Les noms exacts des fonctions et la forme de l'état diffusé.
- Le détail de l'animation (durées, easing), dans la limite des 3 s et de la règle « animer seulement `transform`/`opacity` ».
- Le dessin de l'illustration du mode et le texte des répliques de règles. Arthur complète les répliques à la main.
