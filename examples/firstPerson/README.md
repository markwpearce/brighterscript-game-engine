# DRIFT PROTOCOL

A first-person spaceship shooter on BGE room levels (#477): a seven-level campaign (#939) from
a drone-held freighter, where your shuttle waits on the launch pad, to the Meridian: its
docking hangar, a habitat, the coolant tunnels, a reactor and a command deck, and last Central
Processing, the data-centre section ARCHON jettisoned, where you fight ARCHON itself (#943).
Shoot every drone (three hits each), rammer and tracked heavy to open a level's exit, a lift or
hatch, then walk into it for the next level, keeping your health, guns and ammo; destroy ARCHON
and get back to your ship before the section blows, and the campaign is won. You start with a pistol and pick up a shotgun, a rifle and a machine gun on the way, and
boxes of ammo for them. Health packs, ammo crates (a magazine for whichever carried gun needs
one), regen stations and keycards lie about too, and some doors need a keycard. The design is in
`specs/2026-12-04-first-person-shooter-design.md`.

## Title screen and options

The channel opens on the title screen (#947): Continue (the furthest level reached, with the
health and guns it started with), New Game, Level Select (any level reached), Options, Credits and
Quit. Back quits from the title screen. Options sets look sensitivity, invert look, aim assist
(Off/Low/Medium/High), sound volume, music on/off and render quality (Auto, or a pinned level), and shows the
phone/browser controller's address. Options and progress are saved in the registry, section
`driftProtocol` (`src/source/Menus/ShipSettings.bs`). Launch params like `level=` or `tour=` skip
the title screen for testing, and such runs aren't saved as progress. The key art is made into the
splash, icons and title background by `tools/prepare-title-art.js`.

## Music

The title screen and briefings play an ambient track, and each level a techno one. The tracks
aren't packaged (they'd put the zip over the simulator's 7 MB cap): `src/source/ShipMusic.bs`
downloads them from `remote-assets/music/` on the repo's main branch and caches them, so a level's
music starts once it arrives. `assetBase=<url>` fetches them from somewhere else, e.g. a branch.
`node tools/build-music.js <dir>` builds them from the downloaded originals (see
`remote-assets/music/CREDITS.md`).

## Story

Before each level Commander Vance briefs you over the radio, then ARCHON, the *Meridian*'s AI,
cuts in (`src/source/Scenes/BriefingScene.bs`, text in `src/source/Comms/Briefings.bs`, from
the mission script on #941). OK shows the rest of the text at once, then deploys; Back skips.
Back on the pad after ARCHON falls, a short cutscene plays (`src/source/Scenes/EndingScene.bs`,
a `BGE.Cutscene`, #1092): your starfighter lifts off and flies past the camera, then the
processing core blows and the section's wings drift apart, dark. OK or Back skips it. Then
comes the epilogue, then the run's final stats: time, enemies destroyed and deaths (counted from
the level a Continue starts on). A retry after a death skips the briefing,
and so do runs not started from the title screen; `briefing=<level>` opens one,
`briefing=end` the epilogue, and `ending=1` the ending cutscene before it.

Each level hides a crew log, a datapad (`type: 'log'` in a level's pickups, one at most): walking
over it pauses the game and opens it to read (`src/source/Comms/CrewLogs.bs`). Logs found are
saved (registry `driftProtocol`, kept by a new game; test runs don't count) and can be read again
from Crew Logs on the title screen; the final stats count them. `foundLogs=1` marks them all
found.

## Run it

From the repo root, `npm run run-example -- firstPerson [key=value ...]` builds, sideloads and
launches it on your Roku (see the `rokubot-examples` skill). On a Roku Ultra at Medium quality its
tour runs at about 18-21 fps depending on the level (measured before the levels grew for #1083);
on an Express at Low, about 12 fps in the hangar and 10 in the command deck and the core.

## Controls

| | Remote | Gamepad / browser controller | Laptop browser |
| --- | --- | --- | --- |
| Walk | Up / down | Left stick | WASD / arrows |
| Turn | Left / right | Right stick | Mouse (click the page to capture it) |
| Fire | OK (hold to repeat: machine gun) | R2 | Left click |
| Reload | Replay | X | R |
| Next / previous gun | Fast-forward / rewind | R1 / L1 | E / Q, or 1-4 to pick one |
| Pause menu | Back or `*` | Back | Tab or P |
| Debug info (next level) | Play | Select | `` ` `` |
| Menus | D-pad, OK | Left stick, A | Mouse and left click, or WASD (A / D step an option like left / right), Enter |

Pause offers Resume, Options (the title screen's), Quit to Title and Quit. Options shows the
phone/browser controller's address, `http://<roku ip>:8888`. Open that page in a browser on
the same network to play with its two sticks and Fire / Reload / Prev gun / Next gun / Back buttons. In a laptop
browser, click the page to capture the mouse for mouse look (Esc lets it go); `mouse=<radians
per pixel>` sets the sensitivity (default 0.002). Whether a browser allows that capture on the
plain `http://` page hasn't been checked yet. In a simulator with mouse capture (brs-engine's
`mouse_controls`), click the game itself instead: the same keys work, except that Tab isn't sent
and the arrows turn. On the win and death screens OK restarts and Back
goes to the title screen.

While the mouse is captured it works every menu too, the pause menu and crew logs included: moving
it brings up an arrow (`src/source/Menus/ShipCursor.bs`), whatever it's over takes focus, and a left
click presses it. Click an option's left half to step it back, its right half to step it on
(`ShipOptionRow.bs`). A click also moves a briefing on. The next d-pad press or WASD step hides the
arrow, and with no menu up the mouse looks round as before.

Play (or a gamepad's Select) steps through the debug views (`src/source/ShipDebug.bs`), then
back to Off: FPS and memory panels; + the input panel (raw stick values); + the aim assist's
rings round each drone (the target's red) and a panel naming the target; + the player's room
and position on that panel and the occlusion overlay. The panels sit top right, inside the
title-safe area, and only exist while shown. It doesn't step while the pause menu is open.

## Launch params

`level=<1-7>` starts at that level of the campaign (1 the ship); `health=<n>` starts with that
much, `weapons=all` with every gun and full ammo, `weapon=<pistol|shotgun|rifle|machinegun>`
holding that one, and `ammo=<n>` (in the magazine) / `reserve=<n>` (carried) with that much for
the held gun (a death replays the level with what it started with);
`bossHealth=<n>` gives ARCHON that many hit points (default 100), `boss=0` leaves it out, and
`escape=<s>` sets the self-destruct's seconds (default 45);
`keys=<colour>[:<colour>...]` starts holding those keycards;
`at=<x>,<z>,<headingDeg>[,<floorY>[,<pitchDeg>]]` (metres; `:` works between them too, for
brs-cli's `-k`, which splits on commas) starts there; `tour=1` walks a loop
through every deck (no damage, ignores input); `spin=1` turns on the spot; `fly=1` swaps in a
free camera with no collision (fast-forward/rewind or R1/L1 raise and lower it, replay or Y
resets, and replay also reloads); `where=1` prints the room and position each second and starts the debug cycle at its last level;
`drones=<n>` places only the first n drones (0 for none) and `drone=<i>` only drone i (from 0); `assist=0` turns aim assist off; `gun=0` hides the gun and `gun=model` draws the live model instead of
the baked sprite; `gunShade=1` / `gunLight=0` light it with the ship's lights / bake it unlit;
`gunTint=0` stops tinting it each frame by the light at the eye; `gunRelight=1` also draws it again within a room after a turn or move (Medium and up); `gunArms=0` hides the arms holding it (not drawn with `gun=model` either); `flashHold=<s>` keeps each muzzle flash up that long (to look at it);
`quality=<0-4>` (overrides the Quality option; default by device: its seeded level capped at High, so High on a recent Roku Ultra and Low on an Express); `debug=1` starts the debug cycle at its panels and `aimDebug=1` at its aim assist level; `perf=1` PERF console lines and gun
bake times; `restart=<s>` restarts every s seconds (to check a restart frees the last visit's
bitmaps, with `rokubot textures`); `fit=stretch`; `splash=0`.

## How it works

The guns' textures and the skybox are rebuilt with `tools/prepare-assets.sh` (needs ImageMagick; set
`GUNS_DIR` to the downloaded pack). The skybox alone: `tools/make-skybox.sh`. The guns' sounds and the
pickup chime: `node tools/prepare-gun-feel.js` (needs ffmpeg; set `SHOOTER_DIR` to the folder
holding the sound packs, see the script; without it, it only remakes the pistol and shotgun
shots from the machine gun's takes; the rifle's shot is made by hand). Each gun's muzzle flash frames
(`src/images/flash_<gun>_1-3.webp`): `node tools/make-muzzle-flashes.js`.

Each level is `src/levels/<id>.rooms.json`, a room level file (the engine's `docs/room-levels.md`;
metres, 32 world units each), in the order `src/source/Level/Campaign.bs` lists them.
`ShipLevel` (`src/source/Level/ShipLevel.bs`) loads it with `BGE.RoomLevels.fromFile()` and reads
the game's data from it: the level's `title`, `objective` and `tour` properties, and its objects:
the player's `spawn`, the `exit` (the room that ends it), the `light`s and `ambient` light, the
enemies (`drone`, `rammer`, `heavy` and their variants `bobber`, `gunner`, `striker`, `spreader`), ARCHON (`archon`, with its fabricators' `spawns`), `pickup`s (health packs, ammo crates, keycards, regen
stations, guns and boxes of one gun's ammo), locked `door`s and `prop`s (a still model, `Prop`:
your shuttle, `src/models/starfighter.obj`; static and idle like thirdPerson's houses, its mesh
drawn as an impostor). Rooms whose properties say `"space": true` are
untextured sky rooms outside the hull, so the skybox shows past the launch pad's and docking bay's railings and the command deck's windows;
`"solid": true` closes a room like one (the low plinth under your shuttle in the hangar's
docking bay, so nothing walks through the model); `"sky": true` leaves a room's ceiling open (the hangar). The habitat's atrium and observatory dome have glass roofs instead: their ceiling texture, `src/textures/glass_roof.webp`, is clear between the frame's beams, and the skybox (drawn before the level) shows through.

All seven are built by the engine's `bge-rooms` tool: `npm run levels` runs
`node ../../tools/rooms/cli.mjs build tools/levels/<id>.js -o src/levels/<id>.rooms.json` for each.
`tools/levels/<id>.js` describes each with the tool's level-script helpers (rooms,
areas with crates, consoles and pillars cut out of them, flights of stairs, ramps, windows and wall
decals, polygons) and `tools/ship-objects.js`' shapes (`octagon()`, `roundRoom()` with flat sides
facing the compass points for doors, and `curvedHall()`, a ring's slice in a few rooms), and ends
with `shipLevel()` (`tools/ship-objects.js`), which turns the level's player
start, lights, drones, pickups, doors and tour into the file's objects and properties.
`npm run validate` checks each file is what its script builds.
Each level has two ramps (`ramp()`, one room with a sloped floor each): the ship's up to the crew deck and
the bridge, the hangar's to the gantry and the freight lift, the habitat's down to the lab and up
to the crew deck, the coolant tunnels' down to the settling chamber and the turbine door, the
reactor's down to the steam duct and up the control platform, the command deck's up to and down
from the officers' rooms, and Central Processing's down to the backup array and up to the
fabrication floor. `shipLevel()` stands pickups on a ramp's slope; enemies' and lights' `y` are
heights over the ship's base, so raise them with a raised room. Props sit against walls where
they can: one in the middle of a room cuts it into four rooms, and the walls stage pays for each
room in view. Their textures are mutantleg's CC0 Zortch packs, converted by
`ZORTCH_DIR=<folder> node tools/prepare-level-textures.js` (see [CREDITS.md](CREDITS.md)).

You walk the ship as `Player` (`src/source/Entities/Player.bs`): 0.35 m radius, eye at 1.6 m,
steps up to 0.6 m, gravity for bigger drops. Its body is a walking `BGE.RoomBody`: it moves room
to room only through openings it fits (sill no higher than a step, head clear), never into a
space room or a locked door, and slides along walls and round door jambs. Left stick or d-pad
up/down walks, right stick or d-pad left/right turns.

There are four guns, each a model from drummyfish's Oldschool AFPS Weapons (`src/models/`, see
[CREDITS.md](CREDITS.md)), set out in `src/source/Entities/Weapons.bs`:

| Gun | Fires | Damage | Magazine / most carried | Reload |
| --- | --- | --- | --- | --- |
| Pistol (`pistol.obj`, 58 faces) | a press | 1 | 12 / endless | 1 s |
| Shotgun (`shotgun.obj`, 46) | a press, 8 pellets in a 4° cone, 25 m | 1 a pellet | 6 / 30 | 1.3 s |
| Rifle (`rifle.obj`, 50) | a press, every 0.45 s, no spray | 3 (a drone in one) | 8 / 40 | 1.6 s |
| Machine gun (`machinegun.obj`, 78) | held, 10 a second, spraying wide | 1 | 50 / 200 | 2 s |

You start with the pistol and find the others on the way (the shotgun in the ship's engine hall,
the rifle in the hangar's depot hall, the machine gun on the habitat's ring walk: each a few
rooms into its level, after a fight or two without it), each with a magazine and some spare,
then boxes of ammo for them (`FloatingPickup.bs`: walk into one; a full reserve leaves it lying).
Miss a gun and, until you have it, any level with boxes of its ammo turns the first into the gun
(`src/source/Level/MissedWeapons.bs`). A gun picked up comes straight to hand. Fast-forward / rewind, R1 / L1 or, on the browser page, E / Q
step through the guns carried, and its 1-4 pick one; the gun drops out of view and the next comes
up (0.4 s). Fire with none left in a gun clicks and changes to one with rounds (the pistol never
runs out). The shotgun's pellets each trace their own ray, so up close all eight down a drone at
once. Each gun's aim assist bends a shot onto a drone from its own angle (the rifle furthest,
the machine gun least). Guns and ammo carry on to the next level, and a death replays the level
with what you had at its start.

The gun in hand (`src/source/Entities/Gun.bs`) is its model in the engine's view layer, bottom
right. It's drawn once into an image and tinted each frame by the light falling
on the eye, so it brightens and darkens as you turn and walk. At Medium quality and up the
image is lit by the ship's lights as they fall on the eye, and drawn again (about 40 ms on a
Roku Ultra) as soon as you step into a room whose strongest light is another one (stair steps
and doorways share their neighbours'; at most once every 0.3 s, for lingering in a doorway),
the new image fading in over the old (0.8 s standing, 0.3 s at walking pace), so it takes on
each area's light; changing guns draws the next. At Basic and Low it's drawn flat, once, and the tint alone lights it. With
`gunRelight=1` it's also
drawn again within a room once the view has turned (60° / 45° / 30° at Medium / High / Ultra)
or you've moved (5 / 3 / 2 m), at most every 3 / 2 / 1 s.

Arms hold it: a pre-rendered image per gun (`src/images/arms_<gun>.webp`), drawn over the gun
and moving with it, lit by the same light (not with `gun=model`, which tips as it moves). Each is rendered from DJMaesen's FP Arms rig (see
[CREDITS.md](CREDITS.md)) by `tools/render-arms.py`, seen from the eye with the gun held out, so
one image covers the arms behind the gun and the fingers in front of it. The script cuts the
rig down (30% of its faces), flat shades it with a 256 px texture to match the gun, and crops
each image to its pixels, writing the crop to `src/images/arms.json`. A pose (`POSES` in the
script) is the gun it holds, where the shoulders sit and, per hand, a wrist point and finger and
"palm" directions in the gun model's own space (the rig's fingers curl across the palm
direction: see the script), an elbow direction and finger curls. A new gun needs its entry in
`GUNS` (as it's held: the same scale, rest and yaw as its `Weapons.bs` entry) and a pose named
after it. With Blender 5:

```
Blender -b FPS_Arms.blend --disable-autoexec --python tools/render-arms.py -- [--pose shotgun] [--preview --scratch <dir>]
```

`--preview` renders the gun in too, from the eye and from the side (`ARMS_COLOUR=1` colours the
left arm blue and the right red), to pose by. To pose by hand instead, `--pose shotgun --save
<file>.blend` saves the posed rig with the gun and the eye's camera. Move the `R_IK` / `L_IK` hand
controls, the `R_Pole` / `L_Pole` elbows and the finger bones in Blender, looking through the
camera, and save. Running the script on that file renders its pose as it is; `--print-pose` on it
prints the pose as a `POSES` entry to paste in, so a later render from `POSES` keeps it (and the
gun's new rest, if you moved the `Gun`, for `GUNS` and `Weapons.bs`). The saved file has an Empty at each muzzle (`Muzzle`,
`Muzzle.001`, on the `Gun`): move them to where the flashes should go and `--print-pose` prints
the `muzzles` for `GUNS` and `Weapons.bs` too. The gun bobs while
walking, kicks with a 60 ms muzzle flash on each shot (its own frames, one of three at random at
each of its `muzzles`, so the shotgun flashes at both barrels; lighting the gun) and dips while
reloading. R2 or OK fires, X or replay reloads from the reserve (firing
empty clicks, then reloads). Each shot has its gun's sound, kicks the view up a little and shakes
it (the shotgun most, and any gun on a kill), and sprays: it goes a little off the aim, more the
longer you keep firing. `GunEffects.bs` draws a short tracer (a `BGE.TracerPool`) from the muzzle to where it
landed (orange, or blue ion for the rifle), then sparks and an impact sound there (none on a miss). Shots are hitscan from the eye: the
nearest `ShotTarget` (the drones extend it and register with `Gun.addTarget()`) whose sphere the ray
crosses before a wall, floor or ceiling (`BGE.RoomLevel.raycast()`, a walk through the rooms the ray
passes). The HUD (`src/source/Hud.bs`, drawn on the UI canvas inside the title-safe area) shows a
crosshair (red with four diagonal ticks for a moment on a hit, longer ticks on a kill), the drones
left, health, and the gun in hand with its magazine and reserve under a mark per gun slot (tall
for the one in hand, low for the others carried).

Aim assist is `BGE.AimAssist` (see `docs/controller-input.md`), set up in `Gun.bs` and attached to
the player's `FirstPersonControls`. Each frame, before the player's controls update, the scene
calls `Gun.updateAim()`, which hands it the drones still standing and the eye. With a controller's
sticks, the view slows over a drone near the crosshair and follows it a little while you turn.
Mouse look only gets a lighter slow-down, with no following.
A shot within a few degrees of a drone bends onto it. With the remote, which has no look up or
down, the shot also picks the pitch that hits it (DOOM-style vertical auto-aim), so drones above
or below the eye can be hit. Walls block it by the level's `hasLineOfSight()`, the shots' walk,
passed as its `lineOfSight` callback: the drones have no colliders for its raycast to find.

## Pickups, regen stations and locked doors

A level's `pickups` (in `tools/levels/<id>.js`: `{type, x, z, floor?}`) are health packs (+25
health), ammo crates (a magazine for whichever carried gun needs one), keycards (red, blue or
yellow) and regen stations. Walk over a pickup to take it, with a sound, a flash of its colour
and a notice under the crosshair; a health pack or ammo crate stays put while you're full.
Ammo crates float and turn over the floor like the guns and their ammo boxes
(`src/source/Entities/FloatingPickup.bs`): small brass-banded crates built in code
(`buildCrateModel()`), drawn from baked views while small on screen. Health packs, keycards and
crew logs (`src/source/Entities/Pickup.bs`) are upright billboards (`axisAligned`: they turn to you about the vertical only), so the renderer
can leave them parked: 128 px images rendered in Blender, like the shots' plasma and tracer
glows (`Blender -b --factory-startup --python tools/render-pickups.py`, writing
`src/images/pickup_*.png` and `shot_*.png`). A regen station (`RegenStation.bs`) is a pad on
the floor against a wall under a beam of green light, soft at the top, that heals 15 a second
while you stand in it, from 60 health of charge. The beam flickers with sparks rising through it
(faster while it heals), dims as the charge runs down and stays dim once spent; the HUD's health
label reads REGEN while it heals.

Reloading draws from the reserve: the HUD shows the magazine big and the reserve after it, red at
0. Firing empty reloads if there's reserve, else only clicks.

A level's `doors` (`{room, key}`) lock door rooms until you have that keycard: the room is
in `ShipLevel.locked` (rays' `blockedRooms`) and `ShipLevel.closed` (with the space rooms: the
bodies' `blockedRooms`), so the player can't walk into it, shots and drones' sight stop at it,
and drones don't fly through it. `LockedDoor.bs` fills it with a grey slab banded in
the key's colour; walking up with the keycard rolls it up into the lintel and unlocks the room,
without it you hear a buzz and see which keycard it needs. The HUD shows the keycards you hold,
top right. Later levels have more of them, chained: the ship and the hangar one each (the ship's
only stops you walking its loop backwards from the launch pad), the
habitat and coolant tunnels two, and the reactor, command deck and Central Processing three (red,
blue, yellow), each keycard at the end of one stretch and its door opening the next.

## Level pacing

The levels are rooms joined by hallways (bends, curved halls and door rooms, which also break up
the sight lines the renderer pays for), with at most three enemies in a room and one in a
hallway, counting rooms open to each other (a store off a big hall) as one fight. Each level is a few stretches, and difficulty rises through each like a sawtooth: a
stretch starts with a lone drone or two and builds to a room of its toughest kinds, a health pack
or ammo marks the drop into the next stretch, and every peak is harder than the last, the
hardest fight near the exit. The ship has only drones; the hangar adds rammers, heavies and
bobbers, and the variants come in over the habitat, coolant tunnels and
reactor (the spreader first appears there).

The pickup, regen and door sounds are synthesised by `node tools/make-pickup-sounds.js` (`tools/synth.js` is the tiny synth both sound scripts share).

Drones (`src/source/Entities/Drone.bs`, one shared 14-triangle mesh from `DroneModel.bs`, unlit:
lighting them cost more than it gave) hover at the level's `drone` objects. The mesh is
baked once into 48 views (`BGE.ModelSprites`, 96 px, 64 on an HD canvas), and a drone draws as
the nearest one while it's small on screen (`modelSpriteMaxPixels`: always at Basic and Low,
beyond about 4 m at Medium, about 8 m at High, further at Ultra), as a model only up close.
While the player is in another part of the ship they don't move at all. Once the player is within two openings of a
drone's room, it bobs while on screen; within 15 m and in sight, or once shot, it turns alert
with a bark (one of four at random, a heavy's lower: a `Game.addSoundPool()`), closes to 6-8 m, strafes, and fires a slow phaser bolt (`DroneShot.bs`, a `BGE.ProjectilePool`, 6 m/s, 10 damage) every
1.5-2.5 s: a bright red-violet streak of two glows with a pink-white flash at its nose and a phaser sound, sparks where it hits a wall, and a hit sound when it hits you. A drone keeps to its room and the rooms joined to it, clear of the walls (a flying `BGE.RoomBody`). It sees you through glass (and turns alert), but holds its fire until no pane is in the way, since glass stops its bolts; a rammer won't charge through one, and a heavy drives round through a door. Three hits bring one down in a burst of sparks. Down every drone to win; health 0 is death;
either way OK restarts. On the tour (`tour=1`) the player takes no damage.

Two more kinds extend `Drone` (a level's drone entry takes `type: 'rammer'` or `'heavy'`; the
ship has only drones):

- **Rammer** (`Rammer.bs`, a 16-triangle grey dart with red fins, from `EnemyModels.bs`): one hit downs it.
  Alert, it shakes and whines for 0.7 s, then charges at 7 m/s, homing on you but turning at
  only 2.2 rad/s, so a late sidestep makes it overshoot. It blows up within 0.8 m for 20 damage;
  a wall stops it and it winds up again. Shoot it during the wind-up, or dodge.
- **Heavy** (`Heavy.bs`, a 72-triangle robot tank on tracks): keeps to the floor, climbing steps
  up to 0.35 m, drives in to 7-11 m and fires a burst of three bolts every 3.5-4.5 s. After each
  burst the core on its turret's top opens for 2.2 s, an amber plume venting up with a hiss, and only then do
  shots hurt it: five damage downs it (five pistol or machine gun hits, two rifle hits, or a
  close shotgun blast). Other hits ricochet with a ping and no hit marker (`ShotTarget.takesDamage()`), and the first one tells you to wait for the glow.

Variants of them come in level by level (#1083, `EnemyVariants.bs`: the bobber from the hangar,
the gunner from the habitat, the striker from the coolant tunnels, the spreader from the reactor),
each its own colour so you can tell them apart at a glance; the two that hit harder fire red bolts (a second shot pool,
15 damage, `shot_red.png`):

- **Bobber** (green fins): a drone that rises and falls over half a metre either way as it holds
  position or strafes, so it's harder to keep in the crosshair.
- **Gunner** (red fins on a dark body): a drone that fires two red bolts 0.22 s apart every
  2-3 s, but goes down in two hits.
- **Striker** (yellow fins): a rammer with a 0.4 s wind-up and an 8 m/s charge; one that flies
  past you turns round and charges again at once.
- **Spreader** (red turret): a heavy that fires its three bolts together in a red fan, about 11°
  apart; its core opens after each volley just as a heavy's does.

Each kind's views are baked into `BGE.ModelSprites` the first time a level has one. Their sounds
are synthesised by `node tools/make-enemy-sounds.js`. `EnemyFactory.bs` makes them all, at the
level's spawns and ARCHON's.

## ARCHON

The last level's boss (`Archon.bs`, #943): a red eye in a twelve-sided casing with fourteen
cables fanning over the processing core's far wall (`buildArchonModel()`, about 120 triangles,
drawn live; the eye is a 64 px glow, `makeArchonEye()`). It sleeps until you come within 17 m,
then fights in three phases by its health, shown in a bar at the top of the HUD. Each round
it shuts its eye (shots ping off) and builds a wave from the fabricators either side of it:
two drones, then two drones and a rammer, then two of each, one every 1.1 s. Once the wave is
down, or after 18 s, its eye opens for 7, 6, then 5 s and fires one bolt, then spreads of three
and five, and only then do shots hurt it (100 hit points). Reaching a new phase shuts its eye
and starts the next wave at once. It speaks (a random line from `archon_bark_*.wav`) as it wakes, at
each new phase and at about half its eye openings.

When it dies every drone on the section dies with it (`EnemyFactory.shutDownAll()`), and the
self-destruct starts: 45 s on a countdown under a pulsing red screen and an alarm, to get back
to the docking pad where you started (about 50 m, 10 s at a run). Reach it to win; at 0 you're
caught in the blast.

The ship's point lights set each area's mood: a dim cargo bay, cool halls, a warm engine room
and mess, a red bridge, over a low ambient. Lights reach through floors, so the bridge's red
tints the top of the cargo bay below it.

Credits: see `CREDITS.md`.
