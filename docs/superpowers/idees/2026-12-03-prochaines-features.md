# Prochaines features — idées du 2026-12-03

Liste de travail, pas encore une spec : chaque chantier passera par sa propre
conception (`docs/superpowers/specs/`) avant d'être codé. Les chantiers sont
indépendants ; ordre proposé en bas de page.

**Répartition (2026-12-04)** : chantiers 1 (animateurs) et 2 (avatars) pour
Lucas (pogamos) ; chantiers 3, 4, 5 et 6 pour Arthur (avec Claude). Le
chantier 3 est fait (`Thread.aloneError`).

## 1. Deux nouveaux animateurs

- **L'homme-poire.**
- **Le point d'interrogation vert** (logo de Quizzy) : devient l'animateur
  **par défaut**.
- Même style que les autres (fichiers `.svg` dans `component/Host/hosts/<id>/`,
  cf. `hosts/LISEZMOI.md`), répliques `[intro_<id>]`, `[outro_<id>]`,
  `[surnoms_<id>]` dans `repliques.txt`, voix française.

À préciser : « par défaut » veut-il dire qu'il est toujours choisi, ou qu'il
est le plus fréquent du tirage (aujourd'hui `pickHostId` tire au hasard, jamais
deux fois de suite le même) ? Le chef du salon peut-il choisir son animateur ?

## 2. Avatars : motifs, nouvelle forme, pièces à débloquer

- Nouvelle catégorie **motif**, en plus de couleur, forme, yeux, bouche et
  accessoire.
- Une **nouvelle forme**.
- La plupart des **accessoires et motifs se débloquent par des succès**, par
  exemple :
  - gagner 10 parties ;
  - créer son premier quizz ;
  - un an d'ancienneté du compte ;
  - (liste à compléter).
- Certaines pièces ne sont **données que par un admin** :
  - **couronne** : gagnants des événements officiels Quizzy ;
  - **badge ou casquette fondateur** ;
  - **pinceau** : artistes et web-designers qui ont participé au projet.
  Ces pièces sont **cachées aux autres joueurs** (à préciser : absentes de
  l'éditeur de ceux qui ne les ont pas, mais visibles sur l'avatar de qui la
  porte ?).

Constats dans le code :
- Aucun résultat de partie n'est enregistré aujourd'hui (ni victoire, ni
  partie jouée) : les succès de type « gagner N parties » demandent d'abord
  d'enregistrer les fins de partie, et ne concernent que les comptes (pas les
  invités). `users.createdAt` existe : l'ancienneté est faisable tout de suite.
- Le serveur accepte aujourd'hui tout avatar valide (`sanitizeAvatar`) : les
  pièces bloquées devront être vérifiées **côté serveur** selon ce que le compte
  a débloqué, sinon elles se trafiquent depuis la console. Un invité n'a accès
  qu'aux pièces libres.
- Ajout d'une variante : `component/Avatar/svg/LISEZMOI.md`,
  `AVATAR_OPTION_COUNTS` dans `shared-types/avatar.ts`.

## 3. Interdire de jouer seul dans un salon (en prod)

- En production, une partie multijoueur ne démarre pas avec un seul joueur.
- En local (dev), on garde la possibilité de tester seul.
- Le jeu en solo passe par l'entrée **Solo** (chantier 4).

## 4. Page Jouer : Solo, Duo, Multi

- **Multi** : mène aux salons actuels (créer un salon, rejoindre un salon).
- **Duo** : le mode « In a Nutshell » (chantier 5) et des duels.
  Note : un mode « Duel » existe déjà, mais seulement comme étape d'émission.
- **Solo** : entraînement et défis (chantier 6).

**Fait (branche `feat/duels`, 2026-12-05)** : page Jouer à trois cartes, page
Duo, duels Points/BR/Chrono contre un ami ou au hasard (files classée et
libre), lobby « Prêt », forfait, Elo par mode et page Classements. Voir
`docs/superpowers/specs/2026-12-05-page-jouer-et-duels-design.md`. Solo et
Masque-mot restent « Bientôt ».

## 5. Mode duo façon « In a Nutshell » (nom à trouver)

- Questions **courtes : 10 mots au plus**.
- Un joueur voit la question et **choisit les mots qu'il envoie** à son
  partenaire ; le partenaire doit trouver la réponse avec ces seuls mots.
- **Moins il y a de mots envoyés, plus le duo gagne de points.**
  Exemple : « Combien y a-t-il de tortues ninja ? »
  - « combien tortues ninja » : 7 points ;
  - « combien tortues » : 8 points.
  Barème à définir.

**Fait (branche `feat/masque-mot`, 2026-12-05)** : « Masque-mot », entre amis,
réponse toujours tapée, 100 − 10 × mots affichés. Voir
`docs/superpowers/specs/2026-12-05-masque-mot-design.md`.

À préciser : comment le partenaire répond (texte libre, QCM ?), les rôles
alternent-ils, combien de manches, d'où viennent les questions (champ « court »
sur les questions existantes ou questions dédiées).

## 6. Solo : entraînement et défis

- **Mode entraînement.**
- **Défis (challenges)** : des **quizz « Liste » proposés par la communauté**.
  - Même circuit que les questions : le créateur propose, un admin valide
    (modération), puis le défi devient public.
  - Dans la création d'un quizz Liste : un bouton **« Créer et proposer en
    défi »** (comme « Enregistrer et publier » pour une question).
  - Les défis **rapportent des points**.
  - **Classement** des joueurs selon ces points.

**Fait (branche `feat/solo`, 2026-12-05)** : entraînement sans chrono et défis
(proposés, modérés, 1000 points max, 1ʳᵉ tentative seulement, onglet Défis du
classement). Voir `docs/superpowers/specs/2026-12-05-solo-entrainement-et-defis-design.md`.

À préciser : un défi rejouable rapporte-t-il des points à chaque fois (ou
seulement le meilleur score), classement global ou par défi, saisonnier ou
permanent, invités inclus ou comptes seulement.

## Ordre proposé

1. Chantier 3 (jouer seul interdit en prod) : petit, indépendant.
2. Chantier 1 (animateurs) : petit, surtout du dessin et des répliques.
3. Chantier 2 (avatars et succès) : demande d'enregistrer les fins de partie,
   base réutilisée par les points des défis.
4. Chantiers 4, 6 puis 5 : nouvelle page Jouer, solo et défis (réutilisent
   les quizz Liste et la modération), puis le mode duo, le plus neuf.
