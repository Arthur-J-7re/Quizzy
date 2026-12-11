# Envoi de questions en validation en masse — design

## Intention

Aujourd'hui, une question ne part en validation qu'une par une, depuis son éditeur. Un créateur qui importe beaucoup de questions (MCP, création en série) doit les ouvrir une à une, et un quizz / thème / émission réglé sur « public » reste privé tant qu'une seule de ses questions n'est pas approuvée. On veut envoyer plusieurs questions d'un coup, depuis Mes questions et depuis l'éditeur d'un quizz, d'un thème ou d'une émission, pour que l'objet puisse devenir public ensuite.

## Décidé avec l'utilisateur

- **Mes questions** : nouveau filtre de **statut** (privées, en validation, refusées, approuvées). Mode sélection (comme « Déplacer plusieurs questions vers un dossier ») : on coche, puis « Envoyer en validation » ; **« Tout cocher »** sélectionne les questions privées affichées.
- **Éditeurs de quizz, thème et émission** : sous le message « restera privé tant que N questions ne seront pas approuvées », un bouton « Envoyer mes N questions en validation ».
- **Seules les questions privées** partent en masse ; les **refusées** restent à corriger une par une (sinon elles repartiraient sans correction).
- **Jamais les questions d'un autre créateur** : seules les questions du demandeur sont touchées.
- **Approche retenue** : le serveur fait le travail en une requête (voir Approches).

## Approches

1. **Serveur, une requête (retenue)** : une fonction `requestPublicationMany(userId, ids)` filtre (créateur = demandeur, statut `private`) et fait un seul `updateMany` vers `pending`. Quatre routes : liste d'ids (Mes questions), et une par quizz / thème / émission qui retrouve elle-même les questions via la cascade existante (`collectQuizzQuestionIds`, thèmes, quizz d'une émission). Réponse : `{ sent, skipped }`.
2. Client qui boucle sur la route actuelle question par question — écartée : l'éditeur d'émission ne connaît pas les questions des thèmes de ses quizz, et N requêtes butent sur la limite de débit.

## Contrat

- `POST /question/request-publication` `{ question_ids: number[] }` (au plus 500) → `{ sent: number, skipped: number }`.
- `POST /quizz/:id/request-publication`, `POST /theme/:id/request-publication`, `POST /emission/:id/request-publication` : réservées au propriétaire de l'objet (mêmes contrôles que `publication-status`), même réponse.
- `GET /question/search` accepte `status` (`private` | `pending` | `rejected` | `approved`).
- `skipped` = ids demandés non envoyés (pas à soi, pas privés, inexistants). Rien n'échoue pour une question ignorée.

## Côté client

- Toast après envoi : « 12 questions envoyées en validation » (+ « · 3 ignorées » si besoin), puis rechargement de la liste ou du statut de publication de l'objet.
- Le bouton des éditeurs n'apparaît que si l'objet existe déjà (enregistré) et que des questions bloquent ; il compte les questions **privées du créateur** seulement si l'info est disponible, sinon libellé « Envoyer mes questions privées en validation ».
- Mes questions : le bouton « Envoyer en validation » est désactivé sans sélection ; une question non privée cochée est ignorée (comptée dans `skipped`).

## Non-objectifs

- Pas de renvoi en masse des refusées.
- Pas de changement de la modération admin (le backlog reçoit simplement plus de questions).
- Pas de passage automatique du quizz en public : le switch reste au créateur.

## Laissé au builder

- Libellé exact du compteur du bouton d'éditeur (nombre de questions privées à soi : soit renvoyé par `publication-status`, soit libellé générique).
- Emplacement du filtre de statut dans la barre de filtres existante de Mes questions.
- Tests serveur : filtre propriétaire/statut, cascade quizz (thèmes embarqués) et émission, plafond de 500 ids.
