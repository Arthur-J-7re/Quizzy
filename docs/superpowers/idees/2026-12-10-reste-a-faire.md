# Reste à faire (au 2026-12-10)

## 1. Fusionner les PR vers `main`

Les PR #10 à #16 sont **empilées** : chaque branche contient la précédente. Il faut donc les fusionner dans l'ordre, et **en « Create a merge commit », jamais en « Squash »**. Un squash réécrit les commits, et chaque PR suivante entrerait en conflit avec `main`.

| Ordre | PR | Branche |
|---|---|---|
| 1 | #10 | `feat/phare-ouest` |
| 2 | #11 | `feat/cinq-etages`. Sa base est `feat/phare-ouest` : après la #10, vérifier qu'elle est passée sur `main`, sinon changer la base à la main. |
| 3 | #12 | `feat/equipes-salon` |
| 4 | #13 | `feat/conquete` |
| 5 | #14 | `feat/departage-presentateur` |
| 6 | #15 | `feat/succes-cosmetiques` |
| 7 | #16 | `feat/retours-bibliotheque` |
| n'importe quand | #9 | `feat/mcp-import`. Indépendante : elle n'ajoute que `mcp/` et de la doc. Un dossier `mcp/` non suivi existe en local, à regarder avant. |

## 2. Mise en prod de la pile

- [ ] `git pull` + `docker compose up -d --build` sur le serveur (`ssh quizzy`, `/srv/quizzy`).
- [ ] **Une fois, après la #11** : `cd server && npm run migrate:bigbucket`. Il convertit les anciens quizz Big Bucket en Cinq Étages, sans rien supprimer, et peut être relancé sans risque.
- [ ] Facultatif : `db.questions.updateMany({ status: "approved" }, { $set: { approvalCounted: true } })`. Sans ça, une question déjà approuvée, modifiée puis réapprouvée, compte comme une première validation pour le succès.
- [ ] Vérifier que les 2 comptes de prod ont un `createdAt`. Sans lui, l'ancienneté reste à 0, et le succès « 1 an » comme la mission « 100 % » sont impossibles.
- [ ] Après la #16, l'ancien avatar local commun (`quizzy:avatar`) devient l'avatar invité. Un compte qui n'a jamais enregistré d'avatar le reprendra une fois.
- [ ] Faire une partie de test à 2 comptes sur la prod (succès, toast après le podium).

## 3. Déploiement : points encore ouverts (depuis le 2026-12-02)

- [ ] Compass : utilisateur `lecteur` en lecture seule, plus le tunnel `ssh -N -L 27018:127.0.0.1:27017 quizzy`.
- [ ] Logs Caddy : certificat obtenu pour `quizzy.bzh` sans `www` ; sonde UptimeRobot.
- [ ] Netim : renouvellement automatique et validation de l'e-mail du titulaire. Hetzner : 2FA.
- [ ] Copie régulière de `/srv/backups` sur le PC (`scp`).

## 4. Fonctionnalités à venir (par ordre suggéré)

1. **Récompenses des missions de mode.** Depuis le 2026-12-10, chaque mode compte déjà ses victoires (`MODE_WIN_COUNTER` : `listWins`, `brWins`, `conqueteWins`…), même sans succès associé. Il reste à choisir les succès et leurs pièces : une entrée dans `ACHIEVEMENTS` par palier suffit, et les victoires passées comptent.
2. ~~Nouvelle forme d'avatar : triangle~~ : fait le 2026-12-10 (`corps/6-triangle.svg`, libre).
3. **Pistes du CLAUDE.md** :
   - un vrai écran de transition entre les étapes d'émission (`renderStepBanner` dans `Room.tsx`) ;
   - dans la bibliothèque : squelettes de chargement, états vides illustrés, raccourcis `J`/`K`, `E` (éditer) et `N` (nouveau) ;
   - dans Grid, Pick & Ban, Duel et Timer : cases et cartes animées (retournement, sélection).
4. **Créer une question ou un thème sans quitter la page de création d'un quizz ou d'un thème.** C'est le gros chantier, à concevoir d'abord : fenêtre par-dessus la page, ou aller-retour qui garde le brouillon.

## 5. Non vérifié

- La réponse en cours d'un coéquipier (`team:draft`), dans le navigateur. Elle n'est couverte que par les tests.

Vérifié dans le navigateur le 2026-12-10 :
- le toast de succès qui attend la fin du podium ;
- le départage par le présentateur ;
- en Conquête par équipes, un coéquipier qui répond pour son équipe ;
- le rangement d'une question dans un dossier dès sa création ;
- les noms de dossiers ;
- le header à 320 px ;
- l'avatar propre à chaque compte.
