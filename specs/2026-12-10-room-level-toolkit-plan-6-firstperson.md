# Room Level Toolkit Plan 6: firstPerson on room levels (#976, #973, #974, #977)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `examples/firstPerson` loads, queries and moves through its levels with the engine's
room level toolkit (`BGE.RoomLevels`, `RoomLevel` queries, `BGE.RoomBody`, `bge-rooms`) instead
of its own copies, with no change in gameplay beyond the behaviour differences listed below.

**Architecture:** The five level scripts keep their data. They now end with a firstPerson helper,
`shipLevel()` (`tools/ship-objects.js`), which turns the game keys into bge-rooms `properties()`
and `object()`s. `bge-rooms build` writes `src/levels/<id>.rooms.json`, and a Node test proves
the rebuilt rooms and game data match the old files. `ShipLevel` then loads with
`BGE.RoomLevels.fromFile()` and keeps only game data (title, tour, spawns, pickups, doors,
space and locked rooms). After that, one subsystem at a time moves onto the engine:
1. Shots and sight (`Gun`, `gunAimSight`, `DroneShot`, `Drone.watch`, `Rammer`): `raycast` and
   `hasLineOfSight`. Light zones: `BGE.roomLightZones`.
2. `Player`: a walking `RoomBody`.
3. `Drone`, `Rammer`: a flying `RoomBody`. `Heavy`: a walking `RoomBody`.

The game builds, validates and runs after every task.

**Tech Stack:** BrighterScript (bsc 1.0 alpha, bslint), Roku SceneGraph-free `roScreen` game,
Node 24 `node:test` for the level checks, `rokubot` and Carabiner for device runs.

Spec: `specs/2026-12-10-room-level-toolkit-design.md` §7 (firstPerson), §9 (testing and
performance). Roadmap: `specs/2026-12-10-room-level-toolkit-plan.md` (Plan 6). Engine guide:
`docs/room-levels.md`. Read `examples/firstPerson/src/source/Level/ShipLevel.bs`,
`Entities/Player.bs`, `Entities/Drone.bs`, `Entities/Heavy.bs`, `Entities/Rammer.bs`,
`Entities/Gun.bs` (the `fire()`, `onCreate()`, `updateAim()` and `gunAimSight()` parts) and
`Entities/DroneShot.bs` before starting.

## Global Constraints

