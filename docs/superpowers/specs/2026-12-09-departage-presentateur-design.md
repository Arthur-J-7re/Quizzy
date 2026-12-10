# Départage des ex æquo par le présentateur — conception

## Pourquoi

Dans une émission avec présentateur, la coupe de fin d'étape (`outputCount`) tranche aujourd'hui les ex æquo arbitrairement (ordre de jeu). Le chef de projet veut que le présentateur décide, **seulement sur les égalités à la ligne de coupe**.

## Déroulé (décidé)

1. Fin d'étape : écran bonus/malus, inchangé.
2. Après validation, le serveur calcule le classement de l'étape (scores + bonus/malus) et la coupe (les `outputCount` premiers passent).
3. Si des ex æquo sont **à cheval sur la ligne de coupe**, le présentateur tranche : il coche, parmi eux, exactement le nombre de places restantes. Il ne touche à rien d'autre ; le nombre de qualifiés ne change pas.
4. Sinon (pas d'égalité à la coupe, pas de coupe, pas de présentateur) : comportement actuel, aucun écran de plus.

Les autres joueurs voient « Le présentateur départage les ex æquo… » avec le classement et les joueurs concernés.

## Ce qu'est une égalité (décidé)

Après le départage propre au mode. Le moteur fournit déjà un `rank` par entrée (Conquête : cases puis bonnes réponses ; Cinq Étages, Liste… : score). Les modes à ordre imposé (`keepOrder` : Duel, 9 points) n'ont jamais d'ex æquo.

Règle retenue (choix du constructeur, à valider) : on trie par score ajusté (score + bonus/malus) décroissant ; à score ajusté égal, si les **scores bruts** étaient égaux, le `rank` du moteur départage. Deux entrées sont ex æquo si elles ont le même score ajusté et ne sont pas départagées par le mode (scores bruts différents ramenés à égalité par un bonus/malus, ou même `rank`). Un moteur sans `rank` : même score ajusté = ex æquo.

## Approche (choisie : A)

- **A, retenue** : pause de départage côté serveur, sur le modèle de la pause bonus/malus d'`EmissionStepRunner` (`pendingStepRanking`). Le serveur envoie `emission:tieBreak { ranking, cut, tied, slots }` à tout le salon ; le présentateur répond `emission:resolveTie { qualified }` ; le serveur vérifie (seulement des noms de `tied`, exactement `slots`, réservé au créateur avec `withPresentator`) puis élimine et avance. Tout le monde voit l'écran ; un client modifié ne peut qualifier personne d'autre.
- B (écartée) : tout calculé sur le poste du présentateur et envoyé avec la validation : calcul de coupe en double, les joueurs ne voient pas le départage.
- C (écartée) : coupe auto puis boutons éliminer/repêcher : pas de garantie sur le nombre de qualifiés.

## Contraintes

- Le serveur seul décide de la coupe et valide le choix.
- En salon en équipes, les entrées sont des équipes : une équipe départagée passe ou sort avec tous ses membres (comme l'élimination actuelle).
- Reconnexion du présentateur ou d'un joueur pendant la pause : renvoyer l'état de départage (comme `resendPendingBonusMalus`).
- Ne rien changer pour les émissions sans présentateur.

## Laissé au constructeur

- La fonction pure de calcul (classement ajusté, coupe, ex æquo à la coupe, places restantes), testée, dans `server/function/`.
- L'écran client : réutiliser le style de l'écran bonus/malus de `Room.tsx`, ligne de coupe visible, cases à cocher sur les seuls ex æquo, bouton « Valider » actif seulement quand le compte est bon (`Entrée`).
