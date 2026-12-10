# Frise des étapes d'émission — design

## Intention

Entre deux étapes d'une émission, l'encadré « Étape terminée · En route vers … » (`renderStepBanner`, `Room.tsx`) ne montre ni le chemin parcouru ni ce qui reste. On le remplace par une **frise** de toutes les étapes, animée à chaque fin d'étape, pour que les joueurs voient où ils en sont et sentent la progression (même famille que le podium final : mouvement, son, pas de nouvelle identité visuelle).

Maquette validée : `.superpowers/brainstorm/194176-1796943224/content/frise-v7.html` (v6 affichée).

## Ce qui a été décidé avec l'utilisateur

- **Frise** : une carte carrée par étape (illustration du mode via `MODE_ART`, n° d'étape, nom, libellé du mode), reliées par une route : **verte** sur le chemin parcouru, **pointillés** pour la suite. Étape finie : bord vert + coche, mini-podium (3 premiers) et éliminés de l'étape. Étape suivante : bord indigo + halo, « N joueurs · M qualifiés » si connu.
- **Transition (~8 s), à chaque `emission:stepFinished`** :
  1. la carte de l'étape finie est en grand (×1,55, ombre marquée), puis rétrécit ;
  2. le **pion** avance le long de la route jusqu'à la carte suivante (la frise ne bouge pas) ;
  3. la frise glisse pour recentrer la nouvelle carte ;
  4. **une fois le pion arrivé**, la nouvelle carte grossit et se détache.
  - La frise elle-même ne zoome jamais : c'est la carte qui grossit.
  - Chaque segment en **ease-in-out** (jamais linéaire).
- **Ensuite** : la frise **reste en haut du salon**, figée sur la nouvelle étape (carte agrandie), à la place de l'encadré ; le classement de l'étape juste en dessous (repris de l'encadré actuel).
- **Approche retenue (1)** : le serveur envoie les éliminés de l'étape dans `emission:stepFinished` (`eliminated: string[]`), plutôt que de les déduire côté client (un départ d'onglet serait passé pour une élimination).

## Propositions acceptées (« ok »)

- Le pion est le **vrai avatar** du joueur (`PlayerAvatar`, id d'équipe compris). Un joueur éliminé à cette étape voit son pion **rester grisé** sur l'étape finie.
- Sons existants : `whoosh` au glissement, `pop` quand la carte grossit.
- La transition ne bloque pas le chef : s'il lance l'étape suivante avant la fin, l'écran de jeu prend la place comme aujourd'hui.
- `prefers-reduced-motion` (`reducedMotion()`) : frise affichée directement dans l'état final.

## Approches considérées

1. **Serveur envoie `eliminated` + composant `StepTimeline` (framer-motion)** — retenue : fiable, une ligne serveur.
2. Tout côté client (diff de la liste des joueurs) — écartée : départs et reconnexions faussent l'élimination.
3. Écran plein (comme `HostRules`) puis frise dans le salon — écartée : deux rendus pour la même chose.

## Contraintes

- `StepTimeline` dans `component/GameUI/` (chunk `/jouer`, framer-motion autorisé). N'animer que `transform`/`opacity` (leçon du podium : ombres et filtres animés saccadent ; l'ombre de la carte agrandie peut être une couche dont on anime l'opacité).
- Étapes : `room.emission.steps` (nom, mode), étape courante : `stepProgress.currentStep`. Les modes serveur (`LIST`, `PICKANDBAN`…) doivent être traduits en clés `MODE_ART` (`List`, `PickBan`…) : réutiliser une table existante s'il y en a une, sinon en ajouter une à côté de `MODE_ART`. Libellés : `MODE_LABEL` (`hostLines.ts`).
- Thème clair, jetons de `CommonCss.css`. Téléphone : cartes plus petites, la frise défile horizontalement sans casser la page.
- Serveur : `EmissionStepRunner.completeStep` connaît `eliminated` ; l'ajouter au payload, + un test.

## Non-objectifs

- Pas de frise avant la 1ʳᵉ étape ni à la fin de l'émission (le podium final s'en charge).
- Pas d'historique persistant des podiums d'étapes : après un rechargement de page, les étapes finies montrent leur coche sans mini-podium (seule l'étape qui vient de finir a ses données).
- Pas de changement du flux serveur (bonus/malus, départage, lancement par le chef).

## Laissé au builder

- Nombre de qualifiés de la prochaine étape : l'afficher seulement si le pas de l'émission le porte déjà (sinon juste le nombre de joueurs).
- Durées exactes de chaque segment (partir de la maquette : 0–18 % carte en grand, 18–32 % rétrécit, 34–58 % pion, 60–76 % glissement, 78–94 % grossit).
- Émissions à une seule étape : pas de frise (l'encadré n'apparaît déjà jamais).
