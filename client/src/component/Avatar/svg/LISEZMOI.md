# Dessins des avatars

Chaque fichier est un SVG autonome (`viewBox="0 0 100 100"`). On peut l'ouvrir dans un navigateur ou l'éditer dans Inkscape, Figma, etc. `Avatar.tsx` les superpose dans cet ordre :

1. `corps/` : la forme du corps ;
2. `visage.svg` : le reflet et les joues, communs à tous les avatars ;
3. `yeux/` ;
4. `bouche/` ;
5. `accessoire/` : dessiné devant tout le reste.

## Règles

- **Le numéro en tête du nom est l'index stocké** dans l'avatar du joueur (`0-rond.svg`, `1-carre.svg`…). Ne pas renuméroter un fichier existant, sinon les joueurs changent d'apparence.
- **Couleur du joueur** : `fill="var(--av-body, #22c55e)"` pour la couleur principale, `var(--av-dark, #15803d)` pour sa version foncée. La valeur après la virgule sert seulement à l'aperçu hors du jeu.
- Trait des yeux et des bouches : `#1f2937`.
- Pas d'`id` (dégradés, masques) : l'avatar est affiché plusieurs fois par page, et les `id` entreraient en conflit.
- Exporter en SVG simple : les métadonnées d'éditeur (`sodipodi`, `inkscape:`…) sont inutiles.

## Ajouter une variante

1. Déposer `N-nom.svg` dans le dossier du trait, à la suite des numéros existants.
2. Augmenter le compteur du trait dans `AVATAR_OPTION_COUNTS` (`shared-types/avatar.ts`). Le serveur s'en sert aussi pour valider les avatars.
3. Ajouter son libellé dans `AVATAR_LABELS` (`Avatar.tsx`).

En dev, la console signale un écart entre le nombre de fichiers, de libellés et le compteur.
