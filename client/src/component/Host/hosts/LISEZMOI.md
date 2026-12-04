# Dessins des animateurs

Un dossier par animateur (`quizzy/`, `hank/`, `pina/`, `blorp/`, `poire/`, `elephant/`). Chaque partie est un SVG autonome. Toutes les parties d'un même animateur partagent le même `viewBox`, donc elles se superposent sans décalage. Ce `viewBox` est aussi celui déclaré dans `../hosts.ts`.

| Animateur | `viewBox` | Parties animées |
|---|---|---|
| Quizzy, le Point d'interrogation (par défaut) | `0 -60 320 520` | `point` (rebondit) |
| Hank, le Texan | `-60 -300 440 700` | `barbe` (se balance), `chapeau` (se soulève / saute) |
| Kid Carcasse, le Squelette flingueur | `0 -150 473 859` | aucune : c'est une image, voir plus bas |
| Nonna Pina, la Mamma | `0 -250 320 650` | `chignon` (se balance), `lunettes` (se soulèvent / sautent) |
| Blorp, l'Extraterrestre | `0 -130 320 530` | `antenne-gauche`, `antenne-droite` (oscillent) |
| L'Homme-Poire, le Fruit philosophe | `0 -40 320 490` | `tige` (queue et feuille, se balance), `ver` (Gaston, derrière la poire : se soulève / saute) |
| Trompe-l'Œil, l'Éléphant cinéphile | `-40 -120 440 560` | `oreille-gauche`, `oreille-droite` (battent), `trompe` (avec le clap, se balance), `lunettes` (3D, se soulèvent / sautent) |

Tous les animateurs ont aussi :

- `corps.svg` : tout ce qui ne bouge pas ;
- `sourcils.svg` : ils montent quand l'animateur est choqué ;
- `yeux-neutre.svg`, `yeux-content.svg`, `yeux-choque.svg` : un seul est affiché, selon l'humeur ;
- `bouche-fermee.svg` et `bouche-ouverte.svg` : elles alternent quand il parle.

`nez.svg` est optionnel. Le corps de Quizzy est le « ? » du logo, tracé en trait épais (un tracé foncé de 92, puis le vert `#22c55e` de 84 par-dessus) : son visage doit rester dans l'épaisseur du trait.

## Règles

- L'ordre des calques, l'animation de chaque partie et son centre de rotation (`origin`, dans le repère du `viewBox`) sont déclarés dans `../hosts.ts`. Si vous déplacez un chapeau ou une barbe, gardez sa base au même endroit, ou ajustez son `origin`.
- Le `viewBox` peut déborder dans les négatifs (le chapeau de Hank monte jusqu'à y = −300) : on agrandit vers le haut sans décaler les autres parties.
- Trait : `#1f2937`. Pas d'`id`. Exporter en SVG simple, sans métadonnées d'éditeur.
- Pour voir l'animateur en entier pendant l'édition, superposer les fichiers comme calques dans l'éditeur.

## Ajouter un animateur

1. Créer `hosts/<id>/` avec ses parties.
2. Ajouter `<id>` à `HOST_IDS` (`shared-types/rules.ts`). Le serveur n'accepte que ces ids. Le premier de la liste (Quizzy) est l'animateur par défaut : ne pas en ajouter devant.
3. Le déclarer dans `HOSTS` (`../hosts.ts`) : nom, sous-titre, couleur de bulle, `viewBox`, calques, voix (langue de la voix de synthèse, d'où son accent ; hauteur ; débit).
4. Écrire ses sections `[intro_<id>]` et `[outro_<id>]` dans `../repliques.txt`.

En dev, la console signale un fichier manquant.

## Animateur en image

Un animateur peut être une simple image au lieu de calques SVG (Kid Carcasse : `client/public/12779.jpg`). Dans `hosts.ts`, on lui donne `image: { src, width, height }` et `layers: []`. Son `viewBox` part de `0 -150` pour garder de la place au-dessus de l'image.

- Quand il parle, l'image s'étire de haut en bas (`host-squash`), les pieds restant posés.
- L'humeur s'affiche au-dessus de lui : `!` quand il est content, `?!` quand il est choqué (`host-mark`, à la couleur de sa bulle).
