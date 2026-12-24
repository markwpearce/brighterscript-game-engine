---
name: rokubot-examples
description: Drive brighterscript-game-engine example apps on a real or simulated Roku via rokubot (sideload, launch, act/screenshot loop). Use when asked to run, test, demo, or "play" one of the examples/* apps, or to explore what an example does.
---

# Driving BGE examples with rokubot

`rokubot` (npm, `^0.4.0`, installed as a devDependency of this repo) is a CLI for driving any
Roku device over ECP: sideload, launch, press keys, screenshot, stream the debug console. It's
the tool to use whenever a task requires actually running one of `examples/*` rather than just
reading/editing its source.

## Setup

- Device credentials live in `.env` at the repo root as `ROKU_HOST`/`ROKU_PASSWORD`. **rokubot
  reads `.env` itself** — just run its commands with no `--host`/`--password` and no exported
  vars. Do not `source .env`, `export ROKU_HOST=...`, or otherwise reference those variables in a
  shell command: reading `.env` is blocked by a harness-level guardrail (even a value-free `grep`
  for the key names gets denied), and it's unnecessary.
- brs-desktop (the simulator, `--host 127.0.0.1 --password rokudev`): rokubot's `sideload` and
  `screenshot` use the web installer on port 80 only. If the simulator's installer is on another
  port (`services.webPort` in its settings), `sideload`/`screenshot` fail with a 404 or
  `ECONNREFUSED 127.0.0.1:80` while ECP still works. Start it from your brs-desktop checkout
  with `npm start -- -w 80` (this saves the port in its settings), or `npm start -- -o <zip>` to
  open a zip with no installer (no screenshots then).
- rokubot needs its `dist/` built — `npm install` at the repo root handles this automatically
  now (it has a `prepare` script as of rokubot 0.1.1+). If `node_modules/rokubot/dist` is ever
  missing, `cd node_modules/rokubot && npm install && npm run build`.

## Fast act/screenshot loop

The naive `npx rokubot <cmd>` loop is slow enough (~1s/call, mostly npx resolution overhead) that
a real-time game's state can visibly race ahead of you between calls. Speed it up:

1. **Call the built CLI directly**, skip npx: `node node_modules/rokubot/dist/cli.js <cmd>`
   (~0.3s vs ~1s per call).
2. **Use `--action keydown` / `--action keyup` holds** instead of many discrete `press` calls to
   cover more distance per round trip (e.g. hold `down` for 150-250ms instead of pressing it 3
   times).
3. **Downsample screenshots with the built-in `--scale` flag** — don't shell out to `sips`/
   ImageMagick, `screenshot --scale 0.25` (or `press <key> --screenshot --scale 0.25`) does it
   server-side. Full-res captures are 1280x720; for picking the next action you rarely need more
   than a couple hundred px wide.
4. **`press <key> --screenshot`** combines the action and the follow-up screenshot into one
   rokubot invocation — use it instead of two separate calls whenever you're about to look right
   after acting. `text <string> --screenshot` does the same for typed input.
5. **`press` takes multiple keys in one call**, e.g. `press up up select`, with `--delay` (default
   0.25s) controlling the pause between each and — combined with `--screenshot` — after the last
   one before capturing. Use this for a known sequence instead of N separate invocations.

zsh gotcha: **never name a shell variable `path`** — in zsh it's a special array kept in sync
with `$PATH`, and assigning to it (e.g. `path=$(rbot screenshot ...)`) silently breaks every
subsequent command in the same shell (`command not found` for things that were on PATH a moment
ago). Use `shotpath` or similar instead.

## Figuring out an app's controls — general method

This applies beyond this repo, too: the same rokubot loop drives *any* Roku channel, including
ones you have no source for. Work down this list — each step is cheaper/more reliable than the
next, so don't skip ahead to blind probing if a cheaper signal is available:

1. **Screenshot before touching anything, and read it carefully.** Some apps put their own
   control legend on screen (this repo's `canvas` and `3d` examples do, literally spelling out
   "Move Camera: Arrows | Change Scene: <</>>"). That's free, exact information — always look
   first.
2. **If you have source, grep it — don't trial-and-error.** For BGE apps specifically:
   ```
   grep -rn "onInput\|isButton" examples/<name>/src/source/ | grep -v node_modules
   ```
   This gives you the *engine's internal* button name — as of rokubot 0.3.0 it accepts BGE's own
   names directly as aliases (see below), so this is much less of a trap than it used to be, but
   still worth knowing about for the one name (`"audioguide"`) with no ECP equivalent.
3. **If you don't have source (a real third-party channel, a black-box build), probe
   systematically instead of randomly.** Go through the full ECP key set in a fixed order —
   `select`, `up`, `down`, `left`, `right`, `back`, `play`, `rev`, `fwd`, `instantreplay`, `info`,
   `enter`, `search`, `backspace` (skip `home`, it exits the channel) — sending each with
   `press <key> --screenshot` and diffing against the previous frame. Note three distinct
   outcomes per key, not just "worked/didn't": *visible change*, *silently ignored* (device
   accepted it, nothing in the app responds), and *no-op because it's the wrong key entirely*.
   Try `select` first — most apps gate everything else behind a "press OK to start" / menu
   screen. Try `info` early too, since a debug/overlay toggle on that button is a common
   convention (it is in this engine) and unlocks free diagnostic info (FPS, entity/collider
   counts) for the rest of your exploration.
4. **Don't mistake "invisible but working" for "dead."** A control can be doing something real
   with no visible effect in a screenshot — this repo's `canvas` example pans/scales the game
   canvas correctly, but everything on screen is drawn on a separate UI layer that isn't affected,
   so it *looks* like nothing happened. Similarly, movement systems built on holding a direction
   (velocity set per-frame while held) will show nothing from one `press`/`keypress` tap — retry
   with a `keydown`...`keyup` hold before concluding a direction is unmapped.
5. **When there's a multi-scene app, map the whole navigation graph before trusting
   one screenshot.** Grepping a single scene's `onInput` (or watching one button press produce "no
   change") isn't enough evidence that a scene-change control is broken — the button might have
   landed you on a scene whose default camera/framing just doesn't look different at a glance, or
   the navigation might not be a simple cycle. Grep every scene file for `changeScene(` calls and
   build the actual graph:
   ```
   grep -n "changeScene" examples/<name>/src/source/Scenes/*.bs
   ```
   This repo's `pixels` example is a good example of why this matters: it looked like it should
   cycle through 4 scenes, but the real graph (before this was fixed) was
   `GhostScene → RectangleScene → PolygonScene → SpriteScene → PolygonScene` (looped there) — and since
   the app's actual start scene was `PolygonScene`, `GhostScene` and `RectangleScene` were unreachable
   from the running app via any button at all. That would only ever have been found by reading
   every scene's `changeScene` calls, not by pressing buttons and hoping — it's fixed now (see the
   `pixels` row below), but the lesson generalizes to any new multi-scene app you're exploring.
6. **Write down what you learn as you go**, even mid-exploration — rokubot's own README describes
   this same screenshot→act→screenshot loop as a way to build up a `SKILL.md` for whatever app
   you're driving (`rokubot skill init` scaffolds one). Future you (or another agent) shouldn't
   have to re-derive the same control scheme from scratch.

### BGE button names vs rokubot/ECP key names

`GameInput.isButton("...")` checks against BGE's own button-name table
(`src/source/utils/utils.bs`, `buttonNameFromCode`) — historically **not** the same string
rokubot expected on the command line (e.g. BGE's `"options"` vs. the real ECP key `info`), which
cost real time earlier: pressing the literal string `"options"` used to send an ECP key of that
name, which the device just silently ignored — indistinguishable from "nothing changed" due to an
unrelated bug.

**As of rokubot 0.3.0 this is fixed both ways:** `press` is now case-insensitive and accepts
common aliases (`ok`, `ff`/`forward`/`fastforward`, `rw`/`rewind`, `options`/`*`, `replay`, plus
several others — run `press --help` for the live list), so BGE's own `isButton(...)` strings now
work directly as rokubot arguments in every case that mattered here. *And* an unrecognized key
now errors immediately with the full valid-key/alias list instead of silently no-op'ing — so a
typo or wrong name is caught right away rather than looking like an app bug. The one BGE name
still without an ECP equivalent is `"audioguide"`.

Bottom line: you can generally just pass BGE's `isButton(...)` string straight to `press` now.
The mapping (canonical rokubot key ← BGE name) for reference: `select`←OK, `instantreplay`←replay,
`rev`←rewind, `fwd`←fastforward, `info`←options, plus the obvious `up`/`down`/`left`/`right`/
`back`/`play`.

## Building & sideloading an example

Use the repo's own fan-out scripts rather than hand-rolling `bsc`/zip calls:

- `npm run build-examples` (repo root) — builds the engine, then runs `npm run package` in every
  `examples/*` dir, producing `examples/<name>/out/bge-<name>.zip`. A failure in one example
  doesn't stop the others.
- Sideload **that zip**, not the loose `examples/<name>/build/` directory — sideloading the
  unpacked `build/` dir has produced stale/inconsistent state in past sessions (missing assets,
  a paddle-position crash) that the proper packaged zip didn't reproduce. If you only need one
  example, `cd examples/<name> && npm run package` builds just that zip.
- Examples compile the engine's `src/` directly, including its `src/source/roku_modules`
  (rodash). In a fresh checkout or worktree run `npx ropm install` at the root first
  (`build-examples` does; `npm run package` and `run-example` don't), or the zip has no rodash
  and the app crashes on its first `rodash.*` call.

For the usual build → sideload → launch loop, one command from the repo root does it all
(engine build, package, sideload with `--deleteDevChannel`, `press home`, launch with params):

```
npm run run-example -- <name> [key=value ...]     # e.g. rendererTest demo=lighting
```

By hand:

```
node node_modules/rokubot/dist/cli.js sideload ./examples/<name>/out/bge-<name>.zip --deleteDevChannel
node node_modules/rokubot/dist/cli.js launch dev
```

(No `--host`/`--password` needed — rokubot picks those up from `.env` itself.)

`sideload` auto-starts the channel with no launch params, and `launch` doesn't restart a running
app, so to deep-link (`launch dev --param ...`) after a sideload, `press home` first.

## Debugging a crash or unresponsive screen

The game examples (asteroids, breakout, fighter, flightSim, platformer, pong, rpg, snake,
thirdPerson, visualnovel) open with the engine's ~3s splash screen (`game.splash`,
docs/splash-screen.md) before their first scene, so a screenshot right after launch shows the
cannon logo. Launch them with `--param splash=0` to skip it (`npm run run-example -- <name>
splash=0`), or wait ~3.5s, or press any key once to skip it. The demos turn the splash off.

If a screenshot looks frozen/unchanged across several actions, don't assume rokubot is broken —
the app may have crashed into the BrightScript Micro Debugger, which just keeps showing the last
rendered frame. Check directly instead of guessing:

```
node node_modules/rokubot/dist/cli.js debugger-state
```

This tells you paused-at-breakpoint vs. idle/unchanged in one call — no more manually streaming
`console` for a few seconds and grepping for the debugger prompt. `active-app` is still useful
alongside it to confirm which app is in the foreground.

To check texture (graphics) memory - e.g. on a 64MB HD-tier device - use
`node node_modules/rokubot/dist/cli.js textures` (used/free/max plus the largest bitmaps; `--group`
totals them by file, `--watch` samples it over time). It needs developer mode and "Control by
mobile apps" enabled on the device.

`screenshot` (and `press ... --screenshot`) intermittently fails with `Error: Screenshot not ok`
even when the app is running fine — this looks like a transient ECP/ screenshot-service hiccup on
the device, not a crash. Don't treat one failure as evidence of a problem; check `active-app`/
`debugger-state` (both come back normal) and just retry the screenshot call a couple of times with
a short pause in between. A `launch` also does **not** reset a still-running app's state (heading,
position, etc.) — if you need a truly clean start, `sideload ... --deleteDevChannel` then `launch`
again, not just `launch` alone.

Two crashes seen so far, for reference:
- `asteroids` on brs-desktop (the BrightScript Simulator): background bitmap is a `.jpg`
  (`spacebackground.jpg`) and fails to decode (`loadBitmap()` logs "Bitmap not created"), which
  then null-derefs in `MainScene.onCreate`. Looked simulator-specific (JPEG decode support), not
  an engine or rokubot bug — untested on real hardware.
- `terrain` on brs-desktop: a ground plane's internal scratch bitmap (used by `SceneObjectPlane`'s
  rotate-then-scale texture-warp pipeline, sized off `Camera3d.maxDrawDistance`) used to render
  blank in the simulator past a certain size — confirmed size-dependent, filed upstream as
  [lvcabral/brs-engine#1198](https://github.com/lvcabral/brs-engine/issues/1198). This is no longer
  reachable through normal use: `Camera3d.getMaxDrawDistanceDeviceCap()` now auto-clamps
  `maxDrawDistance` to 900 on the simulator (every frame, via `checkMovement()`), which stays safely
  under the confirmed-working threshold. The linked issue remains useful background on *why* the
  cap exists, but treat a blank ground plane on the simulator as an actual regression to
  investigate, not this known gotcha resurfacing.
- Sideloading the loose `build/` dir (vs the packaged zip) has crashed `pong` on
  `Paddle.brs` reading a bitmap's width before it's loaded — another reason to always sideload
  the packaged zip.

To get out of a paused debugger, `console --send "exit"` (or just `press home` to force-quit the
channel back to Home).

## What each example actually is

| Example | What it is | Controls (BGE name → rokubot key) |
| --- | --- | --- |
| `pong` | Playable 2-paddle pong vs. a same-speed, zero-latency CPU. Ball always spawns dead-center; `MainScene`/`Ball.bs`/`Computer.bs` are short reads. | `up`/`down` move paddle, `select` (OK) at title screen starts, `back` quits, `info` (options) toggles debug overlay |
| `asteroids` | Ship-vs-asteroids splash + gameplay. Crashes on brs-desktop (see above) — background JPEG fails to load. | untested past splash on simulator |
| `snake` | Real playable snake: red = food, green segments = snake, score counter. Title screen is "Press OK To Play". | `select` starts, `up`/`down`/`left`/`right` steer, `play` pauses (`PauseHandler`), `back` quits, `info` toggles debug |
| `3d` | Multi-scene 3D renderer showcase — `ImagesScene` (start), `TextScene`, `ModelScene`, `CubesScene`, `RectanglesScene`, `PolyScene`, `TreesScene`, cycled by a `BGE.SceneCycler` in definition order (`main.bs`), wrapping around; the cycler's "Change Scene" hint is along the bottom. Self-documents its own controls on screen, including the current draw mode's name. Confirmed live: `fwd` does advance scenes — a single press from `ImagesScene` lands on `TextScene`, whose default camera framing just doesn't show anything eye-catching, which can look like "nothing happened" if you only check one press. | `select` (OK) = per-entity rotation toggle, `info` (`*`) = change rotation axis / regenerate the scene's shapes, arrows = move/rotate camera, `rev`/`fwd` (`<`/`>`) = prev/next scene, `back` quits, `instantreplay` = toggle debug info, `play` = cycle `SceneObjectDrawMode` for every entity (9 modes, wrapping; the name of the current one is drawn on screen) |
| `breakout` | Playable Breakout clone: 10x5 grid of colored bricks with white bevel outlines, a paddle, and a ball that launches off the paddle. Score/lives HUD along the top. Everything is drawn with `BGE.DrawableRectangle`, and positions are in the engine's world space (y-up, origin bottom left) rather than canvas space. | `left`/`right` move the paddle, `select` (OK) launches the ball and restarts after a win/game over, `play` pauses, `info` (options) toggles the debug overlay, `back` quits |
| `pixels` | Multi-scene draw-mode/sprite showcase. Scene graph was fixed (was previously a broken 2-cycle orphaning 2 of the 4 scenes — see git history) now a `BGE.SceneCycler` in `main.bs` cycles `PolygonScene → RectangleScene → SpriteScene → CircleScene → GhostScene → PolygonScene` (definition order), confirmed live in both directions. | From any scene: `fwd`/`rev` = next/previous scene, `back` quits. Don't press `info` 4 times quickly: that's the Roku screen-reader shortcut. `PolygonScene`: `select` (OK) = regenerate shapes, `info` (options) = cycle `SceneObjectDrawMode` 1-7, `up`/`down` = change shape count. `RectangleScene`: `select` = regenerate, `info` = recolor, `up`/`down` = change grid size. `SpriteScene`/`GhostScene`: `select` = add more sprites/ghosts |
| `canvas` | Demonstrates panning/scaling the whole game **canvas** (offset/scale), not an on-screen entity. On-screen text/rectangle are drawn on the separate UI layer, so the pan/scale effect isn't visible in a screenshot even though it's working — don't mistake that for a bug. | arrows = pan canvas, `info`/`instantreplay` = scale up/down, `play` = re-center |
| `quickstart` | Minimal scaffold-template app: one white square, moves freely. Good smoke-test for "is the toolchain working." | arrows (any direction, free movement via `input.x`/`input.y`) |
| `platformer` | "Jungle Adventure" side-scroller: 7 levels two screens tall (the camera follows jumps and vine swings up), vines over the wide pits, chained stomps scoring double each, the last a one-screen-wide boss fight (a pop-up Venus fly trap that spits fireballs the moment it's up and dies after 6 head stomps, sinking after every second one; its health bar is along the bottom). `--param level=N` (1-based) skips the title screen straight to level N, e.g. `level=7` for the boss. On the simulator, screenshots can lag the game by several seconds (take a few, spaced out), so for timing-sensitive checks (a vine grab, a stomp) print to the console and stream it instead. | `left`/`right` run (on a vine: lean into the swing), `up`/`down` climb a vine, `select` (OK) jumps (and lets go of a vine), `back` pauses, `info` (options) toggles debug overlay + collider outlines |
| `rendererTest` | Categorized, menu-driven suite of `BGE.Renderer` demos - deliberately **not** built on `BGE.Game`/`GameScene` (see `.claude/rules/example-renderer-test.md` for how to add a new demo). The menu lists demos under 7 groups (3D Benchmarks, Model & Fill Benchmarks, Loading, 3D Scenes, 2D Drawing, Transforms & Corner Pin, Renderer & Memory), each row showing its `[id]` for `demo=`. Every demo shows an automatic timing line (fps / frame ms / update ms / draw ms / draw calls), so this is the place to *measure* a draw-cost question rather than reason about it - the `quad-fill-benchmark` demo times two fill approaches head to head in one run. 3D Benchmarks also has `occlusion-span-map-benchmark` (the occlusion span map's build/query cost) and `occlusion-scene-benchmark` (a scene of static occluders hiding objects, occlusion on vs off). `textured-quad-columns-benchmark` sweeps column-drawn textured quads (1:1 vs 4px columns, at each quality level) on start (`PHASE ...` console lines), then left/right = case, up/down = method, `play` hides the table. `model-faces-benchmark` times textured models (columns, with or without an impostor) spinning, still or with the camera orbiting, logging `MODELFACES` console lines; `sweep=1` (optionally `scenes=`/`methods=`/`motions=` comma lists) runs every case by itself; `faces=solid` times untextured models instead. `camera2d-model` (2D Drawing) shows textured models on a `Camera2d`. `walls-benchmark` times 4/16/32/64 tiled `DrawableWall`s under an orbiting camera (`[Walls benchmark]` console lines), then shows a live view. `plane-strips-benchmark` times a tiled ground as the plane's composite vs a grid of column-drawn tiles (`PLANESTRIPS` lines, `sweep=1`). `impostor-strips-benchmark` times a block of textured houses redrawn, as a single impostor blit, or as impostor strips (level view or on the canvas) while orbiting, walking or turning (`IMPSTRIPS` lines with how each house was drawn, `sweep=1`, `quality=`, `tilt=`). | `up`/`down` = select in menu, `left`/`right` (or `rev`/`fwd`) = jump to previous/next group, `select` (OK) = run selected demo / demo-specific action, `back` = return to menu. Can also skip the menu entirely via a launch param: `rokubot launch dev --param demo=<id>` (ids are on the menu and in `DemoList.bs`) |
| `roomViewer` | Walks a room level, for the room editor (`bge-rooms edit`, docs/room-levels.md#editing-levels). `url=<.rooms.json URL>` loads one (default a bundled two-room level); from an editor's server it polls `<origin>/api/version` each second and reloads the level on a save, keeping the pose. A Play deep link while running loads that level. If the level can't load it says so on screen. The editor's node server may be firewalled on this Mac: a Python `http.server` with an `api/version` file stands in. | FirstPersonControls (`up`/`down` walk, `left`/`right` turn), `replay` back to the start, `back` quits |
| `hybrid` | Fixed (was previously broken — stale `getImage` call). Now: SceneGraph side plays a sample video; roScreen/BGE side is a ball-to-target minigame that switches back to SceneGraph on collision. | Ball game: arrows move the ball, reaching the green target switches to video. `back` (either side) toggles/quits |
| `terrain` | Demonstrates `BGE.DrawablePlane`/`SceneObjectPlane` (a Mode-7-style textured ground plane) — no vehicle/kart entity, just a camera driving around above the plane. Camera starts centered directly above the plane's origin. | `left`/`right` steer (yaw about world y), `up`/`down` drive forward/back along the current heading, `select` (OK) cycles the ground: race track image, then a tiled checkerboard, then plain green (no overlay), `options` (`*`) toggles the debug entity-details overlay, `back` quits. In the start scene (`WorldScene`) OK instead toggles occlusion culling, and holding Back 2s also shows the occlusion overlay (occluders and hidden objects); a static chapel stands in the scene and hides the trees behind it |
| `rpg` | "Broadsword" (manifest title) - a *Link to the Past*-style top-down action RPG with a story: opens on a title screen (Continue/New Game), then a town with NPCs (Bram, Hilde's shop, a gate knight), a seven-room keep (goblins, a goblin king, the witch) and a sewer (rats), sword combat, hearts + coins HUD top-left. Deep links skip the title and disable saving: `--param scene=TownScene|CastleScene|SewerScene|GuardroomScene|StoreroomScene|BarracksScene|AntechamberScene|KingsHallScene|ThroneRoomScene|GoblinShowcaseScene` (the showcase now includes the witch) and/or `--param stage=0-8` (story checkpoint; stage 3 = knight wants a sword, 5 = met Mara in the keep, 6 = goblin king beaten, 7 = throne room with the witch's intro playing, 8 = town, witch defeated), `scene=CreditsScene`, plus `spawn=<id>`, `flags=`, `items=`, `peaceful=`, `open=`. The music isn't in the zip: it downloads from `examples/rpg/remote-assets/` on `main` (raw.githubusercontent, cached); `assetBase=<url>` points it elsewhere, e.g. `https://raw.githubusercontent.com/markwpearce/brighterscript-game-engine/<branch>/examples/rpg/remote-assets/` before a branch is merged. Real-time fighting is too fast to play via rokubot - hand that to the user. Black screenshots here have so far always been capture failures (retry; see gotchas). | arrows (or analog stick) move, `select` (OK) swings the sword / talks / confirms in panels, `play` opens the inventory, `info` (options) toggles debug overlays (colliders red, SolidWorld walls cyan), `back` quits or closes a panel (gamepad: A/B confirm/cancel, Y inventory, stick moves menu focus, B never quits; rokubot can't press gamepad buttons) |
| `loading` | Asset-loading demo: a menu of scenes that each load in `GameScene.onLoad()`. "Large local assets" loads every model in `pkg:/models/` plus three large PNGs under a loading screen with a frame-time readout, then lists faces/sizes; "Custom loading screen" builds a 24x14 tile grid a row per frame under a strip-style loading screen. The debug UI (FPS etc.) is on. "Remote assets" downloads two images, a textured d20 .obj and a sound from `baseUrl`, plus `https://picsum.photos/200` (no extension - its type comes from the response's Content-Type; roUrlTransfer follows picsum's redirect) (default GitHub `main`; or serve `examples/loading/remote-assets` locally with `python3 -m http.server 8000 --directory examples/loading/remote-assets` plus `baseUrl=http://<mac ip>:8000/` - macOS may block incoming connections, so allow it when prompted, or use `npx http-server examples/loading/remote-assets -p 8000`) and lists each file as `network` or `cache`; a relaunch should show every remote file as `cache`. "Failure" shows failed loads. A "Clear download cache" menu button resets it. `--param scene=LocalAssetsScene|CustomScreenScene|RemoteAssetsScene|FailureScene` skips the menu. | `up`/`down` + `select` in the menu, `back` returns to the menu |
| `visualnovel` | "The Mutiny": a short sci-fi visual novel (title with Continue/New Game/Credits and "Endings found", then a background, two portrait cards, a typewriter text box and choice buttons). Saves to the registry (`bge-visualnovel`), which `--deleteDevChannel` doesn't clear - to see a fresh install, break into the debugger and run `r = CreateObject("roRegistry") : r.Delete("bge-visualnovel") : r.Flush()`. `--param node=<id>` (plus `flags=`/`items=` comma lists) starts at a node with saving off, e.g. `node=confrontation items=relayTap,navLog,accessRecord`. Pressing OK repeatedly plays through on the first choice each time and reaches an ending in about 60 presses. Ctrl-C into the debugger lags a second or two, so it's no good for catching a short loading screen. | `select` (OK) finishes typing / reads on / picks the focused choice, `up`/`down` move focus, `info` (`*`) or `up` while reading opens the backlog (`up`/`down` scroll, `back` closes), `back` returns to the title (quits from the title) |
| `controller` | Multiplayer input demo: a QR code and URL (`http://<roku ip>:8888`) for phone/browser controllers, and one square per player. The debug overlay is on at launch, so the input window shows each player's remote or gamepad with held buttons and sticks highlighted. To act as a browser controller without the user, open the URL in the built-in browser and drive the page's own globals with JavaScript: `document.getElementById("btna").dispatchEvent(new MouseEvent("mousedown"))` (and `mouseup`), `sticks["1"] = {x, y}; send()`. The page's B button counts as Back (`buttonAliasToName`), which quits the demo. Breaking into the debugger drops the browser's WebSocket and clears its held state, and pausing/resuming repeatedly has exited the app, so verify input without pausing. | arrows/stick move the square, `info` (options) toggles the debug overlay, `instantreplay` switches the input panel between pictures and text, `back` quits, `rev` flashes player 2's ship |
| `fighter` | "Ironyard Brawl", an SF2-style fighting game (#295): title menu (Arcade vs CPU / 2 Players / Training / CPU level), character select (left/right picks a fighter, up/down one of its 2 colours, an attack button locks it in), VS splash, best-of-3 fight with HUD, announcer, music, specials, throws, knockdowns. Deep link: `--param scene=fight mode=cpu|versus|training p1=blaze:0 p2=frost:1 (blaze, frost, bruno, nova) cpu=1-3 dummy=stand|crouch`, `scene=select`. A Controllers screen sets which controller is P1/P2 (else whoever presses first on select is P1). Fight screenshots are often black: break into the debugger and screenshot while paused. Motions work from rokubot with `press down right rewind --delay 0.04` (fireball), `press right down right play --delay 0.04` (uppercut), `press down left fastforward --delay 0.04` (cartwheel). Real-time play is for the user. | arrows move/jump/crouch, `rev`/`play` light/heavy punch, `select`/`fwd` light/heavy kick, `back` pauses (and returns from select to title), `info` (`*`) cycles debug info: FPS, everything + colliders, off (gamepad: X/Y punch, A/B kick) |
| `flightSim` | Biplane flight sim over voxel terrain (#655): an island (`DrawableVoxelTerrain`, 512 map) with a ring course, chase camera that rolls with the bank (shear pitch), HUD with rings/time/speed/altitude and a next-ring pointer. Flies level by itself and crashes into a hill within ~15 s with no input (respawns after 2.5 s). Runs in brs-cli: `script -q /dev/null node_modules/.bin/brs-cli <zip> -e -s /tmp/shot.png` with Ctrl+S (`printf '\x13'`) piped in saves a screenshot, and `rokubot --host 127.0.0.1 --password x press ...` drives it over ECP. On a device: `--param debug=1` (FPS panel; captures can come back black, retry or break into the debugger), `profile=1` (`FLIGHT` stage-time console lines), `quality=0-4`, `draw=`. | d-pad banks/pitches (down = nose up), `select` (OK)/`fwd` throttle up (hold), `rev` throttle down, `info` (`*`) inverts pitch, `instantreplay` restarts the course, `back` quits (gamepad: left stick, RT/R1/A faster, LT/L1 slower, right stick throttle, X invert, Y restart) |
| `navigation` | `BGE.NavGrid` pathfinding demo (#434): a top-down maze with four brown doors (closed at launch) and four coloured agents that chase a yellow flag along smoothed A* paths (drawn as lines with waypoint dots). Each agent steers straight at the flag when it can see it. Once all four arrive, the flag hops to a random floor cell, so it keeps moving with no input. The HUD shows each agent's mode (`path`/`direct`/`here`) and last search (`status`, cells expanded, frames it took). Ran on brs-desktop at 127.0.0.1. | arrows move the flag (it can go inside walls: the goal snaps to the nearest open cell), `select` (OK) opens/closes the doors (rebuilds those cells, everyone re-plans), `play` toggles path smoothing (off shows a waypoint per 10px cell), `instantreplay` shows blocked cells (walls grown by the agent radius) in red, `info` (`*`) hides/shows the path lines, `back` quits |
| `thirdPerson` | "Night of the Barrow King", a souls-like third-person 3D action game (#385): a knight re-rendered from Flare's Blender sources (16-direction `DrawableOrientedSprite`) with a chase camera. Opens on a title screen: the splash's key art with a row of items along the bottom (Continue when saved / New Game / Options / Controls (remote picture + phone-controller QR) / Credits; `left`/`right` move, `select` picks); the game saves to the registry (`nightOfTheBarrowKing`, not cleared by `--deleteDevChannel`) on arriving in each scene, resting at a bonfire (OK beside one), dying and a boss's death. Deep links skip the title and don't save (`save=1` loads the save and keeps saving; `bonfire=town|graveyard|crypt1|crypt3|forest|keep` wakes beside one; `die=<s>` kills the knight after that long and `coins=<n>` sets coins, for testing death and the dropped-coins marker; `gear=<id>,...` gives and equips gear, `items=<id>,...` gives items (ids in `Items.bs`), `health=<percent>` starts wounded, for testing draughts and the inventory; `assetBase=<url>` downloads the music and the forest's goblin/hobgoblin/werewolf sheets from there instead of `main` (they aren't in the zip: `examples/thirdPerson/remote-assets/` on raw.githubusercontent, cached; e.g. `https://raw.githubusercontent.com/markwpearce/brighterscript-game-engine/<branch>/examples/thirdPerson/remote-assets/`), `music=0` turns it off, `sfxLog=1` prints each sound effect; `[audio]` console lines show each track's URL and the player's status (`start of play` / `music failed`); rokubot can't hear, so ask the user to listen; read the save in the debugger with `print CreateObject("roRegistrySection", "nightOfTheBarrowKing").Read("save")`): `scene=town` (`--param at=<col>,<row>,<heading deg>` to start elsewhere in `src/maps/town.txt`); its south gate leads to the graveyard (`scene=graveyard`), then the crypt (`scene=crypt`, `level=1-3`, `level=4` the three-storey Black Keep past the orc camp, `storey=0-2` with `at=` for its floor; `slay=<s>` kills the level's boss after that long); the Barrow King's death (crypt 3) is the ending: two banners, the keep with Lord Aldric talking first (OK, OK, OK), then the title screen rolls the credits (OK skips) and shows its menu with Continue focused, which wakes in town. `ending=1` plays it from the Deep Tomb's bonfire (the King dies after a second); add `save=1` so the finished game is the save (without it nothing is saved, so the title after the credits has no Continue); the north gate behind the keep (town cell 21,1; `at=21,5,0` faces it) leads to the optional forest (`scene=forest`, six small glades walled by hedges, `src/maps/forest_<glade>.txt`: `level=1` the edge, 2 the hollow, 3 the clearing with the `forest` bonfire, 4 the werewolf's dell, 5 the camp's approach, 6 the orc camp with the Orc Chieftain; a digit in a map is a gap to that glade; `backTrees=<0-1>` sets how much of the forest behind the hedge has trees, `hedge=0` leaves it out, `slay=<s>` with `level=6` kills the chieftain after that long to check his rewards and banners, `trees=0` for measuring); `scene=field` is the combat test field (`enemies=<n>` caps how many at once, `types=goblin,hobgoblin,werewolf` picks which spawn, from `EnemyTypes.named()`). Health and stamina bars are top left; no control hints on screen (the pause menu's Controls page shows them, `back` then `down` `down` `select`); the knight's state (`idle`/`run`/`attack`/...) shows top right only at the last debug level (`info` twice, with `--param debug=1`). Pause → Inventory (`back` `down` `select`) equips gear; the merchant is Old Tobias behind the counter of his shop (`scene=shop`, or the town's `S` building; hold `up` about 1.5 s to the counter, then OK, OK, OK, OK opens his shop). Screenshots often come back black; break into the debugger and screenshot while paused. On the simulator (127.0.0.1) the graveyard runs at ~1 s a frame and screenshots lag the game by several seconds, so wait 5-10 s after each key before trusting a capture. | D-pad moves relative to the camera, `select` (OK) attacks, `play` blocks while held, `fwd` parries, `rev` dodges, `back` opens/closes the pause menu (and leaves its Options/Controls pages), `instantreplay` locks onto the enemy in front (or recenters the camera with none), `info` (`*`) drinks a healing draught (and with `--param debug=1` also cycles the debug panels and entity details) (gamepad: Y drinks, left/right stick move/orbit (a flick switches lock-on target), X attack, L1 block, B parry, A dodge, L2 lock-on/recenter) |
| `firstPerson` | DRIFT PROTOCOL: opens on a title screen (Continue/New Game/Level Select/Options/Credits/Quit; any MainScene launch param like `level=` skips it, and such runs don't save progress to the registry's `driftProtocol` section). Spaceship shooter on `BGE.roomsFromData()` room levels (#477): a seven-level campaign (#939: ship, hangar, habitat, coolant, reactor, command, core; `src/levels/*.json`; core ends with the ARCHON boss and a self-destruct escape, #943), shoot hovering drones (3 hits each) to open each level's exit, walk into it for the next; after the last, a win screen; health 0 is "YOU DIED". Four guns (pistol to start; shotgun, rifle and machine gun picked up on levels 1-3, plus ammo boxes). `level=<1-7>` starts at a level, `weapons=all` carries every gun with full ammo and `weapon=<pistol|shotgun|rifle|machinegun>` holds one, `health=`/`ammo=`/`reserve=` set what you start with (the held gun's rounds), `keys=red:blue` starts holding keycards (#940: health packs, ammo crates, regen stations, keycard doors on every level (the ship's one locks its loop's far end), up to three chained red/blue/yellow ones from the reactor on), `quality=<0-4>` pins the quality (benchmark at `quality=2`), `bossHealth=`/`boss=0`/`escape=<s>` tune ARCHON's fight and the escape. `ending=1` plays the ending cutscene (the ship flies off, the core blows; OK/Back skips) then the epilogue. Real-time, so use `tour=1` (walks the level's tour, no damage) for screenshots and perf, `at=<x>,<z>,<headingDeg>[,<floorY>[,<pitchDeg>]]` (metres) to stand somewhere, `drone=0` for one drone, `drones=0` for none, `fly=1` for a free camera, `where=1` to print the position, `perf=1` for PERF lines (and gun bake times), `restart=<s>` to restart the scene every s seconds (watch `textures --watch` for leaks), `splash=0`. Headless in brs-cli (no simulator app needed): run it under a pty (Ctrl+S, `\x13`, saves the `-s` screenshot only from a TTY), pass params with `-k` (it splits on commas, so write `at=9.5:-13.2:90:3`), drive it over ECP at 127.0.0.1 (`press home` quits brs-cli; held keys don't seem to register, so start where you want to look). ~0.5-0.9 s a frame. | `up`/`down` walk, `left`/`right` turn, `select` (OK) fires (and restarts on the win/death screens), `replay` reloads, `fwd`/`rev` next/previous gun, `back` opens the pause menu (Resume/Options/Quit to Title/Quit; goes to the title screen from the win/death screens) (gamepad: left stick walks, right stick turns, R2 fire, X reload, R1/L1 next/previous gun) |

**rpg gotchas.** rokubot can't hear anything: for music or sound changes, smoke-test that each scene loads (watch the console for `Game.musicPlay() - No file exists`), then ask the user to listen. Always `cd examples/rpg && npm run package` and sideload that zip with `--deleteDevChannel`: a stale sideloaded build once reported "A scene named SewerScene hasn't been defined". `--deleteDevChannel` does **not** clear the registry, so saves persist between sideloads (deep links never read or write the save; the title screen's Continue does). A black capture is a capture failure: break into the debugger (`console --send $'\x03'`) and screenshot while paused to see the real frame. With no `spawn=` (or an unknown one), a deep link arrives at the area's first-defined spawn (e.g. `fromN` in the antechamber, right under a locked door) - pass `spawn=fromS` etc.
