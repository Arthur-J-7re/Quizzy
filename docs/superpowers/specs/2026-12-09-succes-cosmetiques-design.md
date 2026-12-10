# Succès et cosmétiques à débloquer

Chantier 2 de `docs/superpowers/idees/2026-12-03-prochaines-features.md`.

## Intention

Donner aux joueurs une raison de revenir et de jouer : la plupart des accessoires et motifs d'avatar se gagnent par des succès. Quelques pièces rares ne se reçoivent que d'un admin, pour récompenser ceux qui comptent pour le projet : gagnants d'événements officiels, fondateurs, artistes.

## Objectifs

- Des **succès** avec un palier, une progression visible et une pièce en récompense.
- Une **page des succès**, accessible depuis la page profil : progression (« 7/10 victoires »), succès débloqués avec leur date, pièce gagnée.
- Une annonce **« Succès débloqué ! »** au moment où il tombe, en partie ou ailleurs.
- Dans l'**éditeur d'avatar**, une pièce verrouillée porte un cadenas et sa condition (« Gagne 10 parties »).
- Des **pièces réservées**, données ou retirées par le super-admin.
- Le **serveur refuse** une pièce non débloquée : on ne doit pas pouvoir se l'équiper depuis la console.

## Non-objectifs

- Pas de journal détaillé des parties ni de statistiques de profil (approche B écartée, voir plus bas).
- Pas de succès rétroactifs, sauf l'ancienneté.
- Formes, yeux, bouches et couleurs restent tous libres : seuls accessoires et motifs se débloquent.

## Anti-objectifs

- Un succès qu'on « farme » seul (salon d'un seul joueur, entraînement sans fin).
- Un joueur qui perd une pièce déjà gagnée : un succès débloqué le reste, même si le compteur baisse (ami retiré, par exemple).
- Une pièce réservée qui apparaît, même grisée, chez qui ne l'a pas.

## Décisions de l'utilisateur

- **On peut verrouiller des pièces libres aujourd'hui.** En prod, il n'y a que deux comptes : un avec l'avatar de base, et celui du super-admin, qui a tout.
- **Tous les compteurs partent de zéro à la mise en ligne**, y compris les quizz créés, les amis, etc. La seule exception est l'ancienneté, calculée sur `users.createdAt`.
- **Masque-mot, entraînement solo et défis** donnent chacun une pièce dès la première partie. Masque-mot donne aussi une pièce pour un sans-faute (10/10).
- **Pièces réservées** :
  - elles ne figurent ni dans l'éditeur de ceux qui ne les ont pas, ni sur leur page des succès ;
  - elles sont visibles sur l'avatar de qui les porte ;
  - elles sont attribuées par le super-admin dans l'espace admin ;
  - le joueur reçoit une notification.
- **Approche A** : des compteurs par compte (voir Approches).

## Le catalogue

Le catalogue est figé dans le code, dans `shared-types`, et commun au client et au serveur.

**Pièces libres**, pour tous, invités compris :
- **accessoires** : Aucun, Chapeau de fête, Lunettes, Casquette, Nœud, Moustache, Fleur, Bonnet, Bandeau, Écharpe, et un nouveau **Bonnet de Père Noël** (à dessiner, libre : *mon choix*) ;
- **motifs** : Aucun, Taches, Pois, Marinière.

**Succès et pièce gagnée :**

