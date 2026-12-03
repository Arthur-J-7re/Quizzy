# Dessins des animateurs

Un dossier par animateur (`hank/`, `reginald/`, `pina/`, `blorp/`). Chaque partie est un SVG autonome. Toutes les parties d'un même animateur partagent le même `viewBox`, donc elles se superposent sans décalage. Ce `viewBox` est aussi celui déclaré dans `../hosts.ts`.

| Animateur | `viewBox` | Parties animées |
|---|---|---|
| Hank, le Texan | `-60 -300 440 700` | `barbe` (se balance), `chapeau` (se soulève / saute) |
| Sir Reginald, le Lord | `0 110 360 300` | `moustache` (s'étire), `monocle` (se soulève / saute) |
| Nonna Pina, la Mamma | `0 -250 320 650` | `chignon` (se balance), `lunettes` (se soulèvent / sautent) |
| Blorp, l'Extraterrestre | `0 -130 320 530` | `antenne-gauche`, `antenne-droite` (oscillent) |

Tous les animateurs ont aussi :

- `corps.svg` : tout ce qui ne bouge pas ;
- `sourcils.svg` : ils montent quand l'animateur est choqué ;
- `yeux-neutre.svg`, `yeux-content.svg`, `yeux-choque.svg` : un seul est affiché, selon l'humeur ;
- `bouche-fermee.svg` et `bouche-ouverte.svg` : elles alternent quand il parle.

`nez.svg` est optionnel.

## Règles

- L'ordre des calques, l'animation de chaque partie et son centre de rotation (`origin`, dans le repère du `viewBox`) sont déclarés dans `../hosts.ts`. Si vous déplacez un chapeau ou une barbe, gardez sa base au même endroit, ou ajustez son `origin`.
- Le `viewBox` peut déborder dans les négatifs (le chapeau de Hank monte jusqu'à y = −300) : on agrandit vers le haut sans décaler les autres parties.
- Trait : `#1f2937`. Pas d'`id`. Exporter en SVG simple, sans métadonnées d'éditeur.
- Pour voir l'animateur en entier pendant l'édition, superposer les fichiers comme calques dans l'éditeur.

## Ajouter un animateur

1. Créer `hosts/<id>/` avec ses parties.
2. Ajouter `<id>` à `HOST_IDS` (`shared-types/rules.ts`). Le serveur n'accepte que ces ids.
3. Le déclarer dans `HOSTS` (`../hosts.ts`) : nom, sous-titre, couleur de bulle, `viewBox`, calques, voix (langue de la voix de synthèse, d'où son accent ; hauteur ; débit).
4. Écrire ses sections `[intro_<id>]` et `[outro_<id>]` dans `../repliques.txt`.

En dev, la console signale un fichier manquant.
