# Frise des étapes d'émission — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer l'encadré de fin d'étape du salon par une frise animée de toutes les étapes de l'émission.

**Architecture:** Le serveur ajoute `eliminated` à `emission:stepFinished`. Côté client, un composant `StepTimeline` (framer-motion) monté par `Room` à la place du contenu de `renderStepBanner` joue la transition une fois par fin d'étape, puis reste figé ; le classement de l'étape reste dessous.

**Tech Stack:** React 18, framer-motion, socket.io, vitest (serveur).

**Spec:** `docs/superpowers/specs/2026-12-11-frise-etapes-design.md` (maquette : `.superpowers/brainstorm/194176-1796943224/content/frise-v7.html`).

## Global Constraints

- UI, commentaires et commits en français ; commits `type(portée): message`.
- `StepTimeline` vit dans `client/src/component/GameUI/` (chunk `/jouer`) ; n'animer que `transform`/`opacity`.
- Échelle de la carte mise en avant : **×1,55**. Durée totale **8 s**. Segments (fraction de la durée) : carte finie en grand 0–0,18, rétrécit 0,18–0,32, pion 0,34–0,58, glissement de la frise 0,60–0,76, nouvelle carte grossit 0,78–0,94. Chaque segment en `easeInOut`, jamais linéaire.
- La frise ne zoome jamais ; seule la carte grossit.
- Route : verte `#22c55e` jusqu'à l'étape courante, pointillés au-delà. Carte finie : bord vert + coche ; prochaine : bord indigo `#5850e0` + halo.
- Sons existants : `play("whoosh")` au début du glissement, `play("pop")` quand la carte grossit.
- `reducedMotion()` (`fx/celebrate.ts`) : état final direct, sans son.
- Passer par `<PlayerAvatar name />` pour le pion (ids d'équipe compris).

## Review Focus

- **Le chef lance l'étape suivante pendant l'animation** : la frise est démontée avec le lobby, aucun son ne doit partir après (minuteurs nettoyés au démontage).
- **Rechargement de page entre deux étapes** (`stepBanner` absent, `currentStep > 0`) : pas d'animation ni de mini-podium ; la frise statique n'apparaît que si `stepBanner` existe (comportement actuel de l'encadré) — ne rien afficher sinon.
- **Mode inconnu de la table d'illustrations** (`TEAM_FORMATION`, futur mode) : carte sans illustration, pas de plantage.
- **Émission de 8+ étapes sur téléphone (375 px)** : la frise défile dans son propre conteneur (`overflow-x: auto`), la page ne déborde pas horizontalement.
- **Joueur éliminé à cette étape / présentateur** : pion grisé resté sur l'étape finie ; le présentateur n'a pas de pion.

---

### Task 1: Le serveur envoie les éliminés de l'étape

**Files:**
- Modify: `server/Class/Thread/EmissionStepRunner.ts` (`completeStep`, payload de `emission:stepFinished`, ~l. 295)
- Test: `server/Class/Thread/_Thread.test.ts` (describe de `keepOrder`, ~l. 426)

**Interfaces:**
- Produces: payload `emission:stepFinished` = `{ ranking, nextStepIndex, nextStepMode, nextStepName, eliminated: string[] }` (noms tels que passés à `completeStep`, ids d'équipe compris).

- [ ] **Step 1: Test qui échoue** — dans `it("keepOrder conserve l'ordre fourni par le moteur")`, ajouter :
```ts
expect(eventsOf("emission:stepFinished")[0].payload.eliminated).toEqual(["dave"]);
```
et dans `it("passe à l'étape suivante quand ce n'est pas la dernière")` :
```ts
expect(stepFinished.eliminated).toEqual([]);
```
- [ ] **Step 2:** `cd server && PORT=3999 npx vitest run Class/Thread/_Thread.test.ts` → FAIL (`undefined`).
- [ ] **Step 3:** ajouter `eliminated` au payload dans `completeStep`.
- [ ] **Step 4:** même commande → PASS ; puis `npm run typecheck`.
- [ ] **Step 5:** `git commit -m "feat(émission): éliminés de l'étape dans emission:stepFinished"`

### Task 2: Composant `StepTimeline`

**Files:**
- Create: `client/src/component/GameUI/StepTimeline.tsx`, `client/src/component/GameUI/StepTimeline.css` (préfixe `st`)
- Modify: `client/src/component/GameUI/ModeArt.tsx` (ajouter la table des modes serveur)

**Interfaces:**
- Produces, dans `ModeArt.tsx` : `export const MODE_ART_KEY: Record<string, string>` — `LIST→"List"`, `POINTS→"Points"`, `BR→"BR"`, `GRID→"Grid"`, `PICKANDBAN→"PickBan"`, `TIMER→"Timer"`, `DUEL→"Duel"`, `JOKER→"Joker"`, `PHAREOUEST→"PhareOuest"`, `CINQETAGES→"CinqEtages"`, `CONQUETE→"Conquete"`, `NINEPOINTS→"NinePoints"` (vérifier la valeur exacte de l'enum 9 points dans `shared-types`).
- Produces : 
```ts
export type StepTimelineProps = {
  steps: { name: string; mode: string; outputCount?: number }[];
  finishedIndex: number;            // étape qui vient de finir (= nextStepIndex - 1)
  ranking: { name: string; score: number }[];
  eliminated: string[];
  me: string | null;                // myActor ; null pour le présentateur (pas de pion)
  playerCount: number;              // joueurs encore en lice
};
export default function StepTimeline(props: StepTimelineProps): JSX.Element
```
- Consumes : `MODE_ART`, `MODE_LABEL` (`component/Host/hostLines.ts`), `PlayerAvatar` (`gamePlayers.tsx`), `play`, `reducedMotion`.

Contenu des cartes (spec) : n° (« Étape N », « Finale » pour la dernière), illustration (rien si le mode n'a pas d'entrée), nom, libellé du mode. Carte finie : mini-podium des 3 premiers de `ranking` (avatars + hauteurs or/argent/bronze) et « ✗ X, Y éliminés » (au plus 3 noms puis « +N ») ; cartes plus anciennes : coche seule. Prochaine carte : « N joueurs » + « · M qualifiés » si `outputCount` > 0 et < N.

Animation : séquence framer-motion (`useAnimate` ou `animate` de `framer-motion`) avec les fractions des Global Constraints, lancée une fois au montage ; pion = `motion.div` positionné sur le centre des cartes (mesuré via refs), qui monte avec le bord de la carte agrandie. Si `me ∈ eliminated` : le pion reste sur la carte finie, grisé (`opacity .45`, `grayscale` non animé). Nettoyer animations et sons au démontage. `reducedMotion()` : rendre directement l'état final.

Mise en page : conteneur `overflow-x: auto`, cartes 180 px (140 px sous 600 px), route entre cartes ; la carte courante est centrée par `translateX` de la piste (mesuré), pas par `scrollIntoView`.

- [ ] **Step 1:** écrire `MODE_ART_KEY` et le composant + CSS selon ce qui précède.
- [ ] **Step 2:** `cd client && npx tsc -b && npm run lint` → aucune nouvelle erreur.
- [ ] **Step 3:** `git commit -m "feat(client): composant StepTimeline (frise des étapes)"`

### Task 3: Brancher la frise dans le salon

**Files:**
- Modify: `client/src/pages/Game/RoomPage/Room.tsx` (type de `stepBanner` l. 108, `renderStepBanner` l. 796)
- Modify: `CLAUDE.md` (section « Autres points d'implémentation » : une puce frise ; retirer la piste « Fin d'étape d'émission » des « Pistes pour la suite »)

**Interfaces:**
- Consumes : `StepTimeline` / `StepTimelineProps` (Task 2), payload `eliminated` (Task 1).

- [ ] **Step 1:** typer `stepBanner` avec `eliminated: string[]` et `nextStepIndex: number` (défaut `[]` si absent, serveur ancien). Dans `renderStepBanner`, remplacer l'en-tête « Étape terminée / En route vers… » par `<StepTimeline key={stepBanner.nextStepIndex} … />` (la clé rejoue l'animation à chaque fin d'étape), `me` = `isPresentator ? null : myActor`, `playerCount` = joueurs non éliminés et non présentateur (même filtre que l. 1024). Garder la liste du classement et l'indice du chef dessous.
- [ ] **Step 2:** `npx tsc -b && npm run lint && npm run build` → OK, et vérifier que framer-motion n'entre pas dans le chunk principal (Room est déjà sous `PlayRoutes` lazy).
- [ ] **Step 3: Vérification navigateur** (serveur + client en dev, base seedée, compte `Dev`) : créer une émission de 3 étapes (Points, BR avec `outputCount` < joueurs, Grid), 2 onglets (Dev + invité). Finir l'étape 1 : la transition se joue (carte finie → pion → glissement → carte grossit, sons), le classement est dessous. Capturer à ~1 s, ~4 s, ~8 s. Lancer l'étape suivante en pleine animation : pas d'erreur console, pas de son tardif. Fenêtre 375 px : pas de défilement horizontal de la page. Émulation `prefers-reduced-motion: reduce` : état final direct.
- [ ] **Step 4:** mettre à jour `CLAUDE.md`, puis `git commit -m "feat(client): frise des étapes à la place de l'encadré de fin d'étape"`
