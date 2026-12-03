# Dessin de Hank

Chaque partie est un SVG autonome dans le même repère (`viewBox="0 0 320 400"`). Elles se superposent donc sans décalage. `HankCharacter.tsx` les empile dans cet ordre :

| Fichier | Contenu | Animation (`Hank.css`) |
|---|---|---|
| `corps.svg` | ombre au sol, jambes, bottes, tête | — |
| `barbe.svg` | le bouc géant | se balance autour de (160, 240) |
| `sourcils.svg` | | montent quand il est choqué |
| `yeux-neutre.svg` / `yeux-content.svg` / `yeux-choque.svg` | un seul affiché, selon l'humeur | — |
| `nez.svg` | | — |
| `bouche-fermee.svg` / `bouche-ouverte.svg` | alternent quand il parle | — |
| `paille.svg` | brin de paille | — |
| `chapeau.svg` | | se soulève (content) ou saute (choqué) autour de (160, 194) |

Les centres de rotation sont exprimés dans le repère 320 × 400. Pour agrandir le chapeau ou la barbe, garder leur base au même endroit, ou ajuster `transform-origin` dans `Hank.css`.

Pour voir Hank en entier pendant l'édition, ouvrir l'écran des règles en jeu, ou superposer les fichiers comme calques dans l'éditeur. Exporter en SVG simple, sans `id`.