- No single-line `if` (bslint `inline-if-style: never`, on in firstPerson's `bslint.json`).
- Real types, not `as object` / `as dynamic`. Options bags are cast to the engine's interfaces:
  `as BGE.RoomQueryOptions`, `as BGE.RoomBodyOptions`, `as BGE.RoomLevelLoadOptions`. No
  `invalid` in unions.
- Never use `??` in per-frame or per-object code. This plan uses none in BrightScript.
- `continue for` after an inner loop in the same loop body crashed on a device ("non-numeric
  array index"). Use an `if` block.
- `=` between two objects crashes at runtime. Compare ids or scalars. `invalid = x` is fine.
- bsc self-reference bug: a namespace function returning, or method param typed as, a class
  from the same file can corrupt types in that file. Nothing here returns a class declared in
  its own file. `RoomBody` and `RoomLevel` live in the engine.
- Imports: firstPerson files `import` the firstPerson files whose symbols they use. Engine
  symbols (`BGE.*`) come from the engine's own `src/source/**` that firstPerson's `bsconfig.json`
  compiles into the same `source` scope. That's how every firstPerson file works today, so add
  no engine imports.
- The example builds against this repo's engine source, not a released package.
  `bsconfig.json`'s `files` maps `../../../src/source/**` in. CLAUDE.md's "examples consume the
  engine via ROPM" holds for the package. Here, engine changes on this branch are picked up
  without a release, and `bge-rooms` runs as `node ../../tools/rooms/cli.mjs`: the engine isn't
  an npm dependency of the example, so `npx bge-rooms` wouldn't resolve.
- Per-frame queries reuse one `BGE.RoomQueryOptions` per entity (built once, `room` set before
  each call), and moves reuse the body's one `RoomSlideResult`. Nothing per frame allocates.
  `raycast()` allocates a hit, but only per shot fired.
- The arrays shared through query options and `blockedRooms` (`ShipLevel.isSpace`, `locked`,
  `closed`) are the ship's own, so an unlocked door counts at once. Never replace these arrays.
  Only change their entries.
- Doc comments (`'` with `@param` / `@return`) are for consumers. Rationale goes in short inline
  comments.
- `scripts/*.js` and the example's npm scripts must run on Windows. Use `node` with forward-slash
  relative paths and `&&` between commands. Tests normalise `\r\n` before comparing text.
- `npm run check` doesn't build or run examples. Each task validates and packages firstPerson and
  runs it on the Ultra (`.claude/rules/examples.md`: `check` doesn't run example code).
- Device runs go on the Ultra. Never write a device IP, hostname or password into a file, a commit
  or the PR. `rokubot sideload` and `npm run run-example` need the Bash sandbox off and
  `NO_PROXY='*' no_proxy='*'`. rokubot reads `.env` itself: don't read or source it. The Roku is
  shared: check `node node_modules/rokubot/dist/cli.js apps | grep ^dev` and that nobody else is
  using it before sideloading.
- Gameplay must not change except as listed under "Behaviour differences".
- Headings in `*.rooms.json` follow the format: radians in [0, 2π), 0 facing -z, clockwise from
  above (forward `(sin h, -cos h)`), as the importers, `BGE.SpawnPoint` and the editor use.
  firstPerson's yaw (`FirstPersonControls`, forward `(-sin y, -cos y)`) turns the other way:
  `shipLevel()` writes `heading = -yaw` normalised, `ShipLevel` reads `yaw = -heading`. The `tour`
  property stays in the game's own yaw degrees (it's game data, not a format heading).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and reference the
  issue in the subject: levels and tools `(#977)`, loading `(#976)`, queries `(#973)`, movement
  `(#974)`. Open the PR, don't merge it (the maintainer merges).

## Deviations from the roadmap

The roadmap's Plan 6 outline predates #996, #997, #1000 and #1005: pickups, the heavy and the
rammer, keycards and locked doors. It also predates two Plan 3 decisions. Where it no longer fits:

1. **A/B on the Ultra, not the Express.** The Express may not be free. The `level=3 tour=1
   perf=1` before (main) and after (branch) A/B runs on the Ultra (Task 0 and Task 7), and runs
   again on the Express only if it's free. On the tour the player is teleported, not walked
   (`Player.setTourPose()`), so the A/B measures the drones' flying moves and sight, the shots'
   rays, and the player's fall. Walking cost was compared in Plan 3's benchmark.
2. **Range-0 lights can't bite.** No firstPerson light has range 0: `shipLevel()` and
   `ShipLevel.checkLights()` both reject it. Of the `roomLightZones` differences, only the room
   centres apply. The engine also skips disabled lights, and none of the ship's lights are
   disabled.
3. **Locked doors join space rooms.**
   - The roadmap's `{passRooms: space}` / `{blockedRooms: space}` becomes `{passRooms: isSpace,
     blockedRooms: locked}` for rays and sight: space lets rays out, locked doors stop them.
   - `findRoomsNear` and bodies get `{blockedRooms: closed}`, where `closed` is space or locked:
     a new per-room array that `ShipLevel.unlock()` keeps in step.
   - Callers keep one options AA each and set `room` per call, rather than building
     `{room: m.room}` per call.
4. **Eye easing stays as it is.** The player's eye keeps easing towards feet + eye height while
   grounded and snapping while falling, reading `body.grounded`. That's the same behaviour as
   today with no extra state, so `result.stepHeight` goes unused.
5. **The heavy walks.** The roadmap puts `Drone` on a flying `RoomBody`. `Heavy` (added later,
   #997) extends `Drone` but is a floor vehicle, so it gets a walking `RoomBody`: gravity 0, so
   every drop is a step, `stepUp` its `stepHeight` (0.35 m) and height twice its radius. It
   overrides the body factory, placement and idle bob.
6. **The rammer's charge is one move.** `Rammer` (added later) stepped its charge itself and
   stopped at the first blocked step. It now makes one `moveAndSlide` (the engine splits it into
   radius steps), and a blocked result stops the charge. Its blast check uses
   `hasLineOfSight`.
7. **Game keys go through a firstPerson helper.** The level scripts don't call `object()` /
   `properties()` themselves. They end with `return shipLevel(lib, {...})`
   (`tools/ship-objects.js`), keeping their data as written. The helper emits the properties and
   objects and checks them, as `tools/build-levels.js` did. It resolves rooms at build time with
   `lib.buildRooms()`, which `makeLib()` returns (`tools/rooms/helpers.mjs:218-220`) but the
   guide doesn't document, so every drone and pickup names its room, as before.
8. **The drone's step cap stays.** The engine already splits a flyer's move into radius steps,
   but `Drone.act()` keeps capping a frame's move at its radius. That keeps a drone's speed after
   long frames (the alert, unseen drone moves every 0.1 s) exactly as now.
9. **The geometry test splits in two.** The roadmap's "rebuilt levels match the current files"
   is `tools/test/migration.test.mjs` (rooms and game data against the old `*.json`), deleted
   with those files in Task 6. A lasting `tools/test/levels.test.mjs` keeps each committed
   `*.rooms.json` equal to what its script builds. It runs from the example's `npm run validate`,
   which CI's examples build calls.
10. **Spawns and the exit are read directly** (a deviation from design §7, not the roadmap).
    `ShipLevel` reads the `spawn` and `exit` objects with `getObjects()` rather than
    `getSpawnPoints()` / `getExitAreas()`. The game doesn't use `BGE.SpawnPoints` or
    `BGE.SceneExits`: its exit is a room that ends the level once its drones are down, checked
    against `Player.room`.

## Behaviour differences, where they bite, and how they're checked

| Difference | Where it bites | Checked by |
| --- | --- | --- |
| Light zone centres: the engine averages a room's outline points, where firstPerson averaged its segments' starts (more points along split edges) | `Gun.roomZones`: the lit gun bake's zone per room (Medium and up) | Task 3 Step 1: a temporary `ZONES` print of old against engine zones on all five levels, recorded in the PR; a walk through doorways and stairs watching the gun's light |
| Spawn `heading` is stored in the format's convention (clockwise radians, `-yaw` normalised), not as the yaw | none in play: `ShipLevel` converts back, so the player starts facing as before; a spawn from Tiled or the editor now faces the same way in firstPerson | Task 1's migration test compares the start yaw after converting back; Task 2 Step 5's start screenshots match each level's usual opening view |
| Range-0 lights count in every room; disabled lights are skipped | none: no firstPerson light has range 0 or is disabled | `shipLevel()` and `ShipLevel.checkLights()` reject range 0 |
| Sight tolerance is `joinTolerance` (0.5 world units), where firstPerson allowed 1 | `Drone.watch()`, `Rammer` blast check, `gunAimSight()` | Task 3 Step 9 and Task 7: drones still see and shoot a player against a wall, aim assist still follows a drone hugging a wall, a rammer still blows up against a player at a wall |
| Corner-clip leak fixed: rays only leave through openings they head out through | `Gun.fire()`, `DroneShot.launch()`, `Drone.watch()`, `gunAimSight()` at doorway jambs | Task 3 Step 9 and Task 7: shots and sight through doorways at an angle (spots listed there); a shot that grazed a jamb and passed may now stop at it, which is right |
| Space rooms: firstPerson's trace returned the full distance, the engine's `passRooms` returns no hit | `Gun.fire()` (no tracer end, `GunHitKind.none`), `DroneShot` (no wall sparks) | same outcome by construction; Task 7: shots out of the command deck's windows and off the launch pad throw no sparks |
| Tight-corner slack is `joinTolerance` (0.5), where `Player.pushOutOfWalls` used 1 world unit | `Player` in door rooms and corners | Task 4 Step 6 and Task 7: scrape along door jambs and into corners; the player never sticks or passes a wall |
| A flyer's move is split into radius steps and slides along each axis, where the drone stopped and kept only its height | `Drone.act()` (strafing drones slide along walls), `Rammer` charge (slides a little before stopping) | Task 5 Step 7 and Task 7: drones strafe and never pass walls; rammers stop at walls; the A/B |
| A drone's `blockedRooms` is the inverse of its `moveRooms` | `Drone.onCreate()` | Task 5 Step 7: drones stay in their rooms (no drone follows the player down a corridor) |
| The heavy is a walker: its four radius points must be in rooms it may enter, and it slides along walls instead of stopping | `Heavy.drive()` | Task 5 Step 7: the hangar's heavy drives in, turns and fires; it doesn't climb onto crates or leave its rooms |
| Level scripts return game keys, which `bge-rooms build` rejects | `tools/levels/*.js` | Task 1: `shipLevel()` moves them to `properties()` and `object()`, and the migration test proves the data is unchanged |
| Flyers are also refused where a room above hangs down into their sphere over a sky room: the engine's `RoomBody.fitsFlying` checks sky rooms' tops, where the old `Drone.fits` didn't | `Drone.act()`, `Rammer` charge: only in a sky room (the hangar, the habitat's atrium) where a room over it reaches into the flyer's radius | Task 7: drones and rammers in the hangar and the atrium still move as before, and none flies into a room's underside |

---

### Task 0: Baseline on the Ultra (before any change)

The branch is fresh from `main`, so the working tree is `main`. Measure it before Task 1 changes
anything. No commit.

**Files:** none.

**Interfaces:** `perf=1` prints `PERF start <runid>` once, then every `perfEvery` (default 3)
seconds a line like `PERF fps 27 frameMs 36.5 | <stage> <ms>ms x<n> ... | med 35 p90 41 max 60
spikes 2/81 | run <runid>` (`src/source/engine/Game.bs:2581-2641`,
`src/source/engine/debug/PerfStats.bs:200-234`). The reactor's tour loop is 44.7 s.

- [ ] **Step 1: Check the Ultra is free**

Run: `node node_modules/rokubot/dist/cli.js apps | grep ^dev`
Expected: no dev channel, or one you sideloaded yourself. If someone else's dev channel is on it,
wait for the user to say the Ultra is free.

- [ ] **Step 2: Three baseline runs**

For each of `before-1`, `before-2` and `before-3` (Bash sandbox off):

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
NO_PROXY='*' no_proxy='*' npm run run-example -- firstPerson level=3 tour=1 perf=1 quality=3 splash=0 runid=before-1
```

Straight after it launches, stream the console into a file for 100 s: start
`node node_modules/rokubot/dist/cli.js console > /tmp/fp-ab-before-1.log` in the background and
stop it after 100 s.

Expected: the reactor loads and the tour walks its loop.

- [ ] **Step 3: Read the numbers**

```bash
sed -n '/PERF start before-1/,$p' /tmp/fp-ab-before-1.log | grep -a "PERF fps" | tail -n +3
```

(The console replays old lines on connect, so only lines after this run's `PERF start` count.
Lines end in `\r`, so don't anchor on `$`. `tail -n +3` drops two warm-up lines.)

For each run, write down the mean `fps`, `frameMs`, `med` and `p90`, and any entity or update
stage the lines show. Keep the three runs' numbers for the PR (Task 7).

---

### Task 1: Levels rebuilt with bge-rooms into `*.rooms.json`

**Files:**
- Create: `examples/firstPerson/tools/ship-objects.js`
- Create: `examples/firstPerson/tools/test/levels.test.mjs` (lasting)
- Create: `examples/firstPerson/tools/test/migration.test.mjs` (deleted in Task 6)
- Create (generated): `examples/firstPerson/src/levels/{ship,hangar,reactor,habitat,command}.rooms.json`
- Modify: `examples/firstPerson/tools/levels/{ship,hangar,reactor,habitat,command}.js`: header line and return
- Modify: `examples/firstPerson/package.json`: `levels` and `validate` scripts
- Modify: `examples/firstPerson/tools/prepare-level-textures.js:2-3,31-43`: read `*.rooms.json`
- Modify: `examples/firstPerson/CREDITS.md:23`
- Delete: `examples/firstPerson/tools/build-levels.js`. The scripts no longer return what it
  reads, and `bge-rooms` replaces it.

The game still reads the old `src/levels/<id>.json` after this task (Task 2 switches it).

**Interfaces:**
- Consumes:
  - `buildFromScript(file) -> Promise<{data, warnings}>` (`tools/rooms/build.mjs:46`). It calls
    the script's export with `makeLib()`'s whole object (`build.mjs:13-15`), and rejects keys
    outside `LEVEL_KEYS = ['unitsPerMetre', 'textures', 'defaults', 'properties']`
    (`build.mjs:11,19-23`).
  - `lib.object(type, fields)`, `lib.properties(fields)` and `lib.buildRooms(defaults) -> room[]`
    (`tools/rooms/helpers.mjs:207-220`): the rooms as they'll be written, pure.
  - `formatLevel(data) -> string` (`tools/rooms/format.mjs:17`).
  - `bge-rooms build <script> -o <out>` (`tools/rooms/main.mjs:98-148`) prints
    `<input>: <n> rooms, <m> objects -> <output>`. Texture paths from a level script are written
    as given, relative to the output file.
- Produces, used by Task 2:
  - `shipLevel(lib, level) -> {unitsPerMetre: 32, textures, defaults}` (CommonJS
    `module.exports = { shipLevel }`).
  - The `*.rooms.json` files, holding:
    - level `properties`: `title`, `objective`, `tour` (`[[x, z, yawDeg, seconds], ...]`: the
      game's own yaw degrees, not the format's heading);
    - one `spawn` object (`name: "start"`, `y` the start room's floor, `heading` in the format's
      convention: radians in [0, 2π), 0 facing -z, clockwise from above, so `-yaw` normalised);
    - one `exit` object (`room`);
    - an `ambient` object then `light` objects (properties `color`, `range`, `intensity`);
    - `drone` / `rammer` / `heavy` objects in the old order (`room` always set);
    - `pickup` objects (`room`, `y` the floor, properties `kind`, `color?`, `weapon?`);
    - `door` objects (`room`, properties `key`);
    - room properties `{space: true}` for space rooms.
  - Textures: `"<name>": "../textures/<file>.webp"`.

- [ ] **Step 1: Write the tests**

Create `examples/firstPerson/tools/test/levels.test.mjs`:

```js
// The level files ShipLevel reads (src/levels/<id>.rooms.json) are what bge-rooms builds from
// tools/levels/<id>.js: after editing a level script, rebuild them with `npm run levels`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFromScript } from '../../../../tools/rooms/build.mjs';
import { formatLevel } from '../../../../tools/rooms/format.mjs';

const EXAMPLE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEVELS_DIR = path.join(EXAMPLE_DIR, 'src', 'levels');
// campaignLevels() in src/source/Level/Campaign.bs
const LEVELS = ['ship', 'hangar', 'reactor', 'habitat', 'command'];

// a checkout with Windows line endings still matches
const readText = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

for (const id of LEVELS) {
  test(`src/levels/${id}.rooms.json is what tools/levels/${id}.js builds`, async () => {
    const { data, warnings } = await buildFromScript(path.join(EXAMPLE_DIR, 'tools', 'levels', `${id}.js`));
    assert.deepEqual(warnings, []);
    assert.equal(readText(path.join(LEVELS_DIR, `${id}.rooms.json`)), formatLevel(data));
  });
}
```

Create `examples/firstPerson/tools/test/migration.test.mjs`:

```js
// Plan 6 (#977): the rebuilt levels hold the same rooms and game data as the files the game read
// before (src/levels/<id>.json). Deleted with those files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXAMPLE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LEVELS_DIR = path.join(EXAMPLE_DIR, 'src', 'levels');
const LEVELS = ['ship', 'hangar', 'reactor', 'habitat', 'command'];
const ENEMIES = ['drone', 'rammer', 'heavy'];

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// A rebuilt room as the old file wrote it: no id, and "space" a room field, not a property.
function asOldRoom(room) {
  const { id: _id, properties, ...rest } = room;
  const out = { ...rest };
  if (properties && properties.space) {
    out.space = true;
  }
  return out;
}

// A yaw in degrees as [0, 360), to 6 places, so the start facing compares however it's written.
function yawDegrees(d) {
  return (Math.round((((d % 360) + 360) % 360) * 1e6) / 1e6) % 360;
}

// The old file's game keys, in the shape compared.
function oldGameData(old) {
  return {
    title: old.title,
    objective: old.objective,
    tour: old.tour,
    player: { x: old.player.x, z: old.player.z, heading: yawDegrees(old.player.heading) },
    exit: old.exit,
    ambient: old.ambient,
    lights: old.lights,
    drones: old.drones.map((d) => ({ type: d.type || 'drone', x: d.x, y: d.y, z: d.z, room: d.room })),
    pickups: old.pickups || [],
    doors: old.doors || []
  };
}

// The same game data read back from a rebuilt level's properties and objects.
function newGameData(level) {
  const ofType = (type) => level.objects.filter((o) => o.type === type);
  const spawn = ofType('spawn')[0];
  return {
    title: level.properties.title,
    objective: level.properties.objective,
    tour: level.properties.tour,
    // the format's heading is clockwise, FirstPersonControls' yaw counter-clockwise: yaw = -heading
    player: { x: spawn.x, z: spawn.z, heading: yawDegrees(-spawn.heading * 180 / Math.PI) },
    exit: ofType('exit')[0].room,
    ambient: ofType('ambient')[0].properties,
    lights: ofType('light').map((o) => ({ x: o.x, y: o.y, z: o.z, radius: o.properties.range, color: o.properties.color, intensity: o.properties.intensity })),
    drones: level.objects.filter((o) => ENEMIES.includes(o.type)).map((o) => ({ type: o.type, x: o.x, y: o.y, z: o.z, room: o.room })),
    pickups: ofType('pickup').map((o) => {
      const p = { type: o.properties.kind, x: o.x, y: o.y, z: o.z, room: o.room };
      if (o.properties.color) {
        p.color = o.properties.color;
      }
      if (o.properties.weapon) {
        p.weapon = o.properties.weapon;
      }
      return p;
    }),
    doors: ofType('door').map((o) => ({ room: o.room, key: o.properties.key }))
  };
}

for (const id of LEVELS) {
  const oldFile = path.join(LEVELS_DIR, `${id}.json`);
  const newFile = path.join(LEVELS_DIR, `${id}.rooms.json`);

  test(`${id}: the rooms match src/levels/${id}.json`, () => {
    const old = readJson(oldFile);
    const level = readJson(newFile);
    assert.equal(level.rooms.length, old.rooms.length);
    level.rooms.forEach((room, i) => {
      assert.deepStrictEqual(asOldRoom(room), old.rooms[i], `room ${i} (${room.name})`);
    });
    assert.deepStrictEqual(level.defaults, old.defaults);
    assert.equal(level.unitsPerMetre, old.unitsPerMetre);
    // the same files, now as paths relative to the level file
    const files = Object.fromEntries(Object.entries(level.textures).map(([name, p]) => [name, p.replace(/^\.\.\/textures\//, '').replace(/\.webp$/, '')]));
    assert.deepStrictEqual(files, old.textures);
  });

  test(`${id}: the game data matches src/levels/${id}.json`, () => {
    assert.deepStrictEqual(newGameData(readJson(newFile)), oldGameData(readJson(oldFile)));
  });
}
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd /Users/mpearce/development/personal/brighterscript-game-engine/examples/firstPerson && node --test "tools/test/*.test.mjs"`

Expected: FAIL, `# pass 0`, `# fail 15`. The `levels.test.mjs` cases fail with
`the level returned "title": return only unitsPerMetre, textures, defaults, properties, and put
game data in properties() or object()`. The migration cases fail with `ENOENT` for
`src/levels/<id>.rooms.json`.

- [ ] **Step 3: Write the helper**

Create `examples/firstPerson/tools/ship-objects.js`:

```js
// firstPerson's game data for a level script (tools/levels/<id>.js). A level script makes its
// rooms with the bge-rooms helpers, then ends with `return shipLevel(lib, {...})`. This turns
// the level's title, objective, tour, player start, exit, lights, drones, pickups and locked
// doors into bge-rooms properties and objects (what src/source/Level/ShipLevel.bs reads),
// checking them as it goes, and returns the level's unitsPerMetre, textures and defaults.
//
// All in metres, x east and z south; headings here are firstPerson's yaw in degrees
// (FirstPersonControls: 0 faces north, -z; 90 faces west, -x; counter-clockwise from above).
// - title, objective: shown as the level starts
// - tour: [[x, z, yaw, seconds], ...]: the tour=1 loop (seconds to get to each stop); a level
//   property in the game's own yaw degrees, written as is
// - player: {x, z, heading}: where the player starts, heading its yaw in degrees. Written as a
//   "spawn" object named "start" whose heading is in the room level format's convention
//   (radians in [0, 2π), 0 facing -z, clockwise from above: forward (sin h, -cos h)), so a
//   spawn from Tiled or the editor faces the same way: heading = -yaw, normalised
// - exit: the name of the room that ends the level once its drones are down
// - ambient: {color, intensity}; lights: [{x, y, z, radius, color, intensity}] (color "RRGGBB")
// - drones: [{x, y, z, room?, type?}]: type 'drone' (the default), 'rammer' or 'heavy'; y is the
//   height above the ship's base; room the room it keeps to (default the one holding it)
// - pickups: [{type, x, z, floor?, room?, color?, weapon?}]: type 'health', 'ammo', 'key'
//   (color 'red', 'blue' or 'yellow'), 'regen' (a regen station: stand it against a wall) or
//   'weapon' (weapon a gun's name); an 'ammo' with a weapon is a box of that gun's ammo. It sits
//   on the floor of the room holding (x, floor + 0.5, z) (floor default 0), or the named room's.
// - doors: [{room, key}]: door rooms that stay locked until the player has that keycard
// - textures: {name: file}: each src/textures/<file>.webp
// - defaults: the level's defaults (tile sizes)
'use strict';

// the guns' names (weaponDefs() in src/source/Entities/Weapons.bs), for checking pickups
const WEAPONS = ['pistol', 'shotgun', 'rifle', 'machinegun'];
const ENEMIES = ['drone', 'rammer', 'heavy'];
const PICKUPS = ['health', 'ammo', 'key', 'regen', 'weapon'];
const COLORS = ['red', 'blue', 'yellow'];

function shipLevel(lib, level) {
  const { object, properties } = lib;
  const defaults = level.defaults || {};
  // the rooms as they'll be written, to find the room holding a point
  const rooms = lib.buildRooms(defaults);
  const roomNames = new Set(rooms.map((r) => r.name));
  const isSpace = (r) => !!(r.properties && r.properties.space);
  // the room holding a point: of those whose bounds hold it between floor and ceiling, the
  // highest floor (never a space room)
  const roomAt = (x, y, z) => {
    let best;
    for (const r of rooms) {
      const xs = r.outline.map((p) => p[0]);
      const zs = r.outline.map((p) => p[1]);
      if (x > Math.min(...xs) && x < Math.max(...xs) && z > Math.min(...zs) && z < Math.max(...zs) && y > r.floor && y < r.ceiling && !isSpace(r)) {
        if (!best || r.floor > best.floor) {
          best = r;
        }
      }
    }
    return best;
  };

  properties({ title: level.title, objective: level.objective, tour: level.tour || [] });

  const start = roomAt(level.player.x, 1, level.player.z);
  if (!start) {
    throw new Error('the player starts in no room');
  }
  // the format's heading is clockwise, the yaw counter-clockwise: heading = -yaw, in [0, 2π)
  const TWO_PI = 2 * Math.PI;
  const heading = (((-level.player.heading * Math.PI / 180) % TWO_PI) + TWO_PI) % TWO_PI;
  object('spawn', { name: 'start', x: level.player.x, y: start.floor, z: level.player.z, heading });

  if (!roomNames.has(level.exit)) {
    throw new Error(`exit room ${level.exit} doesn't exist`);
  }
  object('exit', { room: level.exit });

  if (level.ambient) {
    object('ambient', { properties: { color: level.ambient.color, intensity: level.ambient.intensity } });
  }
  for (const l of level.lights || []) {
    // radius 0 would light every room alike (BGE.roomLightZones counts it everywhere)
    if (!(l.radius > 0)) {
      throw new Error(`light at ${l.x}, ${l.y}, ${l.z} needs a radius above 0`);
    }
    object('light', { x: l.x, y: l.y, z: l.z, properties: { color: l.color, range: l.radius, intensity: l.intensity } });
  }

  for (const d of level.drones || []) {
    const type = d.type || 'drone';
    if (!ENEMIES.includes(type)) {
      throw new Error(`drone type ${d.type} isn't drone, rammer or heavy`);
    }
    let room = d.room;
    if (room) {
      if (!roomNames.has(room)) {
        throw new Error(`drone room ${room} doesn't exist`);
      }
    } else {
      const r = roomAt(d.x, d.y, d.z);
      if (!r) {
        throw new Error(`drone at ${d.x}, ${d.y}, ${d.z} is in no room`);
      }
      room = r.name;
    }
    object(type, { x: d.x, y: d.y, z: d.z, room });
  }

  const pickups = level.pickups || [];
  pickups.forEach((p, i) => {
    if (!PICKUPS.includes(p.type)) {
      throw new Error(`pickup ${i} has unknown type ${p.type}`);
    }
    if (p.type === 'key' && !COLORS.includes(p.color)) {
      throw new Error(`key ${i} needs color red, blue or yellow`);
    }
    if ((p.type === 'weapon' || p.weapon) && !WEAPONS.includes(p.weapon)) {
      throw new Error(`pickup ${i} weapon ${p.weapon} isn't one of ${WEAPONS.join(', ')}`);
    }
    if (p.weapon && p.type !== 'weapon' && p.type !== 'ammo') {
      throw new Error(`pickup ${i} is a ${p.type}: only a weapon or ammo names a weapon`);
    }
    // the pistol's reserve is endless (Weapons.bs): a box of its ammo could never be taken
    if (p.type === 'ammo' && p.weapon === 'pistol') {
      throw new Error(`pickup ${i}: pistol ammo can't be picked up`);
    }
    const r = p.room ? rooms.find((q) => q.name === p.room) : roomAt(p.x, (p.floor ?? 0) + 0.5, p.z);
    if (!r) {
      throw new Error(`pickup ${i} at ${p.x}, ${p.z} is in no room`);
    }
    const props = { kind: p.type };
    if (p.color) {
      props.color = p.color;
    }
    if (p.weapon) {
      props.weapon = p.weapon;
    }
    object('pickup', { x: p.x, y: r.floor, z: p.z, room: r.name, properties: props });
  });

  for (const d of level.doors || []) {
    if (!roomNames.has(d.room)) {
      throw new Error(`door room ${d.room} doesn't exist`);
    }
    if (!COLORS.includes(d.key)) {
      throw new Error(`door ${d.room} needs key red, blue or yellow`);
    }
    if (!pickups.some((p) => p.type === 'key' && p.color === d.key)) {
      throw new Error(`no ${d.key} keycard for door ${d.room}`);
    }
    object('door', { room: d.room, properties: { key: d.key } });
  }

  const textures = {};
  for (const [name, file] of Object.entries(level.textures)) {
    textures[name] = `../textures/${file}.webp`;
  }
  return { unitsPerMetre: 32, textures, defaults };
}

module.exports = { shipLevel };
```

- [ ] **Step 4: Move the five level scripts onto it**

Make each edit with the Edit tool. The bodies don't change.

`examples/firstPerson/tools/levels/ship.js`:
- `module.exports = ({ room, area, stairs, poly }) => {` becomes:

  ```js
  const { shipLevel } = require('../ship-objects.js');

  module.exports = (lib) => {
    const { room, area, stairs, poly } = lib;
  ```

- `  return {` (line 141) becomes `  return shipLevel(lib, {`.
- The file's last two lines, `  };` and `};`, become `  });` and `};`.

`examples/firstPerson/tools/levels/hangar.js`: the same, with
`module.exports = ({ room, area, stairs }) => {` becoming:

```js
const { shipLevel } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, stairs } = lib;
```

and `  return {` (line 64) becoming `  return shipLevel(lib, {`, and the closing `  };` becoming `  });`.

`examples/firstPerson/tools/levels/reactor.js`: as hangar.js (`({ room, area, stairs })`, return
at line 64).

`examples/firstPerson/tools/levels/habitat.js`: `module.exports = ({ room, area }) => {` becomes:

```js
const { shipLevel } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area } = lib;
```

and `  return {` (line 68) becomes `  return shipLevel(lib, {`, and the closing `  };` becomes `  });`.

`examples/firstPerson/tools/levels/command.js`: as habitat.js (`({ room, area })`, return at line
64).

The `require` goes above each file's first line, under its leading comment block.

- [ ] **Step 5: Add the npm scripts and build the levels**

In `examples/firstPerson/package.json`, `"scripts"` becomes:

```json
    "scripts": {
        "build": "bsc",
        "clean": "rimraf build && rimraf out && rimraf test-build",
        "levels": "node ../../tools/rooms/cli.mjs build tools/levels/ship.js -o src/levels/ship.rooms.json && node ../../tools/rooms/cli.mjs build tools/levels/hangar.js -o src/levels/hangar.rooms.json && node ../../tools/rooms/cli.mjs build tools/levels/reactor.js -o src/levels/reactor.rooms.json && node ../../tools/rooms/cli.mjs build tools/levels/habitat.js -o src/levels/habitat.rooms.json && node ../../tools/rooms/cli.mjs build tools/levels/command.js -o src/levels/command.rooms.json",
        "package": "bsc && npx roku-deploy zip --dir ./build --out ./out/bge-firstPerson.zip",
        "test": "bsc --project bsconfig.test.json --create-package=false && node ../../scripts/run-tests-ci.js examples/firstPerson/test-build",
        "validate": "node --test \"tools/test/*.test.mjs\""
    },
```

Run: `cd /Users/mpearce/development/personal/brighterscript-game-engine/examples/firstPerson && npm run levels`

Expected, with no warnings:

```
tools/levels/ship.js: 47 rooms, 36 objects -> src/levels/ship.rooms.json
tools/levels/hangar.js: 32 rooms, 27 objects -> src/levels/hangar.rooms.json
tools/levels/reactor.js: 29 rooms, 26 objects -> src/levels/reactor.rooms.json
tools/levels/habitat.js: 30 rooms, 28 objects -> src/levels/habitat.rooms.json
tools/levels/command.js: 28 rooms, 30 objects -> src/levels/command.rooms.json
```

Then: `node ../../tools/rooms/cli.mjs check src/levels/ship.rooms.json src/levels/hangar.rooms.json src/levels/reactor.rooms.json src/levels/habitat.rooms.json src/levels/command.rooms.json`
Expected: five `<file>: ok` lines.

- [ ] **Step 6: Run the tests to see them pass**

Run: `npm run validate` (in `examples/firstPerson`)
Expected: `# pass 15`, `# fail 0`.

- [ ] **Step 7: Retire build-levels.js, and point the texture script at the new files**

Delete: `git rm examples/firstPerson/tools/build-levels.js`

In `examples/firstPerson/tools/prepare-level-textures.js`, replace lines 2-3:

```js
// Converts the Zortch textures the levels use (every src/levels/*.rooms.json "textures" map, each
// "../textures/<name>.webp") to src/textures/<name>.webp: 256 px for walls, 128 px for textures only used on floors and
```

(line 4 onwards, `// ceilings. One with no source...`, stays). Replace its level loop (lines 31-43):

```js
  for (const f of fs.readdirSync(LEVELS).filter((n) => n.endsWith('.rooms.json'))) {
    const level = JSON.parse(fs.readFileSync(path.join(LEVELS, f), 'utf8'));
    const names = level.textures || {};
    const onWall = new Set();
    for (const room of level.rooms) {
      if (room.wallTexture) onWall.add(room.wallTexture);
      for (const e of room.edges || []) {
        if (e.wallTexture) onWall.add(e.wallTexture);
      }
    }
    for (const [name, texturePath] of Object.entries(names)) {
      // a path relative to the level file: ../textures/<file>.webp
      const file = path.basename(texturePath, '.webp');
      files.set(file, (files.get(file) || false) || onWall.has(name));
    }
  }
```

In `examples/firstPerson/CREDITS.md`, replace line 23 (the `tools/build-levels.js, ...` row) with:

```markdown
| `tools/levels/*.js`, `tools/ship-objects.js`, `tools/test/*.test.mjs`, `tools/prepare-level-textures.js`, `src/levels/ship.rooms.json`, `hangar.rooms.json`, `reactor.rooms.json`, `habitat.rooms.json`, `command.rooms.json` (built by `bge-rooms` from `tools/levels/*.js`: `npm run levels`) | - | made for this repo | - |
```

(Line 22, the old `*.json` row, goes in Task 6 with those files.)

- [ ] **Step 8: The example still builds, validates and runs**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine/examples/firstPerson
npx bsc --validate --create-package=false
npm run package
```

Expected: bsc prints no diagnostics (only its `Validating project` / `Building` timing lines), and
`out/bge-firstPerson.zip` is written. Nothing the game reads has changed, so no device run is
needed for this task.

- [ ] **Step 9: Commit**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
git add examples/firstPerson/tools/ship-objects.js examples/firstPerson/tools/test examples/firstPerson/tools/levels examples/firstPerson/src/levels/*.rooms.json examples/firstPerson/package.json examples/firstPerson/tools/prepare-level-textures.js examples/firstPerson/CREDITS.md
git commit -m "firstPerson: levels built by bge-rooms into *.rooms.json, game keys as objects and properties (#977)

The level scripts end with shipLevel() (tools/ship-objects.js), which turns the player
start, exit, lights, drones, pickups, doors and tour into bge-rooms objects and
properties. A Node test proves the rebuilt rooms and game data match the old files;
tools/build-levels.js is gone.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(`git rm` already staged the deletion.)

---

### Task 2: ShipLevel loads with `BGE.RoomLevels`

**Files:**
- Modify: `examples/firstPerson/src/source/Level/ShipLevel.bs`. Replace lines 1-250 and 431-629.
  `roomLightZones` (252-297), `roomsNear` (299-335) and `traceShot` (337-429) stay as they are
  for now: they read `m.level.level`, which is the loaded level, shared.
- Modify: `examples/firstPerson/src/source/Scenes/MainScene.bs`: the level path, and the player's
  floor from the spawn.
- Modify: `examples/firstPerson/src/source/Level/Campaign.bs:7-8`: the comment.
- Modify: `examples/firstPerson/src/source/Entities/Player.bs:89`,
  `examples/firstPerson/src/source/Entities/Drone.bs:95`,
  `examples/firstPerson/src/source/Entities/LockedDoor.bs:53`: `ship.level.level` becomes
  `ship.roomLevel`.

**Interfaces:**
- Consumes, from the engine:
  - `BGE.RoomLevels.fromFile(path as string, options = {} as BGE.RoomLevelLoadOptions,
    errors = invalid as dynamic) as BGE.RoomLevel`
    (`src/source/engine/renderer/rooms/RoomLevels.bs:103`). It prints each problem itself and
    returns `invalid` on any.
  - `BGE.RoomLevelLoadOptions.wallTextureFit` (`RoomLevels.bs:12-20`).
  - On `BGE.RoomLevel`:
    - fields `unitsPerMetre` (`RoomLevel.bs:155`), `textures` (`:157`), `properties`
      (`:159`), `objects` (`:161`), `rooms`;
    - `getRoomProperties(r)` (`:327`), `getRoomName(r)` (`:307`), `getObjects(type)`
      (`:347`), `getLights()` (`:382`). `getLights()` returns lights in file order, so the
      ambient light first, as before.
  - `BGE.RoomLevelObject` (`RoomLevel.bs:81-93`): `id`, `type`, `name`, `position` (world
    units), `heading`, `room` (index, -1 when the file names none), `properties`.
  - `new BGE.DrawableRoomLevel(owner, rooms, textures, {level: level, ...})`
    (`src/source/engine/drawables/DrawableRoomLevel.bs:63-72`) shares the level
    (`setLevel()`, `:95`) and takes its `wallTextureFit`.
  - `BGE.RoomLevelData.isNumber(v)`.
- Produces, used by Tasks 3-5:
  - `ShipLevel.roomLevel as BGE.RoomLevel`.
  - `ShipLevel.closed as boolean[]` (space or locked, per room).
  - `ShipLevel.isSpace as boolean[]`, `ShipLevel.locked as boolean[]` (unchanged meaning).
  - `ShipPlayerStart.y` (world units, the start floor).
  - `ShipLevel.unlock(room)` also clears `closed[room]` unless it's space.

- [ ] **Step 1: Replace ShipLevel's top half (lines 1-250)**

Replace lines 1-250 of `ShipLevel.bs` (from the licence header through `roomNamed()`'s
`end function`) with:

```brighterscript
' BrighterScript Game Engine example project.
' Copyright (c) 2020-2026 Mark Pearce. Licensed under examples/LICENSE (not MIT):
' learn from it and reuse snippets freely, but don't publish this example, or a
' reskin of it, to the Roku Channel Store or any other game store.

import "../Entities/Weapons.bs"

' Where the player starts: world units (y the floor it starts on), heading its
' FirstPersonControls yaw in degrees (0 faces -z, 90 faces -x).
interface ShipPlayerStart
  x as float
  y as float
  z as float
  heading as float
end interface

' A drone's spawn point in world units, the room it keeps to (-1 when the file names none) and
' its kind: "drone", "rammer" or "heavy".
interface ShipDroneSpawn
  kind as string
  x as float
  y as float
  z as float
  room as integer
end interface

' One stop of a level's "tour": x, z (metres), heading (firstPerson's yaw in degrees, not the
' format's heading), seconds to get there from the last.
interface ShipTourStop
  x as float
  z as float
  heading as float
  seconds as float
end interface

' A pickup's spot in world units (y the floor it sits on), the room it's in, its kind ("health",
' "ammo", "key", "regen" or "weapon"), for a key its colour ("red", "blue" or "yellow"), and for a
' gun, or a box of ammo for one, the gun's weaponDefs() name ("" for an ammo crate for any gun).
interface ShipPickupSpot
  kind as string
  x as float
  y as float
  z as float
  room as integer
  color as string
  weapon as string
end interface

' A locked door: the door room that stays shut until the player brings the matching keycard.
interface ShipDoor
  room as integer
  color as string
end interface

' One level of the campaign: pkg:/levels/<id>.rooms.json, built by bge-rooms from
' tools/levels/<id>.js (`npm run levels`), loaded with BGE.RoomLevels.fromFile() (rooms,
' textures, lights) and drawn by a DrawableRoomLevel sharing it. The game's own data in the file
' (metres there, world units here):
' - level properties "title" and "objective" (shown as the level starts) and "tour"
'   ([[x, z, yawDeg, seconds], ...]: the tour=1 loop, seconds to get to each stop; firstPerson's
'   yaw degrees, not the format's heading)
' - a "spawn" object: the player start (heading in the format's convention, radians clockwise)
' - an "exit" object: its room ends the level once its drones are down
' - "light" and "ambient" objects: the lights (BGE.RoomLevel.getLights())
' - "drone", "rammer" and "heavy" objects: enemy spawns (y the height, room the room it keeps to)
' - "pickup" objects: properties kind ("health", "ammo", "key", "regen" or "weapon"), color (a
'   key's: "red", "blue" or "yellow") and weapon (a gun's weaponDefs() name: the gun, or with
'   kind "ammo" a box of its ammo); y is the floor it's on, room the room it's in
' - "door" objects: a door room (room) locked until the player has the keycard (properties key)
' A room whose properties say "space": true is open space outside the hull (no textures, so the
' skybox shows through it); game code shouldn't walk into one.
'
' Any problem in the file is printed and stops in the debugger; `ok` is false after one.
class ShipLevel

  ' World units per metre (the file's unitsPerMetre)
  metre = 32.0
  ' the rooms, drawn
  level as BGE.DrawableRoomLevel
  ' the loaded level: what shots, sight and movement ask
  roomLevel as BGE.RoomLevel
  playerStart as ShipPlayerStart
  droneSpawns = [] as ShipDroneSpawn[]
  pickups = [] as ShipPickupSpot[]
  doors = [] as ShipDoor[]
  ' per room: a locked door (unlock() opens it). Nothing walks, flies or shoots into one.
  locked = [] as boolean[]
  lights = [] as BGE.Light[]
  ' per room: open space outside the ship
  isSpace = [] as boolean[]
  ' per room: open space or a locked door, where nothing walks or flies (bodies' blockedRooms,
  ' findRoomsNear()'s blockedRooms); unlock() keeps it in step
  closed = [] as boolean[]
  roomNames = [] as string[]
  title = ""
  objective = ""
  ' the room that ends the level (-1 if none)
  exitRoom = -1
  tour = [] as ShipTourStop[]
  ok = false

  private colorPattern as roRegex = CreateObject("roRegex", "^[0-9A-Fa-f]{6}$", "")

  ' @param {BGE.GameEntity} owner the scene or entity the level drawable belongs to
  ' @param {BGE.WallTextureFitOptions} fit how wall textures fit
  ' @param {string} path the level file, e.g. pkg:/levels/ship.rooms.json
  sub new(owner as BGE.GameEntity, fit as BGE.WallTextureFitOptions, path as string)
    ' fromFile() prints the file's own problems
    level = BGE.RoomLevels.fromFile(path, {wallTextureFit: fit} as BGE.RoomLevelLoadOptions)
    if invalid = level
      ' bad level data is a bug: break into the debugger (ignored outside a dev channel)
      stop
      return
    end if
    m.roomLevel = level
    m.metre = level.unitsPerMetre
    errors = [] as string[]
    for r = 0 to level.rooms.count() - 1
      roomProperties = level.getRoomProperties(r)
      space = false
      if roomProperties.doesExist("space")
        ' a string or number compared with true is a Type Mismatch, so check the type first
        if type(roomProperties.space) = "Boolean" or type(roomProperties.space) = "roBoolean"
          space = roomProperties.space
        else
          errors.push("room " + level.getRoomName(r) + ": space must be true or false")
        end if
      end if
      m.isSpace.push(space)
      m.locked.push(false)
      m.closed.push(space)
      m.roomNames.push(level.getRoomName(r))
    end for
    m.lights = level.getLights()
    m.readGameData(errors)
    if errors.count() > 0
      for each message in errors
        print "[ShipLevel] "; path; ": "; message
      end for
      stop
      return
    end if
    m.level = new BGE.DrawableRoomLevel(owner, level.rooms, level.textures, {isShaded: true, level: level})
    m.ok = true
  end sub

  ' Lets go of the level and its textures (a restart builds the next one straight after).
  ' Nothing may use this ship once released.
  sub release()
    m.level = invalid
    m.roomLevel = invalid
    m.lights = [] as BGE.Light[]
    m.ok = false
  end sub

  ' Opens a locked door room: from now on it's walked, flown and shot through like any other.
  '
  ' @param {integer} room
  sub unlock(room as integer)
    if room >= 0 and room < m.locked.count()
      m.locked[room] = false
      m.closed[room] = m.isSpace[room]
    end if
  end sub
```

- [ ] **Step 2: Replace ShipLevel's bottom half (old lines 431-629)**

Replace everything from `' Reads title, objective, exit, tour, player, drones, pickups, doors,
lights and ambient...` (old line 431) to the end of the file with:

```brighterscript
  ' Reads the title, objective, tour, player start, exit, enemies, pickups and doors, and checks
  ' the lights, adding an error per problem.
  private sub readGameData(errors as string[])
    level = m.roomLevel
    levelProperties = level.properties
    m.title = m.stringOf(levelProperties.title)
    m.objective = m.stringOf(levelProperties.objective)
    tourData = levelProperties.tour
    if type(tourData) = "roArray"
      for each tourStop in tourData
        if type(tourStop) = "roArray" and tourStop.count() = 4 and BGE.RoomLevelData.isNumber(tourStop[0]) and BGE.RoomLevelData.isNumber(tourStop[1]) and BGE.RoomLevelData.isNumber(tourStop[2]) and BGE.RoomLevelData.isNumber(tourStop[3])
          m.tour.push({x: tourStop[0] * 1.0, z: tourStop[1] * 1.0, heading: tourStop[2] * 1.0, seconds: tourStop[3] * 1.0})
        else
          errors.push("each tour stop must be [x, z, heading, seconds]")
          exit for
        end if
      end for
    else if levelProperties.doesExist("tour")
      errors.push("tour must be an array")
    end if

    spawns = level.getObjects("spawn")
    if spawns.count() = 0
      errors.push("needs a spawn object (the player start)")
    else
      spawn = spawns[0]
      ' the format's heading turns clockwise, FirstPersonControls' yaw counter-clockwise
      m.playerStart = {x: spawn.position.x, y: spawn.position.y, z: spawn.position.z, heading: -spawn.heading * 180 / BGE.Math.PI}
    end if

    exits = level.getObjects("exit")
    if exits.count() > 0
      m.exitRoom = exits[0].room
      if m.exitRoom < 0
        errors.push("the exit object needs a room")
      end if
    end if

    ' every kind in one pass, so spawn indices (drone=<i>) keep the file's order
    for each obj in level.objects
      if obj.type = "drone" or obj.type = "rammer" or obj.type = "heavy"
        m.droneSpawns.push({kind: obj.type, x: obj.position.x, y: obj.position.y, z: obj.position.z, room: obj.room})
      end if
    end for

    m.readPickups(errors)
    m.checkLights(errors)
  end sub

  ' Reads the "pickup" and "door" objects, adding an error per problem.
  private sub readPickups(errors as string[])
    kinds = {health: true, ammo: true, key: true, regen: true, weapon: true}
    colors = {red: true, blue: true, yellow: true}
    ' a gun's name: whether a box of its ammo can be picked up (not the pistol's endless reserve)
    weapons = {}
    for each def in weaponDefs()
      weapons[def.name] = def.reserve >= 0
    end for
    for each obj in m.roomLevel.getObjects("pickup")
      label = "pickup " + obj.id.toStr()
      props = obj.properties
      kind = LCase(m.stringOf(props.kind))
      color = LCase(m.stringOf(props.color))
      weapon = LCase(m.stringOf(props.weapon))
      if not kinds.doesExist(kind)
        errors.push(label + ": kind must be health, ammo, key, regen or weapon")
      else if kind = "key" and not colors.doesExist(color)
        errors.push(label + ": a key's color must be red, blue or yellow")
      else if kind = "weapon" and not weapons.doesExist(weapon)
        errors.push(label + ": unknown weapon " + FormatJson(props.weapon))
      else if kind = "ammo" and weapon <> "" and not weapons.doesExist(weapon)
        errors.push(label + ": unknown weapon " + FormatJson(props.weapon))
      else if kind = "ammo" and weapon <> "" and not weapons[weapon]
        errors.push(label + ": " + weapon + " ammo can't be picked up (its reserve is endless)")
      else if weapon <> "" and kind <> "weapon" and kind <> "ammo"
        errors.push(label + ": only a weapon or ammo names a weapon")
      else if obj.room < 0
        errors.push(label + ": needs a room")
      else
        m.pickups.push({kind: kind, x: obj.position.x, y: obj.position.y, z: obj.position.z, room: obj.room, color: color, weapon: weapon})
      end if
    end for
    for each obj in m.roomLevel.getObjects("door")
      label = "door " + obj.id.toStr()
      color = LCase(m.stringOf(obj.properties.key))
      if obj.room < 0
        errors.push(label + ": needs a room")
      else if not colors.doesExist(color)
        errors.push(label + ": key must be red, blue or yellow")
      else
        m.doors.push({room: obj.room, color: color})
        m.locked[obj.room] = true
        m.closed[obj.room] = true
      end if
    end for
  end sub

  ' Adds an error per light without a range above 0, an intensity and a "RRGGBB" color, and per
  ' ambient without an intensity and a color (getLights() would quietly fill them in).
  private sub checkLights(errors as string[])
    for each obj in m.roomLevel.objects
      if obj.type = "light" or obj.type = "ambient"
        props = obj.properties
        good = BGE.RoomLevelData.isNumber(props.intensity) and m.isColor(props.color)
        if good and obj.type = "light"
          ' range 0 would light every room alike (BGE.roomLightZones() counts it everywhere)
          good = BGE.RoomLevelData.isNumber(props.range)
          if good
            good = props.range > 0
          end if
        end if
        if not good
          errors.push(obj.type + " " + obj.id.toStr() + ": needs intensity, color ""RRGGBB"" and (a light) a range above 0")
        end if
      end if
    end for
  end sub

  ' value if it's a string, else ""
  private function stringOf(value as dynamic) as string
    if type(value) = "String" or type(value) = "roString"
      return value
    end if
    return ""
  end function

  ' Whether value is a "RRGGBB" string.
  private function isColor(value as dynamic) as boolean
    if type(value) <> "String" and type(value) <> "roString"
      return false
    end if
    return m.colorPattern.IsMatch(value)
  end function

end class
```

- [ ] **Step 3: MainScene, Campaign and the three `ship.level.level` reads**

In `examples/firstPerson/src/source/Scenes/MainScene.bs`:
- `    m.ship = new ShipLevel(m, fit, "pkg:/levels/" + levels[m.levelIndex] + ".json")` becomes
  `    m.ship = new ShipLevel(m, fit, "pkg:/levels/" + levels[m.levelIndex] + ".rooms.json")`.
- In `onCreate()`, the line after `heading = start.heading`, `    m.floorY = 0`, becomes
  `    m.floorY = start.y`, and an `at=` keeps meaning floor 0 unless it gives one: straight after
  `    if at <> ""` add `      m.floorY = 0`. (`at=x,z[,heading[,floor[,pitch]]]`, metres and
  degrees: `MainScene.bs:200-216`.)

In `examples/firstPerson/src/source/Level/Campaign.bs`, the comment above `campaignLevels()`
(lines 7-8):

```brighterscript
' The campaign's levels in order: each pkg:/levels/<id>.rooms.json, built by bge-rooms from
' tools/levels/<id>.js (`npm run levels`; edit those, not the JSON).
```

In `Player.bs:89`, `    m.level = start.ship.level.level` becomes
`    m.level = start.ship.roomLevel`. In `Drone.bs:95`, `    m.level = setup.ship.level.level`
becomes `    m.level = setup.ship.roomLevel`. In `LockedDoor.bs:53`,
`    level = setup.ship.level.level` becomes `    level = setup.ship.roomLevel`.

- [ ] **Step 4: Validate and package**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine/examples/firstPerson
npx bsc --validate --create-package=false
npm run package
npm run validate
```

Expected: no bsc diagnostics; the zip is written; `# pass 15`.

- [ ] **Step 5: Run every level on the Ultra**

Bash sandbox off, Ultra free (Task 0 Step 1). Do this for `level=1` through `level=5`:

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
NO_PROXY='*' no_proxy='*' npm run run-example -- firstPerson level=1 splash=0 where=1
node node_modules/rokubot/dist/cli.js debugger-state
node node_modules/rokubot/dist/cli.js screenshot --scale 0.5
```

Expected for each level:
- `debugger-state` is not paused. A `[ShipLevel]` or `[BGE.RoomLevels]` line plus a stop means
  the file or its data is wrong.
- The screenshot shows the level's start room, textured, with the title and objective.
- The console's `where=1` lines name the start room (ship: `airlock`, hangar: `docking tube`).
- On the hangar (`level=2`) the gantry door's red slab shows, and walking up to it says
  `RED KEYCARD NEEDED`.

To walk, hold `up` with `--action keydown` / `keyup`.

- [ ] **Step 6: Commit**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
git add examples/firstPerson/src/source/Level/ShipLevel.bs examples/firstPerson/src/source/Level/Campaign.bs examples/firstPerson/src/source/Scenes/MainScene.bs examples/firstPerson/src/source/Entities/Player.bs examples/firstPerson/src/source/Entities/Drone.bs examples/firstPerson/src/source/Entities/LockedDoor.bs
git commit -m "firstPerson: ShipLevel loads *.rooms.json with BGE.RoomLevels, game data from objects and properties (#976)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Shots, sight and light zones on the level's queries

**Files:**
- Modify: `examples/firstPerson/src/source/Entities/Gun.bs`: `GunSight` (61-64), the class
  comment (88-92), fields (`roomZones` comment at 139, new `shotQuery`), `onCreate()` (207-237),
  `updateAim()` (438), `fire()` (802), `gunAimSight()` (1054-1073)
- Modify: `examples/firstPerson/src/source/Entities/DroneShot.bs`: class comment (21-25),
  fields, `onCreate()`, `launch()` (88-104)
- Modify: `examples/firstPerson/src/source/Entities/Drone.bs`: class comment (30-37), fields,
  `onCreate()`, `watch()` (349-380)
- Modify: `examples/firstPerson/src/source/Entities/Rammer.bs`: the blast check (66-72)
- Modify: `examples/firstPerson/src/source/Level/ShipLevel.bs`: delete `roomLightZones()` and
  `traceShot()`

**Interfaces:**
- Consumes, from the engine:
  - `RoomLevel.raycast(origin as BGE.Math.Vector, direction as BGE.Math.Vector,
    maxDistance as float, options = {} as BGE.RoomQueryOptions) as BGE.RoomRaycastHit`
    (`src/source/engine/renderer/rooms/RoomLevel.bs:442`). It returns `invalid` when nothing is
    hit within `maxDistance`, or when the ray leaves through a `passRooms` room. The direction
    needn't be unit length.
  - `RoomLevel.hasLineOfSight(from, target, options) as boolean` (`RoomLevel.bs:473`). True when
    nothing is nearer than `distance - joinTolerance`. From outside every room it's false
    unless the points are within `joinTolerance`.
  - `BGE.RoomQueryOptions` (`RoomQueries.bs:29`): `room`, `passRooms`, `blockedRooms`.
  - `BGE.RoomRaycastHit.distance` (`RoomQueries.bs:13`).
  - `BGE.roomLightZones(level as BGE.RoomLevel, lights as BGE.Light[], height as float) as
    integer[]` (`src/source/engine/renderer/lighting/RoomLightZones.bs:17`).
  - From Task 2: `ShipLevel.roomLevel`, `isSpace`, `locked`, `lights`.
- Produces:
  - `GunSight` becomes `{level as BGE.RoomLevel, query as BGE.RoomQueryOptions}`.
  - On `Drone`, for Task 5 and `Rammer`: `protected query as BGE.RoomQueryOptions` and
    `protected sightPoint as BGE.Math.Vector`.
  - `ShipLevel` no longer has `traceShot()` or `roomLightZones()`.

- [ ] **Step 1: Diff the light zones (temporary code, not committed)**

`ShipLevel.roomLightZones()` still exists. In `Gun.bs` `onCreate()`, replace:

```brighterscript
    if m.lit
      m.roomZones = m.ship.roomLightZones(1.6 * u)
    end if
```

with this temporary version:

```brighterscript
    if m.lit
      m.roomZones = m.ship.roomLightZones(1.6 * u)
      ' TEMPORARY (Plan 6 Task 3 Step 1): the old light zones against the engine's
      engineZones = BGE.roomLightZones(m.ship.roomLevel, m.ship.lights, 1.6 * u)
      changed = 0
      for r = 0 to m.roomZones.count() - 1
        if m.roomZones[r] <> engineZones[r]
          changed++
          print "ZONES room "; m.ship.roomLevel.getRoomName(r); ": "; m.roomZones[r]; " -> "; engineZones[r]
        end if
      end for
      print "ZONES "; m.ship.title; ": "; changed; " of "; m.roomZones.count(); " rooms changed"
    end if
```

Run each level on the Ultra (`quality=3`, so the gun is lit) and read the `ZONES` lines:

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
NO_PROXY='*' no_proxy='*' npm run run-example -- firstPerson level=1 quality=3 splash=0
```

Stream `node node_modules/rokubot/dist/cli.js console` for ~10 s after each launch, and
`grep -a ZONES`. Do this for `level=1` to `level=5`.

Expected: one `ZONES <TITLE>: <n> of <rooms> rooms changed` line per level. Rooms that change
are mostly door rooms and stair steps between two lights. Copy every `ZONES` line into the PR
notes (Task 7). A room that changes takes another nearby light. That's the engine's rule now,
so accept it. Only stop if a room picks a light in a different part of the ship: then the
lights in that level script need a look. Remove the temporary block once all five are recorded
(Step 3 replaces it).

- [ ] **Step 2: Gun: its sight context and shot query**

In `Gun.bs`, replace `GunSight` (lines 61-64):

```brighterscript
' The gun's line-of-sight context for BGE.AimAssist: the level, and the query (its room set to the
' eye's each frame by updateAim()).
interface GunSight extends roAssociativeArray
  level as BGE.RoomLevel
  query as BGE.RoomQueryOptions
end interface
```

In the class comment (lines 88-92), replace `(ShipLevel.traceShot())` with
`(BGE.RoomLevel.raycast(): open space lets a shot out, a locked door stops it)`.

Replace the `roomZones` field and its comment (lines 139-140):

```brighterscript
  ' lit: per room, its light zone (BGE.roomLightZones())
  private roomZones = [] as integer[]
  ' shots' rays: out through open space, stopped by locked doors (the ship's own arrays, so an
  ' unlocked door lets them through); `room` is set before each shot
  private shotQuery as BGE.RoomQueryOptions
```

- [ ] **Step 3: Gun.onCreate**

Replace:

```brighterscript
    if setup.aimAssist
      m.sight = {ship: m.ship, room: m.room} as GunSight
```

with:

```brighterscript
    m.shotQuery = {room: m.room, passRooms: m.ship.isSpace, blockedRooms: m.ship.locked} as BGE.RoomQueryOptions
    if setup.aimAssist
      m.sight = {level: m.ship.roomLevel, query: {room: m.room, passRooms: m.ship.isSpace, blockedRooms: m.ship.locked} as BGE.RoomQueryOptions} as GunSight
```

Replace the light zone block (the temporary one from Step 1, or the original) with:

```brighterscript
    if m.lit
      m.roomZones = BGE.roomLightZones(m.ship.roomLevel, m.ship.lights, 1.6 * u)
    end if
```

- [ ] **Step 4: Gun.updateAim and Gun.fire**

In `updateAim()`, `    m.sight.room = m.room` becomes `    m.sight.query.room = m.room`.

In `fire()`, replace:

```brighterscript
      best = m.ship.traceShot(m.room, eye.x, eye.y, eye.z, dx, dy, dz, m.range)
```

with:

```brighterscript
      m.shotQuery.room = m.room
      wall = m.ship.roomLevel.raycast(eye, direction, m.range, m.shotQuery)
      ' no wall within range (or out into open space): the full range, as a miss
      best = m.range
      if invalid <> wall
        best = wall.distance
      end if
```

`direction` is already a unit vector, and `dx`, `dy`, `dz` stay its components for
`nearestTarget()`. The `else if best >= m.range` line after it still marks a miss.

- [ ] **Step 5: gunAimSight**

Replace `gunAimSight()` and its comment (lines 1054-1073) with:

```brighterscript
' BGE.AimAssist's line of sight for the gun: a drone counts as seen when no wall, floor or
' ceiling is nearer than its centre (BGE.RoomLevel.hasLineOfSight(), the walk a shot takes; a
' centre within the level's joinTolerance of a wall still counts).
'
' @param {BGE.Math.Vector} eye
' @param {BGE.Math.Vector} aimPoint
' @param {BGE.AimCandidate} candidate
' @param {GunSight} sight
' @return {boolean}
function gunAimSight(eye as BGE.Math.Vector, aimPoint as BGE.Math.Vector, candidate as BGE.AimCandidate, sight as GunSight) as boolean
  dx = aimPoint.x - eye.x
  dy = aimPoint.y - eye.y
  dz = aimPoint.z - eye.z
  if dx * dx + dy * dy + dz * dz < 1
    return true
  end if
  return sight.level.hasLineOfSight(eye, aimPoint, sight.query)
end function
```

- [ ] **Step 6: DroneShot**

In `DroneShot.bs`, in the class comment (line 24), replace
`once, at launch, with ShipLevel.traceShot())` with
`once, at launch, with BGE.RoomLevel.raycast())`.

Add these fields after `  private player as Player`:

```brighterscript
  private level as BGE.RoomLevel
  ' rays out through open space, stopped by locked doors; room set per launch
  private query as BGE.RoomQueryOptions
  ' the launch direction, for the ray
  private direction as BGE.Math.Vector
```

In `onCreate()`, after `    m.player = setup.player`, add:

```brighterscript
    m.level = setup.ship.roomLevel
    m.query = {room: -1, passRooms: setup.ship.isSpace, blockedRooms: setup.ship.locked} as BGE.RoomQueryOptions
    m.direction = BGE.Math.VectorOps.create()
```

In `launch()`, replace:

```brighterscript
    m.travelLeft = m.ship.traceShot(room, x, y, z, dx, dy, dz, m.range)
    ' traceShot gives the range back when nothing was in the way
    m.endsAtWall = m.travelLeft < m.range
```

with:

```brighterscript
    m.direction.x = dx
    m.direction.y = dy
    m.direction.z = dz
    m.query.room = room
    wall = m.level.raycast(m.position, m.direction, m.range, m.query)
    ' nothing in range (or out into open space): it flies its whole range and fades
    m.travelLeft = m.range
    m.endsAtWall = false
    if invalid <> wall
      m.travelLeft = wall.distance
      m.endsAtWall = true
    end if
```

(`m.position` was set to `x, y, z` at the top of `launch()`.)

- [ ] **Step 7: Drone sight**

In `Drone.bs`, in the class comment (lines 32-33), replace
`(a ShipLevel.traceShot() from it to the eye, a few times a second)` with
`(BGE.RoomLevel.hasLineOfSight() from it to the eye, a few times a second)`.

After `  protected moveRooms as boolean[]`, add:

```brighterscript
  ' sight: out through open space, stopped by locked doors; room set per look
  protected query as BGE.RoomQueryOptions
  ' what it looks at (the player's eye, or a rammer's blast point), reused
  protected sightPoint as BGE.Math.Vector
```

In `onCreate()`, after `    m.moveRooms = m.ship.roomsNear(m.room, m.moveHops, 2 * m.bodyRadius)`, add:

```brighterscript
    m.query = {room: -1, passRooms: m.ship.isSpace, blockedRooms: m.ship.locked} as BGE.RoomQueryOptions
    m.sightPoint = BGE.Math.VectorOps.create()
```

Replace `watch()` and its comment (lines 349-380) with:

```brighterscript
  ' Looks for the player a few times a second (hasLineOfSight() from it to the eye): within
  ' alertRange, in sight and near enough to wake it, it turns alert; alert, it stays so until it
  ' has lost sight of a player who is no longer that near.
  '
  ' @return {boolean} whether it's alert
  protected function watch(dt as float) as boolean
    m.sightSeconds -= dt
    if m.sightSeconds > 0
      return m.alert
    end if
    m.sightSeconds = 0.3
    who = m.player
    dx = who.position.x - m.position.x
    dz = who.position.z - m.position.z
    flat = sqr(dx * dx + dz * dz)
    m.seesPlayer = false
    if flat <= m.alertRange or m.alert
      m.sightPoint.x = who.position.x
      m.sightPoint.y = who.feetY + who.eyeHeight
      m.sightPoint.z = who.position.z
      m.query.room = m.room
      m.seesPlayer = m.level.hasLineOfSight(m.position, m.sightPoint, m.query)
    end if
    near = m.wakeRooms[who.room]
    if m.seesPlayer and near and flat <= m.alertRange
      m.wake()
      m.bobChecked = false
    else if m.alert and not m.seesPlayer and not near
      m.alert = false
    end if
    return m.alert
  end function
```

- [ ] **Step 8: Rammer's blast check, and ShipLevel's old queries go**

In `Rammer.bs`, replace:

```brighterscript
    if dist < m.blastDistance
      if m.ship.traceShot(m.room, m.position.x, m.position.y, m.position.z, wx, wy, wz, dist) >= dist - 1
        m.blast()
        return
      end if
    end if
```

with:

```brighterscript
    if dist < m.blastDistance
      m.sightPoint.x = m.position.x + dx
      m.sightPoint.y = m.position.y + dy
      m.sightPoint.z = m.position.z + dz
      m.query.room = m.room
      if m.level.hasLineOfSight(m.position, m.sightPoint, m.query)
        m.blast()
        return
      end if
    end if
```

In `ShipLevel.bs`, delete `roomLightZones()` (from its `' Per room, the point light that's
strongest...` comment to its `end function`) and `traceShot()` (from its `' How far a shot from
(ox, oy, oz)...` comment to its `end function`). `roomsNear()` stays until Task 5.

Run: `grep -rn "traceShot\|roomLightZones" examples/firstPerson/src`
Expected: nothing.

- [ ] **Step 9: Validate, package, and check shots and sight on the Ultra**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine/examples/firstPerson
npx bsc --validate --create-package=false
npm run package
```

Expected: no diagnostics; the zip is written.

On the Ultra, each launched with
`NO_PROXY='*' no_proxy='*' npm run run-example -- firstPerson <params>` (Bash sandbox off), then
looked at with screenshots and played with rokubot holds:

| Params | Check |
| --- | --- |
| `level=2 at=1.2,-0.2,20 splash=0` | In the docking tube's door, looking into the hangar at an angle: the drones in the hangar wake, and their bolts come through the doorway and hit you (the health drops) |
| `level=2 at=1.2,-0.2,20 splash=0 weapon=rifle` | From the same spot, fire at a drone through the doorway: it takes hits (hit marker). Fire at the jamb beside the door: sparks on the wall |
| `level=2 at=7.4,-3,90 splash=0` | Standing against the hangar's east wall: drones still see and shoot you (the 0.5 sight tolerance) |
| `level=1 at=-5,-12,200 splash=0` | On the launch pad, off to one side of the bay door, looking in at an angle: drones in the cargo bay see you through the door. Turn away from the hull and fire out over the railing into space: no sparks, no impact sound |
| `level=5 at=1,-17,0 splash=0` | The command bridge, facing its windows: shots out of the windows throw no sparks; shots at the wall either side of them do |
| `level=2 keys=red at=9.4,-13.2,90,3 splash=0` | On the gantry: the control room's drone sees and shoots you through the window opening, not through the wall under it |
| `level=2 at=-9,-2,90 splash=0` | In the cargo store with the rammer: it winds up, charges and blows up on reaching you (20 damage) |

Expected: each as described, and `debugger-state` never paused. With aim assist on (the default),
the view still slows and follows a drone near the crosshair, including one hugging a wall.

- [ ] **Step 10: Commit**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
git add examples/firstPerson/src/source/Entities/Gun.bs examples/firstPerson/src/source/Entities/DroneShot.bs examples/firstPerson/src/source/Entities/Drone.bs examples/firstPerson/src/source/Entities/Rammer.bs examples/firstPerson/src/source/Level/ShipLevel.bs
git commit -m "firstPerson: shots and sight by RoomLevel.raycast and hasLineOfSight, light zones by BGE.roomLightZones (#973)

ShipLevel.traceShot and roomLightZones go. Space rooms are passRooms, locked doors
blockedRooms. Sight now allows joinTolerance (0.5) at walls, and rays no longer clip
through doorway corners.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Player walks on a `RoomBody`

**Files:**
- Modify: `examples/firstPerson/src/source/Entities/Player.bs`: whole file (below)
- Modify: `examples/firstPerson/src/source/Level/ShipLevel.bs`: drop `roomNames` (field, its push
  in `new()`)

**Interfaces:**
- Consumes, from the engine:
  - `new BGE.RoomBody(options as BGE.RoomBodyOptions)`
    (`src/source/engine/renderer/rooms/RoomBody.bs:60`). Options (`RoomMovement.bs:4-19`):
    `radius`, `height` (head clearance), `stepUp`, `gravity`, `blockedRooms`.
  - Public state `room`, `x`, `y` (feet), `z`, `fallSpeed`, `grounded` (`RoomBody.bs:40-48`).
  - `body.placeAt(level, position) as boolean` (`RoomBody.bs:90`). It stands the body on the
    floor if within `stepUp`, else it falls. It's false in no room or a blocked one.
  - `RoomLevel.moveAndSlide(body, dx, dy, dz, dt) as BGE.RoomSlideResult` (`RoomLevel.bs:549`):
    walk, then fall. `dx = dz = 0` only falls.
  - `RoomSlideResult` (`RoomMovement.bs:22`): `x`, `y`, `z`, `room`.
  - `RoomLevel.findRoom(x, y, z, hint)` (`RoomLevel.bs:216`), `getFloor(r)` (`:267`),
    `getRoomName(r)` (`:307`).
  - From Task 2: `ShipLevel.roomLevel`, `closed`, `isSpace`, `metre`.
- Produces (unchanged for MainScene, Drone, DroneShot, Hud, ShipDebugPanel, LockedDoor):
  `room`, `feetY`, `position`, `radius`, `eyeHeight`, `headHeight`, `touring`, `health`,
  `setTourPose(x, z, yaw)`, `getRoomName()`, `getYawDegrees()`, `takeDamage()`, `heal()`,
  `hasKey()`, `notePickup()`, `takeNotice()`.

- [ ] **Step 1: Replace Player.bs**

Replace `examples/firstPerson/src/source/Entities/Player.bs` with:

```brighterscript
' BrighterScript Game Engine example project.
' Copyright (c) 2020-2026 Mark Pearce. Licensed under examples/LICENSE (not MIT):
' learn from it and reuse snippets freely, but don't publish this example, or a
' reskin of it, to the Roku Channel Store or any other game store.

import "../Level/ShipLevel.bs"
import "GunFeel.bs"

' What MainScene hands the player when it adds it.
interface PlayerArgs extends roAssociativeArray
  ship as ShipLevel
  controls as BGE.FirstPersonControls
  camera as BGE.Camera3d
  ' world units; feetY is the floor to start on (the room is the one there)
  x as float
  z as float
  feetY as float
  ' radians (0 faces -z)
  yaw as float
  ' the gun's recoil and shake, added to the view (not the aim) when applying the camera
  kick as ViewKick
end interface

' The player: walks the ship's rooms with FirstPersonControls and carries the camera at eye
' height.
'
' Its body is a walking BGE.RoomBody: it goes room to room only through openings it fits (a sill
' at most stepUp over the feet, the head clear), never into open space or a locked door
' (ShipLevel.closed), slides along walls and round door jambs, and falls off bigger drops with
' gravity. Up a step the eye eases up; down one it eases down.
class Player extends BGE.GameEntity

  ' all in metres, scaled by the ship's unitsPerMetre in onCreate
  radius = 0.35
  eyeHeight = 1.6
  ' head clearance an opening needs over the feet
  headHeight = 1.75
  stepUp = 0.6
  gravity = 20.0

  health = 100.0
  maxHealth = 100.0
  ' seconds since the last hit (large when never hit), for the HUD's damage flash
  sinceHurt = 99.0
  ' seconds since the last pickup, and its flash colour (RGB), for the scene's pickup flash
  sincePickup = 99.0
  pickupColor = &hFFFFFF
  ' a line for the scene to show (a pickup, a locked door), "" once it has: takeNotice()
  notice = ""
  ' seconds since a regen station last healed it (large when none has), for the HUD
  sinceRegen = 99.0
  ' keycards held: colour name ("red", "blue", "yellow") -> true
  keys = {} as roAssociativeArray

  ' The room the player stands in
  room = -1
  feetY = 0.0
  ' Set each frame (setTourPose()) to walk the tour instead of taking input
  touring = false
  ' debug: print the room and position once a second
  logPosition = false

  private ship as ShipLevel
  private viewKick as ViewKick = invalid
  private level as BGE.RoomLevel
  private body as BGE.RoomBody
  private controls as BGE.FirstPersonControls
  private camera as BGE.Camera3d
  private eye as BGE.Math.Vector
  private logSeconds = 0.0

  sub new(game as BGE.Game)
    super(game)
    m.name = "Player"
  end sub

  override sub onCreate(args as roAssociativeArray)
    start = args as PlayerArgs
    m.ship = start.ship
    m.level = start.ship.roomLevel
    m.controls = start.controls
    m.camera = start.camera
    m.viewKick = start.kick
    u = start.ship.metre
    m.radius *= u
    m.eyeHeight *= u
    m.headHeight *= u
    m.stepUp *= u
    m.gravity *= u
    m.controls.yaw = start.yaw
    m.position.x = start.x
    m.position.y = start.feetY
    m.position.z = start.z
    m.feetY = start.feetY
    m.body = new BGE.RoomBody({radius: m.radius, height: m.headHeight, stepUp: m.stepUp, gravity: m.gravity, blockedRooms: m.ship.closed} as BGE.RoomBodyOptions)
    if m.body.placeAt(m.level, m.position)
      ' on the floor of the room there (at= asks for that), not falling to it
      m.room = m.body.room
      m.feetY = m.level.getFloor(m.room)
      m.body.y = m.feetY
      m.body.fallSpeed = 0
      m.body.grounded = true
    else
      print "[Player] start "; start.x / u; ","; start.z / u; " is in no room: can't move"
    end if
    m.position.y = m.feetY
    m.eye = BGE.Math.VectorOps.create(start.x, m.feetY + m.eyeHeight, start.z)
    m.controls.applyToCamera(m.camera, m.eye)
  end sub

  ' Puts the player at x, z facing yaw for this frame (the tour), ignoring input and walls.
  ' Out of every room, or in open space, it keeps the last room and its floor.
  '
  ' @param {float} x world units
  ' @param {float} z world units
  ' @param {float} yaw radians
  sub setTourPose(x as float, z as float, yaw as float)
    m.touring = true
    m.position.x = x
    m.position.z = z
    m.controls.yaw = yaw
    m.controls.pitch = 0
    ' teleported, not walked: the body comes along, and onUpdate() only lets it fall
    m.body.x = x
    m.body.z = z
    found = m.level.findRoom(x, m.feetY + m.stepUp, z, m.room)
    if found >= 0
      if not m.ship.isSpace[found]
        m.room = found
        m.body.room = found
      end if
    end if
  end sub

  ' A drone's shot hit it. Ignored on the tour (for fps runs), and once dead.
  '
  ' @param {float} amount
  sub takeDamage(amount as float)
    if m.touring or m.health <= 0
      return
    end if
    m.health -= amount
    if m.health < 0
      m.health = 0
    end if
    m.sinceHurt = 0
  end sub

  ' Heals up to `amount`, no further than maxHealth. Ignored once dead.
  '
  ' @param {float} amount
  ' @return {float} how much it healed
  function heal(amount as float) as float
    if m.health <= 0 or m.health >= m.maxHealth
      return 0
    end if
    healed = BGE.Math.Min(amount, m.maxHealth - m.health)
    m.health += healed
    return healed
  end function

  ' @param {string} color a keycard's colour
  ' @return {boolean} whether it holds that keycard
  function hasKey(color as string) as boolean
    return m.keys.doesExist(color)
  end function

  ' Something was picked up (or happened at a door): flashes the view in `rgb` and leaves
  ' `text` for the scene to show.
  '
  ' @param {string} text
  ' @param {integer} rgb the flash's colour, &hRRGGBB
  sub notePickup(text as string, rgb as integer)
    m.sincePickup = 0
    m.pickupColor = rgb
    m.notice = text
  end sub

  ' @return {string} the notice left since the last call ("" if none), cleared
  function takeNotice() as string
    text = m.notice
    m.notice = ""
    return text
  end function

  override sub onUpdate(dt as float)
    m.sinceHurt += dt
    m.sincePickup += dt
    m.sinceRegen += dt
    if m.room < 0
      return
    end if
    dx = 0.0
    dz = 0.0
    if not m.touring
      m.controls.update(dt)
      move = m.controls.getWantedMove()
      dx = move.x
      dz = move.z
    end if
    ' walks (not on the tour), then settles on the floor: steps at once, bigger drops fall
    result = m.level.moveAndSlide(m.body, dx, 0, dz, dt)
    m.room = result.room
    m.position.x = result.x
    m.position.z = result.z
    m.feetY = result.y
    m.position.y = m.feetY
    m.easeEye(dt)
    m.eye.x = m.position.x
    m.eye.z = m.position.z
    m.controls.applyToCamera(m.camera, m.eye)
    if invalid <> m.viewKick
      if m.viewKick.isActive()
        ' applyToCamera() made a fresh position: raised in place
        m.camera.position.y += m.viewKick.rise * m.ship.metre
        m.camera.setTarget(viewKickTarget(m.camera.position, m.controls.yaw, m.controls.pitch, m.viewKick))
      end if
    end if
    if m.logPosition
      m.logSeconds += dt
      if m.logSeconds >= 1
        m.logSeconds = 0
        u = m.ship.metre
        print "[Player] room="; m.getRoomName(); " x="; m.position.x / u; " z="; m.position.z / u; " feet="; m.feetY / u; " yawDeg="; m.controls.yaw * 180 / BGE.Math.PI
      end if
    end if
  end sub

  ' @return {string} the name of the room it stands in ("-" when in none, "#<index>" for a room with no name)
  function getRoomName() as string
    if m.room < 0
      return "-"
    end if
    name = m.level.getRoomName(m.room)
    if name = ""
      return "#" + m.room.toStr()
    end if
    return name
  end function

  ' @return {float} the heading in degrees
  function getYawDegrees() as float
    return m.controls.yaw * 180 / BGE.Math.PI
  end function

  ' Eases the eye to eye height over the feet while standing (after a step up or down); falling,
  ' it keeps up at once.
  private sub easeEye(dt as float)
    target = m.feetY + m.eyeHeight
    if m.body.grounded
      ease = dt * 8
      if ease > 1
        ease = 1
      end if
      m.eye.y += (target - m.eye.y) * ease
    else
      m.eye.y = target
    end if
  end sub

end class
```

- [ ] **Step 2: Drop ShipLevel.roomNames**

In `ShipLevel.bs`, delete the field line `  roomNames = [] as string[]` and the line
`      m.roomNames.push(level.getRoomName(r))` in `new()`.

Run: `grep -rn "roomNames\|nearRooms\|pushOutOfWalls\|fallSpeed" examples/firstPerson/src`
Expected: only `m.body.fallSpeed = 0` in `Player.bs`.

- [ ] **Step 3: Validate and package**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine/examples/firstPerson
npx bsc --validate --create-package=false
npm run package
```

Expected: no diagnostics; the zip is written.

- [ ] **Step 4: Walk every level on the Ultra**

Launch each with `NO_PROXY='*' no_proxy='*' npm run run-example -- firstPerson <params>`, drive
with rokubot holds (`press up --action keydown`, wait, `--action keyup`; left/right turn), and
watch the `where=1` console lines and screenshots.

| Params | Check |
| --- | --- |
| `level=1 where=1 drones=0 splash=0` | From the airlock into the cargo bay; down the lower halls; up `stair1` to the crew deck (the eye eases up each step); `stair2` to the bridge; back down. The rooms in the `where` lines follow |
| `level=1 at=4,0.2,180 drones=0 splash=0` | In the bay's aft door: walk south into the lower hall and back, turning into each jamb. The player slides past and never sticks or passes into a wall (tight-corner slack) |
| `level=2 at=0,-13,180,3 drones=0 splash=0` | On the gantry (3 m up, z -14.4..-12; `at`'s fourth value is the floor in metres): walk south off its edge. The player falls (the eye drops with it, no easing) and lands on the hangar floor |
| `level=2 at=9.4,-6,0 keys=red drones=0 splash=0` | Up the gantry stairs, through the opened gantry door, along the gantry, into the control room |
| `level=1 at=0,-12,180 drones=0 splash=0` | The launch pad's railing (a 1 m sill) stops the player at the space rooms; walk along it, then back in through the bay door |
| `level=2 tour=1 splash=0` | The tour still walks its loop through every room (doors open as it passes) |

Expected: as described; `debugger-state` never paused.

- [ ] **Step 5: Commit**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
git add examples/firstPerson/src/source/Entities/Player.bs examples/firstPerson/src/source/Level/ShipLevel.bs
git commit -m "firstPerson: the player walks on a BGE.RoomBody (#974)

blockedRooms is ShipLevel.closed (space and locked doors). The tight-corner check's
slack is joinTolerance (0.5) where the player's own used 1 world unit; the eye still
eases after steps.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Drones, rammers and heavies move on `RoomBody`s

**Files:**
- Modify: `examples/firstPerson/src/source/Entities/Drone.bs`: fields, `onCreate()`, `act()`, new
  `makeRoomBody()` / `placeRoomBody()` / `moveBy()`, `fits()`, `idleBob()`; `tryMove()` goes
- Modify: `examples/firstPerson/src/source/Entities/Heavy.bs`: `onCreate()`, `drive()`, new
  `makeRoomBody()` / `placeRoomBody()` / `idleBob()` overrides
- Modify: `examples/firstPerson/src/source/Entities/Rammer.bs`: `act()`'s wind-up shake and charge
- Modify: `examples/firstPerson/src/source/Level/ShipLevel.bs`: delete `roomsNear()`

**Interfaces:**
- Consumes, from the engine:
  - `RoomLevel.findRoomsNear(room as integer, hops as integer, options = {} as
    BGE.RoomQueryOptions) as boolean[]` (`RoomLevel.bs:497`). It reads `minOpening` and
    `blockedRooms`. For room -1 every room is false.
  - `new BGE.RoomBody({radius, flying: true, blockedRooms})` and, for the heavy,
    `{radius, height, stepUp, blockedRooms}` (`RoomBody.bs:60`, `RoomMovement.bs:4-19`).
  - `body.placeAt(level, position)` (`RoomBody.bs:90`): a flyer keeps its height; a walker
    stands on the floor.
  - `RoomLevel.moveAndSlide(body, dx, dy, dz)` (`RoomLevel.bs:549`): a flyer moves in radius
    steps and tries x, z, y alone when a step doesn't fit (`RoomBody.bs:316-343`).
    `result.blocked` is true when any step didn't fit whole.
  - `RoomLevel.fits(body, x, y, z) as integer` (`RoomLevel.bs:561`).
  - From Task 2: `ShipLevel.closed`. From Task 3: `Drone.query`, `Drone.sightPoint`.
- Produces, inside the `Drone` family:
  - `protected roomBody as BGE.RoomBody`.
  - `protected function makeRoomBody(blocked as boolean[]) as BGE.RoomBody`.
  - `protected sub placeRoomBody()`.
  - `protected function moveBy(dx as float, dy as float, dz as float) as boolean`.
  - `protected function fits(x, y, z) as integer`.
  - `ShipLevel` no longer has `roomsNear()`.

- [ ] **Step 1: Drone fields**

In `Drone.bs`, replace:

```brighterscript
  ' per room: the player there can wake it; it may fly there
  protected wakeRooms as boolean[]
  protected moveRooms as boolean[]
```

with:

```brighterscript
  ' per room: the player there can wake it
  protected wakeRooms as boolean[]
  ' its body in the rooms: a flyer kept out of every room but its own and those joined to it
  ' (moveHops openings it fits through)
  protected roomBody as BGE.RoomBody
```

In the class comment (lines 35-37), replace
`It stays in its own room and the rooms joined to it by an opening it fits through, and never
closer to a wall than its radius.` with `It stays in its own room and the rooms joined to it by an
opening it fits through, and never closer to a wall than its radius (a flying BGE.RoomBody).`

- [ ] **Step 2: Drone.onCreate's rooms and body**

Replace:

```brighterscript
    m.wakeRooms = m.ship.roomsNear(m.room, 2, 0)
    m.moveRooms = m.ship.roomsNear(m.room, m.moveHops, 2 * m.bodyRadius)
```

with:

```brighterscript
    ' neither reaches into open space or a locked door (as they are now)
    m.wakeRooms = m.level.findRoomsNear(m.room, 2, {blockedRooms: m.ship.closed} as BGE.RoomQueryOptions)
    moveRooms = m.level.findRoomsNear(m.room, m.moveHops, {minOpening: 2 * m.bodyRadius, blockedRooms: m.ship.closed} as BGE.RoomQueryOptions)
    blocked = [] as boolean[]
    for each allowed in moveRooms
      blocked.push(not allowed)
    end for
    m.roomBody = m.makeRoomBody(blocked)
    m.placeRoomBody()
```

(The Task 3 lines creating `m.query` and `m.sightPoint` follow, unchanged.)

- [ ] **Step 3: Drone movement methods**

Replace `tryMove()` and `fits()` with their comments (the block from
`' Moves to (x, y, z) if that's in a room it may fly in...` through `fits()`'s `end function`)
with:

```brighterscript
  ' Its body: a flying sphere of bodyRadius, kept out of the `blocked` rooms.
  '
  ' @param {boolean[]} blocked per room: true where it may not go
  ' @return {BGE.RoomBody}
  protected function makeRoomBody(blocked as boolean[]) as BGE.RoomBody
    return new BGE.RoomBody({radius: m.bodyRadius, flying: true, blockedRooms: blocked} as BGE.RoomBodyOptions)
  end function

  ' Puts the body where the drone is, in its spawn room (placeAt() looks the room up again, and
  ' where rooms overlap it could find another).
  protected sub placeRoomBody()
    if m.roomBody.placeAt(m.level, m.position)
      if m.room >= 0
        m.roomBody.room = m.room
      end if
    end if
  end sub

  ' Flies by (dx, dy, dz) through the rooms it may enter, clear of floors, ceilings and walls by
  ' its radius, sliding along whatever is in the way (BGE.RoomLevel.moveAndSlide()).
  '
  ' @param {float} dx
  ' @param {float} dy
  ' @param {float} dz
  ' @return {boolean} false if the whole move didn't fit (it slid, or stayed put)
  protected function moveBy(dx as float, dy as float, dz as float) as boolean
    result = m.level.moveAndSlide(m.roomBody, dx, dy, dz)
    m.position.x = result.x
    m.position.y = result.y
    m.position.z = result.z
    m.room = result.room
    return not result.blocked
  end function

  ' The room (x, y, z) is in if the drone may fly there and fits there (clear of the floor,
  ' ceiling and every wall at its height by its radius), else -1.
  '
  ' @return {integer}
  protected function fits(x as float, y as float, z as float) as integer
    return m.level.fits(m.roomBody, x, y, z)
  end function
```

- [ ] **Step 4: Drone.act and Drone.idleBob**

In `act()`, replace:

```brighterscript
    ny = m.baseY + bob
    if not m.tryMove(m.position.x + vx * stepSize, ny, m.position.z + vz * stepSize)
      ' blocked: turn the strafe round, and just keep the height this frame
      m.strafe = -m.strafe
      m.strafeSeconds = 1.5 + Rnd(0) * 1.5
      if not m.tryMove(m.position.x, ny, m.position.z)
        m.baseY = m.position.y - bob
      end if
    end if
```

with:

```brighterscript
    ny = m.baseY + bob
    if not m.moveBy(vx * stepSize, ny - m.position.y, vz * stepSize)
      ' blocked: turn the strafe round; it slid along what stopped it, so hover from the height
      ' it got to
      m.strafe = -m.strafe
      m.strafeSeconds = 1.5 + Rnd(0) * 1.5
      m.baseY = m.position.y - bob
    end if
```

The step cap just above (`if stepSize > m.bodyRadius`) stays, so a long frame moves no further
than before.

In `idleBob()`, replace its last line, `    m.position.y = m.baseY + bob * m.bobScale`, with:

```brighterscript
    m.position.y = m.baseY + bob * m.bobScale
    ' the body follows the bob without a move (both ends were checked to fit)
    m.roomBody.y = m.position.y
```

- [ ] **Step 5: Heavy**

In `Heavy.bs`, in `onCreate()`, replace:

```brighterscript
    u = m.unit
    m.stepHeight *= u
    ' sit on the floor: the model's bottom is bodyRadius (0.75 m) below its origin
    m.position.y = m.level.roomFloor[m.room] + m.bodyRadius + 0.01 * u
```

with:

```brighterscript
    u = m.unit
    ' sit on the floor: the model's bottom is bodyRadius (0.75 m) below its origin
    if m.room >= 0
      m.position.y = m.level.getFloor(m.room) + m.bodyRadius + 0.01 * u
    end if
```

Replace `drive()` and its comment with:

```brighterscript
  ' Drives stepSize along (dx, dz) on the floor, climbing steps up to stepHeight and sliding along
  ' walls, never into a room it may not enter.
  private sub drive(dx as float, dz as float, stepSize as float)
    result = m.level.moveAndSlide(m.roomBody, dx * stepSize, 0, dz * stepSize)
    m.position.x = result.x
    m.position.z = result.z
    m.position.y = result.y + m.bodyRadius + 0.01 * m.unit
    m.room = result.room
    m.baseY = m.position.y
  end sub

  ' Its body: a walker on the floor, twice its radius tall, climbing steps up to stepHeight;
  ' with no gravity every drop is a step (it drives off ledges).
  '
  ' @param {boolean[]} blocked per room: true where it may not go
  ' @return {BGE.RoomBody}
  protected override function makeRoomBody(blocked as boolean[]) as BGE.RoomBody
    return new BGE.RoomBody({radius: m.bodyRadius, height: 2 * m.bodyRadius, stepUp: m.stepHeight * m.unit, blockedRooms: blocked} as BGE.RoomBodyOptions)
  end function

  ' Stands the body (its feet) on its spawn room's floor.
  protected override sub placeRoomBody()
    if m.room < 0
      return
    end if
    feet = BGE.Math.VectorOps.create(m.position.x, m.level.getFloor(m.room), m.position.z)
    m.roomBody.placeAt(m.level, feet)
  end sub

  ' On the floor it doesn't bob, and its body's y is its feet, not its centre.
  protected override sub idleBob(bob as float)
    m.position.y = m.baseY
  end sub
```

The `stepHeight` field stays in metres. Its comment, `' metres it can climb onto from one room's
floor to the next`, is still right.

- [ ] **Step 6: Rammer's shake and charge, and ShipLevel.roomsNear goes**

In `Rammer.bs` `act()`, replace:

```brighterscript
      m.tryMove(m.shakeX + 0.04 * m.unit * sin(m.windup * 60), m.position.y, m.position.z)
```

with:

```brighterscript
      m.moveBy(m.shakeX + 0.04 * m.unit * sin(m.windup * 60) - m.position.x, 0, 0)
```

Replace the charge (from `' steps no longer than its radius, so it can't pass through a wall` to
the loop's `end for`):

```brighterscript
    ' at most four radii a frame (a long frame goes less far); the body moves in radius-long
    ' steps, so it can't pass through a wall
    travel = BGE.Math.Min(m.chargeSpeed * dt, 4 * m.bodyRadius)
    if not m.moveBy(m.vx * travel, m.vy * travel, m.vz * travel)
      ' hit a wall: stop, and wind up again after a second (not a whine every wind-up when
      ' the way stays blocked)
      m.charging = false
      m.windup = -1.0
      m.bobChecked = false
    end if
```

In `ShipLevel.bs`, delete `roomsNear()` (from `' Per room, whether it's `room` or reached from
it...` to its `end function`).

Run: `grep -rn "tryMove\|roomsNear\|moveRooms\[" examples/firstPerson/src`
Expected: nothing.

- [ ] **Step 7: Validate, package, and watch the enemies on the Ultra**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine/examples/firstPerson
npx bsc --validate --create-package=false
npm run package
```

Expected: no diagnostics; the zip is written.

On the Ultra (`NO_PROXY='*' no_proxy='*' npm run run-example -- firstPerson <params>`):

| Params | Check |
| --- | --- |
| `level=1 splash=0` | Cargo bay drones wake, close in, strafe, slide along walls and crates without passing them, bob when idle, and stay in the bay and the rooms joined to it: none follows you into the airlock's far side |
| `level=2 at=1.2,-1.5,0 splash=0` | The hangar's heavy drives in to 7-11 m, turns, fires bursts, and slides along the shuttle rather than stopping; it never climbs onto the crates (1.2 m) |
| `level=2 at=-9,-2,90 splash=0` | The cargo store's rammer shakes in place, charges, and stops at a wall when you sidestep (it may slide a little first), then winds up again |
| `level=3 splash=0`, `level=4 splash=0`, `level=5 splash=0` | Each level's enemies wake and fight; none ends up inside a wall or outside the ship |
| `level=2 drone=1 splash=0` | `drone=<i>` still picks the same spawn (the heavy is spawn 1 in the hangar) |

Expected: as described; `debugger-state` never paused.

- [ ] **Step 8: Commit**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
git add examples/firstPerson/src/source/Entities/Drone.bs examples/firstPerson/src/source/Entities/Heavy.bs examples/firstPerson/src/source/Entities/Rammer.bs examples/firstPerson/src/source/Level/ShipLevel.bs
git commit -m "firstPerson: drones and rammers fly, heavies drive, on BGE.RoomBody (#974)

A drone's blockedRooms is the inverse of findRoomsNear(room, moveHops, {minOpening, blockedRooms:
closed}); blocked moves slide along each axis. The heavy is a walker (stepUp its stepHeight, no
gravity). ShipLevel.roomsNear goes.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Cleanup: old level files, migration test, docs

**Files:**
- Delete: `examples/firstPerson/src/levels/{ship,hangar,reactor,habitat,command}.json`
- Delete: `examples/firstPerson/tools/test/migration.test.mjs`
- Modify: `examples/firstPerson/CREDITS.md:22`: remove the old `*.json` row
- Modify: `examples/firstPerson/README.md`: the level, player, shots, aim assist, doors and
  drones paragraphs
- Modify: `src/source/engine/renderer/rooms/RoomLevel.bs:735` and `tools/rooms/helpers.mjs:2-3`:
  comments that name deleted firstPerson code
- Modify: `specs/2026-12-10-room-level-toolkit-plan.md`: Plan 6's row

**Interfaces:** none new.

- [ ] **Step 1: Delete the old files and the migration test**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
git rm examples/firstPerson/src/levels/ship.json examples/firstPerson/src/levels/hangar.json examples/firstPerson/src/levels/reactor.json examples/firstPerson/src/levels/habitat.json examples/firstPerson/src/levels/command.json examples/firstPerson/tools/test/migration.test.mjs
```

Run: `cd examples/firstPerson && npm run validate`
Expected: `# pass 5`, `# fail 0`.

Run: `grep -rn "levels/.*\.json\"\|build-levels\|traceShot\|roomsNear\|roomLightZones\|roomNamed" examples/firstPerson --include=*.bs --include=*.js --include=*.mjs --include=*.md -l`
Expected: only `README.md` and `CREDITS.md`, fixed in the next steps.

- [ ] **Step 2: CREDITS and README**

`CREDITS.md`: delete line 22 (the `src/levels/ship.json`, ... `(generated by
tools/build-levels.js ...)` row).

`README.md`, replace the two paragraphs at lines 72-85 (from `Each level is
src/levels/<id>.json` to `(see [CREDITS.md](CREDITS.md)).`) with:

```markdown
Each level is `src/levels/<id>.rooms.json`, a room level file (the engine's `docs/room-levels.md`;
metres, 32 world units each), in the order `src/source/Level/Campaign.bs` lists them.
`ShipLevel` (`src/source/Level/ShipLevel.bs`) loads it with `BGE.RoomLevels.fromFile()` and reads
the game's data from it: the level's `title`, `objective` and `tour` properties, and its objects:
the player's `spawn`, the `exit` (the room that ends it), the `light`s and `ambient` light, the
enemies (`drone`, `rammer`, `heavy`), `pickup`s (health packs, ammo crates, keycards, regen
stations, guns and boxes of one gun's ammo) and locked `door`s. Rooms whose properties say
`"space": true` are untextured sky rooms outside the hull, so the skybox shows past the launch
pad's railing; `"sky": true` leaves a room's ceiling open (the hangar and the habitat's atrium).

All five are built by the engine's `bge-rooms` tool: `npm run levels` runs
`node ../../tools/rooms/cli.mjs build tools/levels/<id>.js -o src/levels/<id>.rooms.json` for each.
`tools/levels/<id>.js` describes each in rectangles with the tool's level-script helpers (rooms,
areas with crates, consoles and pillars cut out of them, flights of stairs, windows and wall
decals) and ends with `shipLevel()` (`tools/ship-objects.js`), which turns the level's player
start, lights, drones, pickups, doors and tour into the file's objects and properties.
`npm run validate` checks each file is what its script builds. Props sit against walls where
they can: one in the middle of a room cuts it into four rooms, and the walls stage pays for each
room in view. Their textures are mutantleg's CC0 Zortch packs, converted by
`ZORTCH_DIR=<folder> node tools/prepare-level-textures.js` (see [CREDITS.md](CREDITS.md)).
```

Replace the player paragraph (lines 86-89, `You walk the ship as Player ...` to
`... d-pad left/right turns.`) with:

```markdown
You walk the ship as `Player` (`src/source/Entities/Player.bs`): 0.35 m radius, eye at 1.6 m,
steps up to 0.6 m, gravity for bigger drops. Its body is a walking `BGE.RoomBody`: it moves room
to room only through openings it fits (sill no higher than a step, head clear), never into a
space room or a locked door, and slides along walls and round door jambs. Left stick or d-pad
up/down walks, right stick or d-pad left/right turns.
```

Line 153: replace `` (`ShipLevel.traceShot()`, a walk through the rooms the ray `` with
`` (`BGE.RoomLevel.raycast()`, a walk through the rooms the ray ``.

Line 166: replace `` Walls block it by the same `ShipLevel.traceShot()` the shots use, `` with
`` Walls block it by the level's `hasLineOfSight()`, the shots' walk, ``.

Lines 186-188: replace

```markdown
`ShipLevel.locked`, so the player can't walk into it, shots and drones' sight stop at it, and
drones don't fly through it (`roomsNear()`). `LockedDoor.bs` fills it with a grey slab banded in
```

with

```markdown
in `ShipLevel.locked` (rays' `blockedRooms`) and `ShipLevel.closed` (with the space rooms: the
bodies' `blockedRooms`), so the player can't walk into it, shots and drones' sight stop at it,
and drones don't fly through it. `LockedDoor.bs` fills it with a grey slab banded in
```

Line 197: replace `hover at the spawns in each level's JSON` with
`` hover at the level's `drone` objects ``.

In the drones paragraph, replace `A drone keeps to its room and the rooms joined to it, clear of
the walls.` with `A drone keeps to its room and the rooms joined to it, clear of the walls (a
flying `BGE.RoomBody`).`

- [ ] **Step 3: Engine comments that named deleted code**

`src/source/engine/renderer/rooms/RoomLevel.bs:735`: replace
`    ' firstPerson's ShipLevel.traceShot, plus the hit's details.` with
`    ' (Moved here from firstPerson's shot tracing, plus the hit's details.)`

`tools/rooms/helpers.mjs:2-3`: replace
`// wall decoration, objects and level properties, building *.rooms.json data. Moved here from`
`// examples/firstPerson/tools/build-levels.js. All sizes are metres; rectangles are`
with
`// wall decoration, objects and level properties, building *.rooms.json data (first written`
`// for examples/firstPerson's levels). All sizes are metres; rectangles are`

- [ ] **Step 4: Roadmap**

In `specs/2026-12-10-room-level-toolkit-plan.md`, the table row
`| 6 | firstPerson moved over | #976, #973, #974, #977 | outline below |` becomes
`| 6 | firstPerson moved over | #976, #973, #974, #977 | written: ...-plan-6-firstperson.md |`.

- [ ] **Step 5: Full checks**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
npm run check
cd examples/firstPerson && npx bsc --validate --create-package=false && npm run package && npm run validate
```

Expected: `npm run check` passes (lint, validate, `test:tools`, every test shard: the engine
comment change alters no behaviour). firstPerson validates with no diagnostics, packages, and
`# pass 5`.

- [ ] **Step 6: Commit**

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
git add examples/firstPerson/README.md examples/firstPerson/CREDITS.md src/source/engine/renderer/rooms/RoomLevel.bs tools/rooms/helpers.mjs specs/2026-12-10-room-level-toolkit-plan.md
git commit -m "firstPerson: old level files and migration test go; README on room levels (#977)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Device verification and the PR

No code. Everything here runs on the Ultra unless it says otherwise. Results go in the PR body.

**Files:** none.

**Interfaces:** Task 0's procedure and numbers.

- [ ] **Step 1: The A/B, after**

On the branch with Task 6 committed, repeat Task 0 Steps 2-3 with runids `after-1`, `after-2`
and `after-3` (`level=3 tour=1 perf=1 quality=3 splash=0`). Put a table in the PR, before (main)
against after, per run and mean: `fps`, `frameMs`, `med`, `p90`, and the update stage if shown.

Expected: after is no slower than before, within run-to-run noise (about 5%). If it's slower,
find where with the `stages` columns before opening the PR. The movement and queries must cost no
more than the example's own code did (design §9). If the Express is free, run both sides there too
and add a second table, labelled Express.

- [ ] **Step 2: The play check**

`NO_PROXY='*' no_proxy='*' npm run run-example -- firstPerson level=1 splash=0`, then play through
from level 1. Use `drones=0` plus walking to the exit to move on quickly once a level's checks are
done. Check off in the PR:

- [ ] Each level loads, with its title, objective, textures and lights; walking into its exit
  (with no drones left) moves to the next, and the command deck's ends the campaign.
- [ ] The player walks, climbs every flight of stairs (ship `stair1` and `stair2`, hangar gantry
  stairs, the reactor's and habitat's), falls off the hangar gantry's edge and lands, and is
  stopped by the launch pad's railing and the windows' sills.
- [ ] Door jambs and corners don't catch the player (tight-corner slack).
- [ ] Drones wake, strafe, slide along walls, keep to their rooms, and see and shoot the player
  at walls and through doorways at an angle (sight tolerance, corner-clip fix).
- [ ] The heavy drives, turns, fires bursts and opens its core; the rammer winds up, charges,
  stops at walls and blows up on the player.
- [ ] Shots stop at walls (sparks), pass out through space (command deck windows, launch pad:
  no sparks), and hit drones through doorways.
- [ ] Pickups: health, ammo crates, guns and gun ammo are taken; keycards open their doors (hangar
  red, habitat blue, command yellow); a locked door buzzes without its key and stops the player,
  shots and drones until opened.
- [ ] The gun's light changes as the player crosses light zones (Medium and up), matching the
  `ZONES` lines recorded in Task 3.
- [ ] A death replays the level; the tour (`tour=1`) still loops on every level.

Take a Carabiner HDMI capture of one level mid-fight for the PR (`take_screenshot`; wait ~8 s
after launch before sending keys).

- [ ] **Step 3: `npm run test:device` once**

The engine is unchanged apart from a comment, but the roadmap asks for one device run on this
PR. With `ROKU_HOST` and `ROKU_PASSWORD` set in the environment for the Ultra (from the user,
never written down):

```bash
cd /Users/mpearce/development/personal/brighterscript-game-engine
npm run test:device
```

Expected: every shard finishes. Logs go to `out/device-tests-<shard>.log`. There must be no new
failures against main's known device-only ones: pixel readback, Integer vs Float `assertEqual`,
and device-info assumptions. Every room level suite passes (`RoomLevel*`, `RoomBody*`,
`RoomLevels`, `RoomSurfaces`, `RoomsView`).

- [ ] **Step 4: Open the PR (don't merge)**

Push the branch and open a PR to `main`. In the body:
- what moved (one line per task);
- the A/B table(s);
- the `ZONES` lines from Task 3;
- the play check list, ticked;
- the `test:device` summary;
- the behaviour differences table from this plan.

Write the description with the `pr-voice` skill. End it with:

```
🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

Reference #973, #974, #976 and #977. The maintainer merges.

---

## Testing summary

- **Headless, in CI:**
  - `examples/firstPerson/tools/test/levels.test.mjs` (lasting): each committed `*.rooms.json`
    equals a fresh `bge-rooms` build of its script. It runs from the example's `npm run validate`,
    which `scripts/examples.js build` / `validate` call.
  - `migration.test.mjs` (Tasks 1-5): rooms, textures, defaults and game data equal the old
    files.
  - The engine's own Rooibos specs already cover `fromFile`, objects, `raycast`,
    `hasLineOfSight`, `findRoomsNear`, `roomLightZones` and `RoomBody` walking and flying.
- **Not headless:** firstPerson's runtime. Its Rooibos project (`npm test`, not in CI) compiles
  only `GunFeel.bs`, `Weapons.bs` and two math files. A `ShipLevel` spec would need the whole
  engine and a `BGE.Game` for the drawable, so this plan doesn't add one. File-level equivalence
  is the migration test, and behaviour is the Ultra runs in Tasks 2-5 and 7.
- **Device:** a smoke and feature run per task (Tasks 2-5), the Task 3 `ZONES` diff, the A/B
  before (Task 0) and after (Task 7), the full play check, and `npm run test:device` once.

## Open questions (best guesses taken)

- **Heading convention (resolved).** The format's `heading` is radians, 0 facing -z, clockwise
  from above (forward `(sin h, -cos h)`), as the importers, `BGE.SpawnPoint` and the editor use.
  `FirstPersonControls.yaw` turns the other way (forward `(-sin y, -cos y)`). `shipLevel()`
  writes `heading = -yaw` normalised to [0, 2π) and `ShipLevel` reads `yaw = -heading`, so the
  player starts facing as today and a spawn made in Tiled or the editor faces the same way here.
  The migration test compares the start yaw after converting back.
- **`lib.buildRooms()`** is returned by `makeLib()` but not documented. Best guess: document it
  in the guide's helper table, or add a `roomAt()` helper, as a small follow-up. This plan uses it
  as is.
