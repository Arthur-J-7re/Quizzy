# Dessins des avatars

Chaque fichier est un SVG autonome (`viewBox="0 0 100 100"`). On peut l'ouvrir dans un navigateur ou l'éditer dans Inkscape, Figma, etc. `Avatar.tsx` les superpose dans cet ordre :

1. `corps/` : la forme du corps ;
2. `motif/` : taches, rayures… (`0-aucun.svg` est vide) ;
3. `visage.svg` : le reflet et les joues, communs à tous les avatars ;
4. `yeux/` ;
5. `bouche/` ;
6. `accessoire/` : dessiné devant tout le reste.

## Motifs

Un motif peut déborder de la silhouette : `Avatar.tsx` le découpe par la forme du corps choisie (un `<mask>` qui reprend le fichier de `corps/`). On le dessine donc sur tout le carré 100×100, sans se soucier de la forme. Garder le centre du visage (x 30 à 70, y 42 à 72) dégagé, ou en faible opacité : les yeux et la bouche passent par-dessus. Couleurs conseillées : `var(--av-dark)` ou `#fff`, en opacité réduite.

Un fichier de `corps/` doit donc rester **un dessin de silhouette pleine** : tout ce qu'il contient sert aussi de masque.

## Règles

- **Le numéro en tête du nom est l'index stocké** dans l'avatar du joueur (`0-rond.svg`, `1-carre.svg`…). Ne pas renuméroter un fichier existant, sinon les joueurs changent d'apparence.
- **Couleur du joueur** : `fill="var(--av-body, #22c55e)"` pour la couleur principale, `var(--av-dark, #15803d)` pour sa version foncée. La valeur après la virgule sert seulement à l'aperçu hors du jeu.
- Trait des yeux et des bouches : `#1f2937`.
- Pas d'`id` (dégradés, masques) : l'avatar est affiché plusieurs fois par page, et les `id` entreraient en conflit.
- Exporter en SVG simple : les métadonnées d'éditeur (`sodipodi`, `inkscape:`…) sont inutiles.

## Ajouter une variante

1. Déposer `N-nom.svg` dans le dossier du trait, à la suite des numéros existants.
2. Augmenter le compteur du trait dans `AVATAR_OPTION_COUNTS` (`shared-types/avatar.ts`). Le serveur s'en sert aussi pour valider les avatars. Ne pas toucher à `DEFAULT_AVATAR_COUNTS` : les avatars par défaut des joueurs changeraient.
3. Ajouter son libellé dans `AVATAR_LABELS` (`Avatar.tsx`).
4. Sauf pour une couleur : lui donner un statut dans `shared-types/achievements.ts` (libre, succès ou réservée), sinon la pièce reste fermée à tous sauf au super admin.
5. Pour une forme : la placer dans `DISPLAY_ORDER` (`AvatarEditor.tsx`), qui fixe l'ordre d'affichage.

En dev, la console signale un écart entre le nombre de fichiers, de libellés et le compteur.

## Ajouter un trait

Un trait entier (comme `pattern`, le motif) s'ajoute **à la fin** d'`AvatarConfig` et d'`AVATAR_OPTION_COUNTS`, et dans `LATER_KEYS` : les avatars déjà enregistrés n'ont pas la clé, qui vaut alors 0. Il faut aussi l'ajouter à `AvatarSchema` (`server/Collection/user.ts`, schéma strict qui jetterait la clé), à `AVATAR_LABELS` et au `glob` d'`Avatar.tsx`, et à `TABS` dans `AvatarEditor.tsx`.
