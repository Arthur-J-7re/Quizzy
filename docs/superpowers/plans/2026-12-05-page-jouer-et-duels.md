# Page Jouer, page Duo et duels classés — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une page Jouer Solo/Duo/Multi, une page Duo, des duels Points/BR/Chrono contre un ami ou un inconnu (files classée et libre), un lobby « Prêt » de 30 s, la victoire par forfait, un Elo FIDE par mode et une page Classements.

**Architecture:** Un duel est un salon (`Room`) de 2 places qui porte une émission d'une étape (POINTS, BR, ou DUEL en émission automatique). Le serveur tient les files d'attente, crée le salon des duels au hasard, gère le « Prêt », le forfait et l'Elo ; les plateaux, l'arène, l'animateur et la cérémonie existants servent tels quels. L'Elo et l'historique des duels classés vivent dans deux collections Mongo.

**Tech Stack:** Express + Socket.io + Mongoose + vitest (serveur), React 18 + Vite + MUI 6 (client), `shared-types/` pour le contrat.

**Spec:** `docs/superpowers/specs/2026-12-05-page-jouer-et-duels-design.md`

## Global Constraints

- Code, commentaires, commits et UI en français ; commits `type(portée): message`.
- Le serveur est seul juge : file, appariement, salon, « Prêt », forfait, Elo. Le client n'envoie que des intentions.
- Formats fermés : Points 15/20/25 questions, BR 3/5 vies, Chrono 60/90/120 s par joueur.
- Questions : toutes les questions approuvées, au hasard (aucun tag).
- File **classée** : comptes seulement (identité = `socket.data.userId`, tirée du JWT). File **libre** : tout le monde. Appariement seulement dans la même file (famille + mode + variante, 16 files).
- Elo par mode (POINTS, BR, CHRONO), départ 1000, `E = 1/(1+10^((Rb−Ra)/400))`, `R' = round(R + K(S−E))`, K = 40 pendant les 30 premiers duels classés du mode, puis 20. Égalité : +0 pour les deux (compte quand même dans le nombre de duels). Forfait = défaite de l'absent.
- Seuls les duels de la file classée changent l'Elo ; chaque duel classé est enregistré en entier (joueurs, mode, variante, scores, gagnant, forfait, date, Elo avant/après).
- Délais : 30 s pour être prêts (`DUEL_READY_MS = 30_000`), 30 s d'absence avant forfait (`DUEL_FORFEIT_MS = 30_000`), suggestion « invite un ami » après 60 s de recherche (`DUEL_SUGGEST_FRIEND_MS = 60_000`).
- Classements : top 50, au moins 5 duels dans le mode, ligne du joueur connecté ajoutée s'il est hors top.
- URLs dans `client/src/routes.ts` uniquement ; icônes MUI importées par chemin ; `framer-motion` hors du chunk principal (les nouvelles pages vivent sous `PlayRoutes`, déjà `lazy`).
- Illustrations : créatures `<Avatar>` à configurations fixes pour Solo/Duo/Multi ; `MODE_ART.Duel`, `.Points`, `.BR`, `.Timer` pour les duels ; `VisibilityOffOutlined` pour Masque-mot.
- Vérifs avant commit : serveur `npm run typecheck` + `npm test` (avec `PORT=3999`) ; client `npx tsc -b` + `npm run lint`.

## Review Focus

1. Un joueur ferme l'onglet pendant la recherche : il doit sortir de la file (sinon un autre est apparié à un fantôme et attend 30 s pour rien). → test `MatchQueue.removeSocket` (Task 3) + branchement `disconnect` (Task 5).
2. Le même compte cherche depuis deux onglets : il ne doit jamais être apparié avec lui-même. → test `MatchQueue` « même userId jamais apparié » (Task 3).
3. Un troisième socket ouvre le lien d'un salon de duel au hasard : il doit être refusé (salon réservé aux deux sièges). → test `DuelLobby.isSeat` (Task 4) + refus dans `room.connect` (Task 5).
4. Les deux joueurs se déconnectent pendant la partie : aucun Elo ne doit être appliqué deux fois ni à l'envers ; on ne déclare forfait que le premier absent au bout de 30 s, l'autre est alors vainqueur même absent. → test `DuelLobby` « double absence » (Task 4).
5. Un joueur revient pile pendant le compte du forfait : le minuteur est annulé et aucun forfait ne tombe. → test `DuelLobby` « retour avant 30 s » (Task 4).

---

### Task 1: Contrat des duels (formats, émission, événements)

**Files:**
- Create: `shared-types/duelMatch.ts`
- Modify: `shared-types/index.ts` (ajouter `export * from "./duelMatch"`)
- Test: `server/GameFunction/duelFormat.test.ts`