| Succès | Palier | Pièce |
|---|---|---|
| Parties jouées | 1 | Casque audio |
| Parties jouées | 10 | Casquette à hélice |
| Parties jouées | 50 | motif Ventre |
| Victoires | 1 | Haut-de-forme |
| Victoires | 10 | Lunettes de soleil |
| Victoires | 50 | Casque de viking |
| Victoires en équipe | 10 | motif Trempé |
| Duels gagnés | 1 | Masque de héros |
| Parties de Masque-mot | 1 | Monocle |
| Masque-mot sans faute | 1 | Auréole |
| Entraînements solo | 1 | Cache-œil |
| Défis joués | 1 | Cornes |
| Quizz créés | 1 | Chapeau de sorcier |
| Émissions créées | 1 | **Micro** (nouvel accessoire à dessiner) |
| Questions validées par un admin | 1 | Toque de chef |
| Amis | 3 | Antennes |
| Bonnes réponses | 100 | motif Tigre |
| Bonnes réponses | 1000 | **motif Doré** (nouveau : corps pailleté d'or) |
| Ancienneté | 1 an | motif Étoiles |

**Mission cachée « 100 % »** (décision de l'utilisateur) : débloquée quand **tous les autres succès** du tableau sont débloqués, y compris « Un an sur Quizzy ». Elle donne une **nouvelle forme de corps : un point d'interrogation**, comme le logo et l'animateur Quizzy. Les pièces réservées ne comptent pas.
- Tant qu'elle n'est pas débloquée, elle n'apparaît ni sur la page des succès ni dans l'éditeur, et la forme non plus.
- Une fois débloquée, elle apparaît sur la page des succès, et la forme dans l'éditeur.
- C'est la seule forme soumise au catalogue : les 5 autres restent libres.

**Pièces réservées** : la Couronne (accessoire existant), plus deux nouveaux accessoires à dessiner, le **badge fondateur** et le **pinceau**.

**Super-admin** : toutes les pièces, sans condition.

Nouveaux dessins : Micro, badge fondateur, pinceau, Bonnet de Père Noël (accessoires) et Doré (motif). Ils suivent `component/Avatar/svg/LISEZMOI.md`, dans le style des avatars existants.

## Ce qui compte

- **Seuls les comptes connectés** progressent. Un invité n'a que les pièces libres.
- **Partie jouée** : une partie de salon (toute émission, y compris celles d'une seule étape créées par `CreateRoom`) ou un duel, **terminé normalement**.
  - Le compte doit figurer dans le classement final comme joueur, pas comme présentateur ni arbitre.
  - Il faut au moins 2 joueurs ou équipes.
  - Un joueur éliminé en cours d'émission a quand même joué.
  - Un salon fermé ou abandonné en cours de route ne compte pas.
  - **Il faut être encore là à la fin, ou avoir été éliminé avant** (décision de l'utilisateur) : un joueur parti en cours de partie ne compte pas, sinon on farmerait en lançant une partie puis en quittant. « Encore là » : connecté au salon à la fin.
  - Les duels entre amis (salon à 2 places de la page Duo) ne comptent pas (voir Duel gagné).
  - Masque-mot ne compte pas : il a son propre compteur.
- **Victoire** : rang 1 du classement final, égalité en tête comprise.
  - Masque-mot n'a pas de vainqueur.
  - En équipe, la victoire compte pour chaque membre de l'équipe gagnante, et aussi en **victoire en équipe**.
  - Un forfait de l'adversaire en duel compte comme victoire.
  - Un match nul en duel ne compte pas.
- **Duels** : **seuls les duels classés comptent** (décision de l'utilisateur), pour tous les compteurs (parties jouées, victoires, duels gagnés, bonnes réponses). Un duel libre ou entre amis ne compte pour rien.
- **Duel gagné** : une victoire dans un duel classé.
- **Bonnes réponses** : les réponses jugées justes d'un compte en salon ou en duel classé, dans une partie qui compte comme partie jouée pour lui.
  - Une correction de l'arbitre compte.
  - En équipe, seul le membre qui a validé la réponse progresse (*mon choix*).
  - Le solo ne compte pas : l'entraînement est sans fin, on pourrait y farmer les 1000 (*mon choix*).
- **Parties de Masque-mot** : compteur propre (décision de l'utilisateur), incrémenté à la fin normale d'une partie, pour les deux partenaires.
- **Masque-mot sans faute** : toutes les manches trouvées, dans une partie d'**au moins 10 manches**. Les deux partenaires débloquent le succès.
- **Entraînement solo** : une série d'au moins une question répondue.
- **Défi joué** : une tentative de défi terminée.
- **Quizz créés, émissions créées** : une création enregistrée après la mise en ligne. Supprimer ensuite ne retire rien.
- **Questions validées** : une question du compte approuvée par un admin.
- **Amis** : chaque amitié acceptée après la mise en ligne incrémente le compteur des deux comptes. Retirer un ami ne le décrémente pas (*mon choix*, plus simple et cohérent avec « on ne perd rien »).
- **Ancienneté** : calculée à la demande à partir de `users.createdAt`.

## Approches

- **A. Compteurs par compte (retenue).** Une fiche de compteurs par compte, incrémentée à chaque événement. Quand un palier est franchi, le succès est débloqué et enregistré avec sa date. C'est simple, rapide et adapté au départ à zéro. Limite : un futur succès d'un autre genre (« 5 victoires en Conquête ») partira lui aussi de zéro.
- **B. Journal des parties (écartée).** Chaque fin de partie est enregistrée, et les succès sont calculés à partir du journal. Cette approche permettrait des succès rétroactifs et des statistiques, mais elle demande plus de travail et fait grossir la base. Rien dans le catalogue n'en a besoin.

## Comportements attendus

- **Débloquer** : quand un compteur franchit un palier, le serveur enregistre le succès (id et date).
  - Si le compte est connecté sur `/social`, il reçoit un événement temps réel : le client affiche une annonce « Succès débloqué ! » avec la pièce, et un son.
  - Une notification `achievement_unlocked` va dans la cloche, avec un bouton « Voir » vers la page des succès.
  - En fin de partie, l'annonce ne doit pas couvrir la cérémonie du podium : elle attend la fin de la cérémonie, ou s'affiche discrètement (*à régler par le builder*).
- **Pièces réservées** : un onglet ou une section de l'espace admin, réservé au super-admin.
  - On y cherche un joueur au fil de la frappe et on coche ou décoche couronne, badge fondateur et pinceau.
  - Une pièce donnée déclenche une notification `cosmetic_granted` : « Tu as reçu la couronne ! ».
  - Une pièce retirée et portée par le joueur est remplacée par « Aucun » sur son avatar enregistré.
- **Page des succès** (sous `/profil`, lien depuis la page profil) :
  - liste de tous les succès non réservés, avec palier, progression, pièce gagnée (aperçu sur l'avatar du joueur) et date de déblocage ;
  - section des pièces réservées **possédées** uniquement.
  - L'URL va dans `client/src/routes.ts`.
- **Éditeur d'avatar** :
  - une pièce verrouillée est affichée avec un cadenas et sa condition, et ne peut pas être choisie ;
  - une pièce réservée non possédée n'apparaît pas ;
  - le bouton aléatoire ne tire que parmi les pièces accessibles.
  - Pour un invité, toutes les pièces à débloquer sont cadenassées, avec une indication « Crée un compte pour débloquer ».
- **Validation serveur** : pour toute écriture d'avatar (`PUT /user/avatar` et `player:setAvatar`), une pièce non accessible au compte (ou à l'invité) est refusée.
  - En REST, l'erreur est 400 avec un message.
  - En socket, le trait est ramené à 0.
  - Un avatar déjà enregistré avec une pièce devenue inaccessible est ramené à « Aucun » à la lecture.
- **Avatars par défaut** : `defaultAvatar(pseudo)` tire aujourd'hui ses accessoires parmi les 8 premiers, dont Couronne, Casque audio et Auréole. Une pièce non libre y devient « Aucun ». Les têtes concernées perdent seulement leur accessoire (*mon choix* : un invité ne doit pas porter la couronne).

## Contraintes

- Conventions du dépôt (CLAUDE.md) : français, `toast` pour les notifications, `useHotkey`, raccourcis listés dans l'aide `?`, routes dans `routes.ts`, pas de classe CSS en `ad…`.
- framer-motion ne doit pas entrer dans le chunk principal.
- Le serveur reste la seule source de vérité : le client affiche ce que le serveur dit avoir débloqué.
- Une fin de partie ne doit pas être ralentie : l'enregistrement des compteurs se fait sans bloquer l'envoi de `emission:finished`.
- Une même fin de partie ne doit jamais compter deux fois (par exemple une relance de l'émission, ou un duel qui passe à la fois par sa propre fin et par la fin d'émission).
- Les tests serveur couvrent les règles de comptage et la validation des avatars.

## Précisions (choix du rédacteur)

- **Indices** : les pièces gardent leur numéro actuel dans `svg/accessoire` et `svg/motif` (Couronne 2, Casque audio 4, Auréole 7…). Le statut de chaque pièce (libre, succès, réservée) est rangé dans une table de `shared-types`, et les 4 nouveaux dessins prennent les numéros suivants.
- **Ancienneté** : aucun événement ne la déclenche. Elle est évaluée à la connexion (et à l'ouverture de la page des succès), qui envoie l'annonce et la notification si besoin.
- **Synchronisation d'avatar** : `AvatarAccountSync` remet à 0 les traits verrouillés avant d'envoyer l'avatar du navigateur à un compte qui n'en a pas, pour ne pas prendre un 400. L'avatar de `tryConnect` est validé comme celui de `player:setAvatar`.
- **Forfait en duel** : le forfaiteur ne compte pas de partie jouée (il est parti) ; l'adversaire compte une partie et une victoire.
- **Questions validées** : une seule fois par question, même si elle est réapprouvée après modification.
- **Doublons** : chaque fin de partie a une clé (salon + numéro de manche d'émission, ou id de match), pour ne compter qu'une fois en cas de relance ou de double passage d'un duel.

## Laissé au builder

- La forme de stockage : collection dédiée ou champ de `users`.
- Le découpage des événements côté serveur.
- La mise en page de la page des succès et de l'annonce, dans le style du site.
- Les dessins des quatre nouvelles pièces.
