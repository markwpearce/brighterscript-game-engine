# firstPerson: gun feel (#944)

Make the firstPerson rifle feel good to fire: sound, visible shots, impacts and feedback, at
today's frame rate on a Roku Ultra and Express. Weapons stay as they are (more weapons: #945).

## Today

- No sounds in the example at all.
- Fire: a 60 ms hand-drawn star flash (`Gun.flashRegion()`), a small sprite kick, hitscan.
- Hits: the crosshair turns `hitColor` for 0.15 s (`Gun.hitMarkerSeconds`, `Hud.bs`); drones
  flash white, and burst into particles on death (`ParticleBurstPool`).
- Misses: nothing.

## Design

### GunEffects entity

New `Entities/GunEffects.bs` owns the effect pools and sounds, so `Gun.bs` (~1000 lines) only
gains calls into it. MainScene adds it and hands it to the gun (and the shared burst pool).

- `shot(muzzle as Vector, hit as Vector, hitKind as GunHitKind)`: tracer, impact burst, impact
  sound. `GunHitKind` is an enum: `None` (nothing in range), `Wall`, `Drone`, `Kill`.
- `fired()`: one of the three fire sounds, at random.
- `emptyClick()`, `reloadStarted()`: their sounds.

`Gun.fire()` keeps its hitscan; it adds the hit point (`eye + aim * best`, or the range's end)
and the muzzle's world position (the camera-space muzzle offset through the camera's basis).

### Sound

Mono WAVs in `src/sounds/`, built by `tools/prepare-gun-feel.js` (through `scripts/audio.js`'s
`buildSfx()`, as `npm run audio -- sfx`) and credited in the example's `CREDITS.md`:

| Sound | Source | License |
| --- | --- | --- |
| `fire_1..3` (one at random a shot) | q009's Sauerbraten weapon sounds: `minigun.ogg`, `minigun2.ogg`, `minigun3.ogg` (0.4-0.5 s) | CC-BY-SA 3.0, Q009 |
| `empty` | q009: `outofammo.ogg` | CC-BY-SA 3.0, Q009 |
| `reload` | [Gun reload sounds](https://opengameart.org/content/gun-reload-sounds): `assaultriflereload1.wav` (1.56 s) | CC0 |
| `hit_wall` | Kenney Impact Sounds: `impactMetal_light_000.ogg` | CC0 |
| `hit_drone` | Kenney Sci-Fi Sounds: `impactMetal_000.ogg` | CC0 |

The trimmed sounds from CC-BY-SA sources stay CC-BY-SA (as the textures already are).
`reloadSeconds` follows the trimmed reload sound's length if it's within 1.2-1.6 s; past
that, the sound is cut to fit.

- Fire and reload on channel 0: at 5 rounds a second each shot cutting the last one's tail is
  fine.
- Impacts on channel 1 when `game.getSoundChannelCount() > 1`; on a one-channel device they're
  skipped, so they never cut the fire sound.
- Firing empty plays `empty`, then starts the reload, which plays `reload`.

### Tracer

A pool of 4 tracers (no allocation per shot), each 3 small camera-facing glow billboards
(DroneShot's glow, tinted yellow-white), drawn after the rooms (`NO_ROOM`) like DroneShot. A
tracer slides from the muzzle to the hit point in ~60 ms, then disables. With nothing in range
it runs to the range's end, fading. If all 4 are busy, the oldest is reused.

### Impacts

From the existing `ParticleBurstPool`, presets built once:

- Wall: ~6 small sparks thrown back along the reversed shot direction.
- Drone: ~8 orange-white sparks, on top of its white flash. The death burst is unchanged.

No decals: their cost would grow with every hit.

### Muzzle flash

Replace the hand-drawn star with three frames of "Muzzle Large Fire" from Reactorcore's
[Muzzle Effects](https://opengameart.org/content/gun-muzzle-flash-effects-fire-and-ion-and-melee)
pack (CC0). `tools/prepare-gun-feel.js` (sharp; no ImageMagick) takes the pack's three frames, rotates them to point
from the muzzle's rest screen position towards the crosshair (a fixed angle, measured from the
rest pose), and saves `src/images/muzzle_1..3.webp`. Each shot shows one at random, ~1.5x
today's size. The flash's 60 ms also lifts the gun's tint (already per frame, no bake).

### Recoil and shake

- Stronger sprite kick.
- View kick: the camera pitches up ~0.6° a shot, easing back over ~150 ms.
- Shake: a short decaying jitter per shot, stronger on a kill.

Both are a `ViewKick` (pitch and yaw offsets) the gun advances each frame. Entities update
newest first, so the gun runs before the Player, which applies the camera, and the renderer sets
the camera up before any draw hook: so the Player (or the scene, flying) adds the kick when it
applies the camera. The controls' yaw and pitch never change, so aim, movement and AimAssist
never see it.

### Spray

Shots aren't pixel perfect: each goes in a random direction inside a cone round the aim (after
AimAssist bends it). The cone blooms with sustained fire: ~0.3° for the first shot after a
pause, ~0.35° wider each shot after, at most ~2.3°, easing back to the base in about half a
second off the trigger. The tracer and impact follow the sprayed shot. The crosshair doesn't
show the cone (YAGNI for now).

### Hit marker

Keep the colour change and add four short diagonal ticks round the crosshair for 0.15 s on a
hit; a kill shows longer ticks for 0.3 s. The gun tells the HUD which (`hitMarker` grows a kill
flag in the HUD state).

## Cost

Everything pooled or built at load. Measure with `perf=1` on the Ultra and Express holding fire
into a room with drones: done when within noise of today's frame rate.

## Testing

- Rooibos specs (the example's `tests/`) for the pure helpers: the muzzle's world position from
  the camera basis, and tracer stepping (position at a time, done at the end).
- On device: firing, hitting a drone, hitting a wall, missing into open space, firing empty and
  reloading each have clear sound and look.
- `npm run check`, `check:credits`, `check:zip-size`.

## Out of scope

More weapons (#945), the player's own hurt feedback, decals, sounds for drone death.

## Changes after device checks (Ultra)

- **Level kick.** A pitched camera takes the walls' slower path (`BGE.WallsView`): 5-15 ms a
  frame more while firing. The kick is now a small eye rise (2 cm a shot, up to 6 cm) and a side
  to side shake; the view stays level. Any camera motion still stops the walls replaying a still
  frame, so standing and firing runs ~30 fps against ~60 idle on the Ultra; kept by choice.
- **Muzzle flash** sits at the barrel tip, half see-through, 0.45 m. **Tracer** glows 0.32 m,
  soft and round, starting 1.5 m out (a glow at the muzzle filled the view); sparks are line
  streaks, sized to show at corridor range.
- **Muzzle light** (Medium and up): a warm point light (6 m) at the muzzle while the flash
  shows, ~1-2 ms a frame while firing (the walls in view re-shade). The gun's bake and tint
  leave it out.
- **Drone bolts** read as phaser bolts: a ~1 m bright red-violet streak of glows, an 80 ms pink-white starburst at the drone's nose, a phaser sound on
  firing, a fizzle and sparks on a wall, a hit sound on the player (Kenney sci-fi and impact
  packs, CC0). Drone sounds play on channel 1 only, fading with distance; gameplay unchanged.
- Sounds total ~215 KB (budget raised to 240 KB) with the drones' wake and death sounds (qubodup, CC0).