**Interfaces:**
- Produces:
  - `type DuelKind = "POINTS" | "BR" | "CHRONO"`
  - `interface DuelFormat { kind: DuelKind; variant: number }`
  - `const DUEL_VARIANTS: Record<DuelKind, number[]> = { POINTS: [15, 20, 25], BR: [3, 5], CHRONO: [60, 90, 120] }`
  - `const DUEL_KIND_LABEL: Record<DuelKind, string>` = « Points », « Battle Royale », « Chrono »
  - `function sanitizeDuelFormat(raw: unknown): DuelFormat | null`
  - `function duelFormatKey(f: DuelFormat): string` → `"POINTS:20"`
  - `function duelEmission(f: DuelFormat): object` — l'émission envoyée à `Room` :
    - POINTS : `{ title: "Duel · Points", numberOfStep: 1, steps: [{ title: "Duel", name: "Duel", mode: "POINTS", pointsRoundCount: variant, pointsForcedType: "ALL", pointsWantedTags: [], pointsBlockedTags: [] }] }`
    - BR : idem avec `mode: "BR", brNumberOfLife: variant, brForcedType: "ALL", brWantedTags: [], brBlockedTags: []`
    - CHRONO : `{ title: "Duel · Chrono", numberOfStep: 1, auto: { wantedTags: [], excludedTags: [] }, options: { hostModeEnabled: false }, steps: [{ title: "Duel", name: "Duel", mode: "DUEL", autoCount: 60, duelTimePerPlayerMs: variant * 1000, inputCount: 2, outputCount: 1 }] }` (60 questions : assez pour ne presque jamais s'épuiser)
  - `const DUEL_EVENTS` (client → serveur) : `search: "duel:search"` (payload `{ format: DuelFormat, ranked: boolean }`), `cancel: "duel:cancel"`, `ready: "duel:ready"`, `rulesDone: "duel:rulesDone"`
  - `const DUEL_MATCH_EVENTS` (serveur → client) : `searching: "duel:searching"` (`{ since: number }`), `matched: "duel:matched"` (`{ roomId: string }`), `expired: "duel:expired"` (`{ message: string }`), `searchError: "duel:searchError"` (`{ message: string }`), `result: "duel:result"` (payload `DuelResult`)
  - `interface DuelRoomInfo { format: DuelFormat; ranked: boolean; ready: string[]; readyEndsAt: number | null; elo: Record<string, number> }` (exposé par `infoRoom.duel`, clé = pseudo)
  - `interface DuelResult { winner: string | null; forfeit: boolean; elo: Record<string, { before: number; after: number }> }`
  - `const DUEL_READY_MS = 30_000`, `DUEL_FORFEIT_MS = 30_000`, `DUEL_SUGGEST_FRIEND_MS = 60_000`

- [ ] **Step 1: Write the failing test** `server/GameFunction/duelFormat.test.ts`

```ts
it("accepte les formats de la liste fermée", () => {
  expect(sanitizeDuelFormat({ kind: "POINTS", variant: 20 })).toEqual({ kind: "POINTS", variant: 20 });
  expect(sanitizeDuelFormat({ kind: "CHRONO", variant: 120 })).toEqual({ kind: "CHRONO", variant: 120 });
});
it("refuse le reste", () => {
  for (const raw of [null, {}, { kind: "POINTS", variant: 18 }, { kind: "GRID", variant: 3 }, { kind: "BR", variant: "3" }])
    expect(sanitizeDuelFormat(raw)).toBeNull();
});
it("construit l'émission de chaque mode", () => {
  expect(duelEmission({ kind: "POINTS", variant: 25 }).steps[0]).toMatchObject({ mode: "POINTS", pointsRoundCount: 25, pointsWantedTags: [] });
  expect(duelEmission({ kind: "BR", variant: 5 }).steps[0]).toMatchObject({ mode: "BR", brNumberOfLife: 5 });
  const chrono = duelEmission({ kind: "CHRONO", variant: 90 });
  expect(chrono.auto).toEqual({ wantedTags: [], excludedTags: [] });
  expect(chrono.steps[0]).toMatchObject({ mode: "DUEL", duelTimePerPlayerMs: 90_000, autoCount: 60 });
});
it("l'étape Chrono passe la validation des émissions automatiques", () => {
  expect(autoStepProblems(duelEmission({ kind: "CHRONO", variant: 60 }).steps[0] as any, 2)).toEqual([]);
});
```

- [ ] **Step 2: Run** `cd server && PORT=3999 npx vitest run GameFunction/duelFormat.test.ts` — Expected: FAIL (module introuvable).
- [ ] **Step 3: Implement** `shared-types/duelMatch.ts` selon le bloc Interfaces (type de retour de `duelEmission` : `{ title: string; numberOfStep: number; steps: Record<string, unknown>[]; auto?: { wantedTags: string[]; excludedTags: string[] }; options?: object }`), puis l'export dans `index.ts`.
- [ ] **Step 4: Run** le test — Expected: PASS. `npm run typecheck` — Expected: aucun diagnostic.
- [ ] **Step 5: Commit** `feat(duel): contrat des duels (formats, émission, événements)`

---

### Task 2: Calcul Elo FIDE

**Files:**
- Create: `server/function/elo.ts`
- Test: `server/function/elo.test.ts`

**Interfaces:**
- Produces:
  - `const ELO_START = 1000`
  - `function kFactor(gamesPlayed: number): number` → 40 si `gamesPlayed < 30`, sinon 20
  - `type DuelScore = 1 | 0 | 0.5`
  - `function eloAfter(rating: number, opponent: number, score: DuelScore, gamesPlayed: number): number` — égalité (`0.5`) : renvoie `rating` inchangé (décision d'Arthur)

- [ ] **Step 1: Write the failing test**

```ts
it("victoire entre égaux, nouveaux joueurs : +20", () => expect(eloAfter(1000, 1000, 1, 0)).toBe(1020));
it("défaite entre égaux, joueur établi : −10", () => expect(eloAfter(1000, 1000, 0, 30)).toBe(990));
it("battre plus fort rapporte plus", () => expect(eloAfter(1000, 1400, 1, 0)).toBe(1036)); // 40 × (1 − 0,0909)
it("perdre contre plus faible coûte plus", () => expect(eloAfter(1400, 1000, 0, 30)).toBe(1382)); // 20 × (0 − 0,909)
it("égalité : +0", () => expect(eloAfter(1200, 1000, 0.5, 3)).toBe(1200));
it("K passe de 40 à 20 au 30e duel", () => { expect(kFactor(29)).toBe(40); expect(kFactor(30)).toBe(20); });
```

- [ ] **Step 2: Run** `PORT=3999 npx vitest run function/elo.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `elo.ts`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(duel): calcul Elo façon échecs (FIDE)`

---

### Task 3: Files d'attente

**Files:**
- Create: `server/GameFunction/matchQueue.ts`
- Test: `server/GameFunction/matchQueue.test.ts`

**Interfaces:**
- Consumes: `DuelFormat`, `duelFormatKey` (Task 1)
- Produces:
  - `interface QueueEntry { socketId: string; userId?: number; format: DuelFormat; ranked: boolean; since: number }`
  - `class MatchQueue`
    - `enqueue(entry: QueueEntry, opts?: { front?: boolean }): [QueueEntry, QueueEntry] | null` — retire le socket de toute file où il serait déjà, puis cherche dans la file `(ranked, format)` le premier entrant dont le `userId` diffère (ou absent des deux côtés) ; s'il le trouve, retire les deux et renvoie `[attendant, nouveau]`, sinon ajoute l'entrée (en tête si `front`) et renvoie `null`. Lève `Error("Connecte-toi pour jouer en classé.")` si `ranked` et pas de `userId`.
    - `removeSocket(socketId: string): boolean`
    - `size(): number`

- [ ] **Step 1: Write the failing test**

```ts
const e = (socketId: string, extra: Partial<QueueEntry> = {}): QueueEntry =>
  ({ socketId, format: { kind: "POINTS", variant: 20 }, ranked: false, since: 0, ...extra });

it("apparie deux joueurs du même format", () => {
  const q = new MatchQueue();
  expect(q.enqueue(e("a"))).toBeNull();
  expect(q.enqueue(e("b"))?.map((x) => x.socketId)).toEqual(["a", "b"]);
  expect(q.size()).toBe(0);
});
it("n'apparie pas des variantes ou des files différentes", () => {
  const q = new MatchQueue();
  q.enqueue(e("a"));
  expect(q.enqueue(e("b", { format: { kind: "POINTS", variant: 25 } }))).toBeNull();
  expect(q.enqueue(e("c", { ranked: true, userId: 3 }))).toBeNull();
  expect(q.size()).toBe(3);
});
it("même userId jamais apparié avec lui-même", () => {
  const q = new MatchQueue();
  q.enqueue(e("a", { ranked: true, userId: 7 }));
  expect(q.enqueue(e("b", { ranked: true, userId: 7 }))).toBeNull();
});
it("refuse un invité en classé", () => {
  expect(() => new MatchQueue().enqueue(e("a", { ranked: true }))).toThrow("Connecte-toi pour jouer en classé.");
});
it("front : le joueur remis en file passe en tête", () => {
  const q = new MatchQueue();
  q.enqueue(e("a", { userId: 1 }));
  q.enqueue(e("b", { userId: 1 })); // même compte : reste en file, derrière a
  q.removeSocket("a");
  q.enqueue(e("c", { userId: 2 }), { front: true });
  expect(q.enqueue(e("d", { userId: 3 }))?.[0].socketId).toBe("c");
});
it("removeSocket sort le joueur de la file", () => {
  const q = new MatchQueue();
  q.enqueue(e("a"));
  expect(q.removeSocket("a")).toBe(true);
  expect(q.enqueue(e("b"))).toBeNull();
});
it("se réinscrire change de file au lieu de doubler", () => {
  const q = new MatchQueue();
  q.enqueue(e("a"));
  q.enqueue(e("a", { format: { kind: "BR", variant: 3 } }));
  expect(q.size()).toBe(1);
});
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `MatchQueue` : `Map<string, QueueEntry[]>` indexée par `${ranked ? "classé" : "libre"}|${duelFormatKey(format)}`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(duel): files d'attente classée et libre`

---

### Task 4: Lobby et forfait d'un duel au hasard (logique pure)

**Files:**
- Create: `server/GameFunction/duelLobby.ts`
- Test: `server/GameFunction/duelLobby.test.ts`

**Interfaces:**
- Consumes: `DuelFormat`, `DUEL_READY_MS`, `DUEL_FORFEIT_MS`, `DuelRoomInfo` (Task 1)
- Produces:
  - `interface DuelSeat { socketId: string; userId?: number }`
  - `interface DuelLobbyHooks { startRules(): void; startGame(): void; expire(readySocketIds: string[], idleSocketIds: string[]): void; forfeit(loserName: string): void; changed(): void }`
  - `class DuelLobby` — `constructor(format: DuelFormat, ranked: boolean, seats: [DuelSeat, DuelSeat], hooks: DuelLobbyHooks, now: () => number = Date.now)`
    - `readonly format`, `readonly ranked`, `elo: Record<string, number>` (rempli par Task 5)
    - `isSeat(socketId: string, userId?: number): boolean` — vrai si le socket ou le compte (quand défini) correspond à un siège
    - `bindName(socketId: string, userId: number | undefined, name: string): void` — associe un siège au pseudo choisi à l'entrée
    - `openReady(): void` — vide les « prêts », lance le minuteur de 30 s (`readyEndsAt = now() + DUEL_READY_MS`), appelle `changed()`
    - `setReady(name: string): void` — ignoré hors fenêtre ; les deux prêts → coupe le minuteur, `readyEndsAt = null`, appelle `startRules()`
    - `rulesDone(name: string): void` — les deux ont fini ou passé → `startGame()` une seule fois ; filet : `startGame()` 90 s après `startRules()` si l'un ne répond jamais
    - `playerLeft(name: string, inGame: boolean): void` — en partie : minuteur de 30 s → `forfeit(name)` sauf si `playerBack` avant ; une fois un forfait déclaré, plus aucun autre
    - `playerBack(name: string): void` — annule le minuteur de forfait de ce joueur
    - `gameOver(): void` — annule les minuteurs de forfait (fin normale)
    - `toInfo(): DuelRoomInfo`
    - `dispose(): void` — coupe tous les minuteurs
  - À l'expiration des 30 s de « Prêt » : `expire(socketsPrêts, socketsPasPrêts)`.

- [ ] **Step 1: Write the failing test** (minuteurs : `vi.useFakeTimers()`)

```ts
const seats: [DuelSeat, DuelSeat] = [{ socketId: "s1", userId: 1 }, { socketId: "s2" }];
const make = () => { const hooks = { startRules: vi.fn(), startGame: vi.fn(), expire: vi.fn(), forfeit: vi.fn(), changed: vi.fn() };
  const lobby = new DuelLobby({ kind: "POINTS", variant: 20 }, true, seats, hooks);
  lobby.bindName("s1", 1, "Ana"); lobby.bindName("s2", undefined, "Bob"); return { lobby, hooks }; };

it("réserve le salon aux deux sièges", () => {
  const { lobby } = make();
  expect(lobby.isSeat("s1")).toBe(true);
  expect(lobby.isSeat("autre", 1)).toBe(true);   // même compte, autre onglet
  expect(lobby.isSeat("s3")).toBe(false);
  expect(lobby.isSeat("s3", 9)).toBe(false);
});
it("les deux prêts lancent les règles, puis la partie quand les deux ont fini", () => {
  const { lobby, hooks } = make(); lobby.openReady();
  lobby.setReady("Ana"); expect(hooks.startRules).not.toHaveBeenCalled();
  lobby.setReady("Bob"); expect(hooks.startRules).toHaveBeenCalledOnce();
  lobby.rulesDone("Ana"); expect(hooks.startGame).not.toHaveBeenCalled();
  lobby.rulesDone("Bob"); lobby.rulesDone("Bob"); expect(hooks.startGame).toHaveBeenCalledOnce();
});
it("30 s sans les deux prêts : expire avec les prêts d'un côté, les autres de l'autre", () => {
  const { lobby, hooks } = make(); lobby.openReady(); lobby.setReady("Ana");
  vi.advanceTimersByTime(30_000);
  expect(hooks.expire).toHaveBeenCalledWith(["s1"], ["s2"]);
});
it("absence de 30 s en partie : forfait", () => {
  const { lobby, hooks } = make(); lobby.playerLeft("Bob", true);
  vi.advanceTimersByTime(29_999); expect(hooks.forfeit).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1); expect(hooks.forfeit).toHaveBeenCalledWith("Bob");
});
it("retour avant 30 s : pas de forfait", () => {
  const { lobby, hooks } = make(); lobby.playerLeft("Bob", true);
  vi.advanceTimersByTime(20_000); lobby.playerBack("Bob");
  vi.advanceTimersByTime(20_000); expect(hooks.forfeit).not.toHaveBeenCalled();
});
it("double absence : un seul forfait, celui du premier parti", () => {
  const { lobby, hooks } = make(); lobby.playerLeft("Bob", true);
  vi.advanceTimersByTime(10_000); lobby.playerLeft("Ana", true);
  vi.advanceTimersByTime(60_000);
  expect(hooks.forfeit).toHaveBeenCalledOnce(); expect(hooks.forfeit).toHaveBeenCalledWith("Bob");
});
it("hors partie, partir ne déclenche pas de forfait", () => {
  const { lobby, hooks } = make(); lobby.playerLeft("Bob", false);
  vi.advanceTimersByTime(60_000); expect(hooks.forfeit).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `DuelLobby` (`setTimeout`/`clearTimeout`, aucun accès socket ni base).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(duel): lobby « Prêt » et forfait d'un duel au hasard`

---

### Task 5: Salons de duel côté serveur (création, entrée, Prêt, forfait, Thread)

**Files:**
- Modify: `server/Class/Room.ts` (champ `duel?: DuelLobby`, `getInfo()` ajoute `duel: this.duel?.toInfo() ?? null`)
- Modify: `server/Class/Thread/_Thread.ts` (`start(username, bySystem = false)`, `forfeit(loser)`), `server/Class/Thread/EmissionStepRunner.ts` (`onEmissionFinished`)
- Modify: `server/GameFunction/room.ts` (création serveur, entrée réservée, Prêt, rulesDone, déconnexion/reprise, refus de `rules:start`/`startGame` dans un duel au hasard)
- Create: `server/GameFunction/DuelFunction.ts` (branchement socket des files et du lobby), Modify: `server/index.ts` (l'appeler dans `io.on('connection')`)
- Test: `server/Class/Thread/_Thread.test.ts`, `server/GameFunction/room.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 3, 4 ; `getRatings` (Task 6) pour remplir `lobby.elo`
- Produces:
  - `Thread.start(username: string, bySystem?: boolean): Promise<void>` — `bySystem` saute le contrôle du créateur (lancement par le lobby de duel)
  - `Thread.forfeit(loserName: string): void` — si une partie tourne : `disposeGames()`, `room.eliminatePlayer(loserName, currentStep)`, puis `stepRunner.finishStep` avec le classement courant, gagnant en tête (`[{ name: gagnant, score: 1 }, { name: perdant, score: 0 }]`, `keepOrder: true`) ; sans effet sinon
  - `EmissionStepRunner.onEmissionFinished: ((stepRanking: { name: string; score: number }[]) => void) | null` — appelé juste après l'émission de `emission:finished`, avec le classement de la dernière étape
  - `room.ts` : `createDuelRoom(format: DuelFormat, ranked: boolean, seats: [DuelSeat, DuelSeat], io): Room` — salon public, `numberOfParticipantMax: 2`, sans présentateur ni arbitre, nom « Duel · <libellé> <variante> », émission `duelEmission(format)`, `creatorUserId`/`creatorSocketId` non définis (pas de chef) ; hooks du `DuelLobby` :
    - `startRules` → `io.to(room).emit(RULES_EVENTS.show, { host: <id tiré au hasard dans HOST_IDS> })`
    - `startGame` → `room.getThread().start("", true)`
    - `expire(prêts, autres)` → chaque socket « autre » reçoit `duel:expired { message: "Ton adversaire n'était pas prêt à temps." }` / `{ message: "Tu n'as pas confirmé à temps." }` selon le côté ; chaque socket prêt est remis en tête de file (`front: true`, même format et famille) et reçoit `duel:searching` ; puis le salon est supprimé
    - `forfeit(name)` → `room.getThread().forfeit(name)`
    - `changed` → `io.to(room).emit("infoRoom", room.getInfo())`
  - Ouverture du « Prêt » : à la création du salon, et à chaque `emission:finished` (revanche).
  - Après un `emission:finished` de duel, si un joueur quitte (`leaveRoom`) : l'autre reçoit `duel:expired { message: "Ton adversaire est parti." }` et le salon est supprimé.
  - `DuelFunction.ts` : `duel:search` (valide `sanitizeDuelFormat`, `ranked` booléen ; refus → `duel:searchError`), `duel:cancel`, `duel:ready`, `duel:rulesDone` (ignorés si le socket n'est pas joueur d'un salon de duel), `disconnect` → `removeSocket`. Une paire trouvée → `createDuelRoom`, puis `duel:matched { roomId }` aux deux sockets.

- [ ] **Step 1: Write the failing tests**
  - `_Thread.test.ts` : « un lancement système ignore le créateur » — salon sans créateur, `await thread.start("", true)` → `started === true`.
  - `_Thread.test.ts` : « forfait : le présent gagne même avec moins de points » — partie Points lancée, scores Ana 0 / Bob 5, `thread.forfeit("Bob")` → `emission:finished` émis avec `ranking[0].name === "Ana"`.
  - `_Thread.test.ts` : « onEmissionFinished reçoit le classement de l'étape » — fin d'une étape unique → callback appelé une fois avec le classement du moteur.
  - `room.test.ts` : « un salon de duel refuse un socket hors siège » — `createDuelRoom(…, [{socketId:"s1"},{socketId:"s2"}])`, `connect({ room_id, player: "Zoe" }, socket s3)` → `connexion { success: false, message: "Ce duel est réservé à ses deux joueurs." }`.
  - `room.test.ts` : « startGame et rules:start sont ignorés dans un duel au hasard » — `start(room_id, "Ana")` → `thread.started === false`.
- [ ] **Step 2: Run** `PORT=3999 npx vitest run Class/Thread/_Thread.test.ts GameFunction/room.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** Thread, EmissionStepRunner, Room puis `room.ts` :
  - `connect` : si `room.duel` et `!room.duel.isSeat(socket.id, socket.data.userId)` → refus ci-dessus ; sinon `joinRoom` sans mot de passe, puis `room.duel.bindName(...)`.
  - `disconnect`/`leave` : `room.duel?.playerLeft(nom, room.getThread().started)` ; `resumePlayer` : `room.duel?.playerBack(nom)`.
  - `thread.aloneError()` reste en place (deux joueurs, il passe).
- [ ] **Step 4: Implement** `DuelFunction.ts` et le branchement dans `index.ts`.
- [ ] **Step 5: Run** les tests ciblés puis `PORT=3999 npm test` et `npm run typecheck` — Expected: tout PASS.
- [ ] **Step 6: Commit** `feat(duel): salons de duel au hasard (file, Prêt, forfait)`

---

### Task 6: Elo enregistré, historique et résultat de fin de duel

**Files:**
- Create: `server/Collection/duelRating.ts` (`{ user_id: Number, kind: "POINTS"|"BR"|"CHRONO", elo: Number, games: Number, updatedAt: Date }`, index unique `{ user_id, kind }`, index `{ kind, elo: -1 }`)
- Create: `server/Collection/duelMatch.ts` (historique, auto-incrément `duel_match_id` comme `friendship.ts` : `kind`, `variant`, `players: [{ user_id, name, score, eloBefore, eloAfter }]`, `winner: Number|null` (user_id), `forfeit: Boolean`, `createdAt`)
- Create: `server/function/duelRatingManager.ts`
- Create: `server/function/duelOutcome.ts`
- Modify: `server/GameFunction/room.ts` (brancher `onEmissionFinished` des salons de duel)
- Test: `server/function/duelOutcome.test.ts`, `server/function/duelRatingManager.test.ts` (collections mockées par `vi.mock`, comme `questionAccess.test.ts`)

**Interfaces:**
- Consumes: `eloAfter`, `ELO_START` (Task 2) ; `DuelLobby`, `onEmissionFinished`, `forfeit` (Tasks 4–5)
- Produces:
  - `function duelOutcome(stepRanking: { name: string; score: number }[], forfeitLoser: string | null): { winner: string | null; loser: string | null }` — forfait : l'autre gagne ; sinon `winner = null` si les deux premiers scores sont égaux, sinon le premier
  - `getRatings(userIds: number[], kind: DuelKind): Promise<Map<number, { elo: number; games: number }>>` — absent = `{ elo: 1000, games: 0 }`
  - `recordRankedDuel(input: { kind: DuelKind; variant: number; players: [{ userId: number; name: string; score: number }, { userId: number; name: string; score: number }]; winnerUserId: number | null; forfeit: boolean }): Promise<Record<string, { before: number; after: number }>>` — lit les deux Elo, calcule avec `eloAfter` (score 1/0, ou 0,5 si `winnerUserId === null`), incrémente `games` des deux, enregistre la ligne d'historique, renvoie les variations par pseudo
  - Dans `room.ts`, pour un salon de duel : à `onEmissionFinished`, `duelOutcome(...)`, puis si `ranked` → `recordRankedDuel` ; dans tous les cas `io.to(room).emit("duel:result", DuelResult)` (`elo: {}` hors classé). Le forfait est mémorisé par le hook `forfeit` du lobby pour `duelOutcome`. `lobby.gameOver()` puis `lobby.openReady()` (revanche).
  - À la création d'un salon classé, `lobby.elo` est rempli par `getRatings` (clé = pseudo, au `bindName`).

- [ ] **Step 1: Write the failing tests**

```ts
// duelOutcome.test.ts
it("le premier gagne", () => expect(duelOutcome([{ name: "A", score: 7 }, { name: "B", score: 4 }], null)).toEqual({ winner: "A", loser: "B" }));
it("égalité", () => expect(duelOutcome([{ name: "A", score: 5 }, { name: "B", score: 5 }], null)).toEqual({ winner: null, loser: null }));
it("forfait : l'autre gagne, quel que soit le score", () => expect(duelOutcome([{ name: "A", score: 9 }, { name: "B", score: 0 }], "A")).toEqual({ winner: "B", loser: "A" }));
```

```ts
// duelRatingManager.test.ts (collections mockées)
it("deux nouveaux comptes : 1020 / 980, games = 1, historique écrit", async () => {
  const deltas = await recordRankedDuel({ kind: "POINTS", variant: 20, forfeit: false, winnerUserId: 1,
    players: [{ userId: 1, name: "Ana", score: 12 }, { userId: 2, name: "Bob", score: 8 }] });
  expect(deltas).toEqual({ Ana: { before: 1000, after: 1020 }, Bob: { before: 1000, after: 980 } });
  // + vérifier les upserts duelRating (games: 1) et la création duelMatch avec eloBefore/eloAfter
});
it("égalité : Elo inchangé mais games incrémenté", async () => { /* winnerUserId: null → before === after, games + 1 */ });
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** collections, `duelOutcome.ts`, `duelRatingManager.ts`, branchement dans `room.ts`.
- [ ] **Step 4: Run** `PORT=3999 npm test` + `npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(duel): Elo par mode et historique des duels classés`

---

### Task 7: API des classements

**Files:**
- Create: `server/routes/duelRoutes.ts` ; Modify: `server/routes/appRoutes.ts` (`routes.use("/duel", duelRoutes)`)
- Modify: `server/function/duelRatingManager.ts` (`leaderboard`)
- Modify: `shared-types/duelMatch.ts` (ajout des types de réponse)
- Test: `server/function/duelRatingManager.test.ts`

**Interfaces:**
- Produces:
  - `interface LeaderboardRow { rank: number; userId: number; username: string; avatar: AvatarConfig | null; elo: number; games: number }`
  - `interface Leaderboard { kind: DuelKind; rows: LeaderboardRow[]; me: LeaderboardRow | null }` — `me` seulement si le joueur connecté est classé (≥ 5 duels) hors du top 50
  - `leaderboard(kind: DuelKind, userId?: number): Promise<Leaderboard>` — joueurs à `games >= 5`, tri `elo` décroissant puis `games` décroissant, 50 lignes ; rang de `me` = 1 + nombre de joueurs éligibles à Elo strictement supérieur
  - `GET /duel/leaderboard/:kind` (public ; token optionnel pour `me`, `kind` validé, sinon 400 « Mode inconnu. »)
  - `GET /duel/ratings/me` (`token.verifyToken`) → `Record<DuelKind, { elo: number; games: number }>`

- [ ] **Step 1: Write the failing test** — « exclut les joueurs à moins de 5 duels », « ajoute `me` hors top 50 avec son rang », « `me` null si dans le top ».
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `leaderboard`, les deux routes (token optionnel : `userIdFromToken` de `utils/jwt` sur l'en-tête, comme le handshake socket).
- [ ] **Step 4: Run** `PORT=3999 npm test` + `npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(duel): API des classements Elo`

---

### Task 8: Page Jouer et page Duo (client)

**Files:**
- Modify: `client/src/routes.ts` (`playDuo: "/jouer/duo"`, `playDuel: (with: "hasard" | "ami") => \`/jouer/duo/duel/${with}\``, `leaderboard: "/jouer/classements"`)
- Modify: `client/src/PlayRoutes.tsx` (routes `/duo`, `/duo/duel/:with`, `/classements`)
- Modify: `client/src/pages/Game/HomeGame/GameHomePage.tsx` (trois cartes)
- Create: `client/src/component/PlayModes/PlayCrowd.tsx` (créatures Solo/Duo/Multi), `client/src/pages/Game/Duo/DuoPage.tsx`, `client/src/pages/Game/Duo/DuelSetup.tsx`, `client/src/pages/Game/Duo/Duo.css` (préfixe `duo`)

**Interfaces:**
- Consumes: `DUEL_VARIANTS`, `DUEL_KIND_LABEL`, `duelEmission`, `DUEL_EVENTS`, `DUEL_MATCH_EVENTS`, `DUEL_SUGGEST_FRIEND_MS` (Task 1) ; `GET /duel/ratings/me` (Task 7) ; `<Avatar config size>` ; `MODE_ART` ; `Segmented` de `CreateRoom`
- Produces:
  - `<PlayCrowd kind="solo" | "duo" | "multi" />` — configurations fixes (couleurs `AVATAR_COLORS`) :
    - solo : `{ color: 0 (Menthe), shape: 0 (rond), eyes: 1 (joyeux), mouth: 0, accessory: 0 }`
    - duo : `{ color: 5 (Lagon), shape: 1 (carré), eyes: 2, mouth: 1 }` et `{ color: 6 (Cerise), shape: 1 (carré), eyes: 3, mouth: 5 }`
    - multi : fond `Lagon rond`, `Menthe œuf`, `Cerise carré` ; devant `Citron patate` avec `accessory: 6` (nœud) et `Bonbon rond` sans accessoire ; liseré blanc entre créatures, pastille gris clair
  - `DuelSetup` (`:with` = `hasard` | `ami`) : trois cartes (`MODE_ART.Points`, `.BR`, `.Timer`) + `Segmented` de variante ; en `hasard`, un choix « Classé » (par défaut) / « Libre » pour un compte, « Libre » seul pour un invité avec le texte « Connecte-toi pour jouer en classé » ; bouton « Chercher un adversaire » → `socket.emit(DUEL_EVENTS.search, { format, ranked })`, écran de recherche (compteur, « Annuler » → `duel:cancel`, après 60 s le lien « Invite plutôt un ami » vers `playDuel("ami")` avec le même format en état de navigation) ; `duel:matched` → `navigate(ROUTES.room(roomId))` ; `duel:searchError`/`duel:expired` → `toast.error(message)`. En `ami`, bouton « Créer le duel » → `socket.emit("createRoom", { name: "Duel · …", isPrivate: false, creator: pseudo du compte ou "", password: "", withPresentator: false, withRef: false, numberOfParticipantMax: 2, emission: duelEmission(format) })`, puis navigation sur `roomCreated` comme `CreateRoom`.
  - `Escape` sur l'écran de recherche annule (à ajouter à l'aide `?`).

- [ ] **Step 1: Implement** routes et `PlayCrowd`, puis la page Jouer (Solo désactivée « Bientôt » ; Multi garde « Créer un salon » / « Rejoindre avec un code » et leurs `Kbd` `G S` / `G J`).
- [ ] **Step 2: Implement** `DuoPage` (carte Duel : deux boutons, Elo par mode pour un compte, lien « Classements » ; carte Masque-mot : `VisibilityOffOutlined`, « Bientôt »).
- [ ] **Step 3: Implement** `DuelSetup` (choix + recherche + duel avec un ami) et l'entrée `Échap` dans l'aide.
- [ ] **Step 4: Verify** `cd client && npx tsc -b && npm run lint` — Expected: aucune nouvelle erreur. Lancer serveur + client, ouvrir `/jouer`, `/jouer/duo`, chercher un duel Points 20 « Libre » depuis deux navigateurs (dont un en navigation privée) : les deux arrivent sur le même salon.
- [ ] **Step 5: Commit** `feat(client): page Jouer Solo/Duo/Multi, page Duo et recherche d'adversaire`

---

### Task 9: Lobby du duel, règles et fin de partie (client)

**Files:**
- Modify: `client/src/pages/Game/RoomPage/Room.tsx`, `client/src/pages/Game/RoomPage/Room.css`
- Modify: `client/src/component/Host/HostRules.tsx` (aucun changement d'API : on lui passe `isHost` et `onLaunch` adaptés)
- Modify: `client/src/component/FinalRanking/FinalRanking.tsx` (prop `duelResult?: DuelResult | null`)

**Interfaces:**
- Consumes: `infoRoom.duel: DuelRoomInfo | null`, `duel:result`, `duel:expired`, `DUEL_EVENTS.ready`, `DUEL_EVENTS.rulesDone` (Tasks 1, 5, 6)
- Produces:
  - Si `infoRoom.duel` : lobby « face à face » (deux cartes joueur, « VS », Elo de chacun ou « Invité »), compte à rebours jusqu'à `readyEndsAt`, bouton « Prêt ! » (`Entrée`) → `socket.emit(DUEL_EVENTS.ready)`, état « ✓ Prêt » / « En attente… ». Pas de bouton « Lancer la partie », pas de carte « Invite tes amis ».
  - `HostRules` reçoit `isHost={true}` et `onLaunch={() => socket.emit(DUEL_EVENTS.rulesDone)}` dans un duel au hasard (chacun peut passer de son côté).
  - `duel:expired` → `toast.info(message)` puis `navigate(ROUTES.playDuo)`.
  - `FinalRanking` : badge « Victoire par abandon » si `duelResult.forfeit` ; « +14 Elo » / « −9 Elo » / « ±0 Elo » sous chaque joueur présent dans `duelResult.elo`. `onContinue` ramène au lobby du duel (le « Prêt » s'y rouvre).
  - L'aide `?` : `Entrée` « Prêt (duel) ».

- [ ] **Step 1: Implement** l'écoute de `duel:result` et `duel:expired` dans `Room.tsx` (dans le même `useEffect` que `emission:finished`), et le passage de `duelResult` à `FinalRanking`.
- [ ] **Step 2: Implement** le lobby de duel et le branchement de `HostRules`.
- [ ] **Step 3: Verify** `npx tsc -b && npm run lint`. En local, deux navigateurs : duel au hasard → lobby, compte à rebours, un seul « Prêt » puis 30 s → le prêt revient en recherche, l'autre sur la page Duo avec le toast ; recommencer, les deux prêts → règles, chacun passe → partie ; fermer un onglet en pleine partie → « Victoire par abandon » chez l'autre au bout de 30 s ; en classé (deux comptes), « +20 Elo » / « −20 Elo » au premier duel.
- [ ] **Step 4: Commit** `feat(client): lobby « Prêt » du duel, abandon et variation d'Elo`

---

### Task 10: Page Classements et documentation

**Files:**
- Create: `client/src/pages/Game/Duo/Leaderboard.tsx` (styles dans `Duo.css`)
- Modify: `CLAUDE.md` (section « Duels » : module `duelMatch`, files, `DuelLobby`, Elo, routes), `docs/superpowers/idees/2026-12-03-prochaines-features.md` (chantier 4 : page Jouer et duels faits)

**Interfaces:**
- Consumes: `GET /duel/leaderboard/:kind` → `Leaderboard` (Task 7), `<PlayerAvatar>`/`<Avatar>`
- Produces: onglets Points / Battle Royale / Chrono (onglet actif dans `?mode=`), tableau rang / avatar / pseudo / Elo / duels, ligne `me` séparée en bas, état vide « Personne n'est encore classé : il faut 5 duels classés. »

- [ ] **Step 1: Implement** la page et le lien depuis la carte Duel.
- [ ] **Step 2: Verify** `npx tsc -b && npm run lint && npm run build` (client) ; `npm run build` (serveur). Ouvrir `/jouer/classements?mode=CHRONO`.
- [ ] **Step 3: Update** `CLAUDE.md` et le fichier d'idées.
- [ ] **Step 4: Commit** `feat(client): page des classements Elo` puis `docs: duels classés`
