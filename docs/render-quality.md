---
title: Render Quality
group: Guides
order: 5
---

# Render Quality

The engine draws at one of five quality levels - Basic, Low, Medium, High and Ultra.
Each level is a bundle of draw-quality settings: how far the camera draws, how many
slices a ground plane uses, how small triangles are drawn, and when billboards can
use a cheaper draw call.

![The same view in examples/flightSim at Basic (left) and Ultra (right): Basic draws fewer, wider voxel columns and fades the far hills into fog much sooner](images/render-quality-basic-vs-ultra.jpg)

## Default: chosen for the device

You don't need to do anything. When your `Game` is created, the engine picks a
starting level from the Roku model it's running on - the newest Roku Ultra models
start at Ultra (older Ultras at High or Medium), a Roku Express at Low, the simulator at Medium.
The level comes from how fast the model's CPU and GPU are, not the UI resolution, so a Roku
Ultra plugged into a 720p TV still starts at Ultra. The engine looks the model up in this order:

1. **Known models**: a table of Roku model numbers and their level.
2. **Trusted families**: model number prefixes whose models are all one class, e.g. every
   `48xx` is a Roku Ultra, so a new Ultra starts at Ultra before the table lists it.
3. **A guess** from the nearest known model number at or below it, falling back to Medium.
   A streaming player guessed from one with the same first three digits (`3943` from `3942`)
   is trusted like the table, unless the known models in that group differ in level. Any other
   guess (`4700` from `4670`, or a Roku TV) starts no higher than Low on a 720p or SD UI.

Texture memory budgets (scratch bitmaps, ground plane bitmaps, the draw distance cap) follow
the UI resolution instead: an HD UI gets less texture memory.

## Hold a frame rate automatically

```brighterscript
game = new BGE.Game(1280, 720)
game.enableAdaptiveQuality()
```

The target defaults to 20fps; pass `{targetFps: 30}` to aim higher. The level drops
quickly if the frame rate falls below the target, and rises about a second after
there's headroom - two levels at once when the frame rate is at least double the
target. Keep it within a range with `minLevel`/`maxLevel`:

```brighterscript
game.enableAdaptiveQuality({minLevel: BGE.RenderQualityLevel.low, maxLevel: BGE.RenderQualityLevel.high})
```

The debug FPS display (`game.enableStandardDebugUi()`) shows the current level.

### Per scene

A scene can hold its own frame rate and range, in force while it's the current scene.
Set its `qualityOptions` in `new()` or `onCreate()`; fields it leaves out use the game's:

```brighterscript
sub new(game as BGE.Game)
  super(game)
  m.name = "TownScene"
  ' a busy scene: settle for 16fps and a richer view
  m.qualityOptions = {targetFps: 16}
end sub
```

The options apply once the scene has loaded (after `onCreate()`), and the next scene's
replace them. `minLevel`/`maxLevel` move the level into range straight away.

### When the camera stops

A still camera lets the renderer reuse cached drawings, so there's usually plenty of
headroom. Once the camera has been still for `stillCameraSeconds` (0.2), quality climbs
straight up by the measured headroom - a level per doubling of the frame rate over the
target, or right to the top when frames come at the display's refresh rate - usually
within a second. When the camera moves again, the level drops straight back to the one
that held the last time it moved, before that first moving frame draws. Then, if frames
still fall short, it steps down after just 0.3s of frames, by a level plus one per halving of
the frame rate under the target, and keeps doing that until moving frames hold the
target. Together these drop at most `cameraMoveMaxStepDown` (2) levels below the still level;
past that the usual step-down timings take over (`cameraMoveMaxStepDown: 0` for no limit). Set
`stillCameraSeconds: 0` to turn this off.

### How it decides

It's a plain step-down/step-up controller, not a PID loop: it steps down fast (average
frame rate below 90% of target), and only steps up after the frame rate has stayed
comfortably above target for a while. A level that steps up but doesn't hold goes into
a backoff and isn't retried for 4s (`probeBackoffSeconds`), doubling on each repeated
failure up to 16s and starting over once the level holds. A still camera keeps its own,
shorter backoffs (1s, up to 4s, `stillProbeBackoffSeconds`), since a level that failed
while moving can hold when still. A level that drops because the camera started or
stopped moving doesn't count as failing. The headroom that earns a probe keeps accruing while the next level up is in
backoff, so it's tried the moment the backoff ends.

## Pick a level yourself

```brighterscript
game.setQualityLevel(BGE.RenderQualityLevel.high)
```

This also turns adaptive tuning off - handy for testing, or for a settings menu.
`game.applyLaunchQuality(params)` does it from a `quality=<0-4>` deep link (see
[Launch Params](/launch-params)), and also sets the draw distance scale (see Per device below) back to 1,
so a pinned level draws as far on every device and benchmarks compare. Call
`game.setDrawDistanceScale()` after it to measure at another scale.

## Draw distance

A level scales your camera's `maxDrawDistance` rather than replacing it: Basic
draws 0.75x as far, Low 0.825x, Medium exactly what you set, High 1.25x, Ultra 1.5x. Set `maxDrawDistance` to
what suits your game at Medium.

To keep the draw distance from changing with the level - walls in a maze that would
otherwise reach farther or cut off nearer as the level moves - set `fixedDrawDistance`
in a scene's `qualityOptions`: it draws out to `maxDrawDistance` at every level. Other
settings still follow the level. A camera with [fog](/drawables-and-scene-objects) on does this
anyway, ignoring any level's `drawDistanceOverride` too, unless `fog.followsQuality` is set: a fog edge that moves with the level looks like the
game struggling.

```brighterscript
m.qualityOptions = {fixedDrawDistance: true}
```

### Per device

On top of the level, the whole session draws at a scale picked once from the device: half
the distance on one that starts at Basic or Low (a Roku Express, say), the full distance
elsewhere. A pinned `quality=` launch param sets it back to 1. Adaptive quality never changes it, and it applies with fog or `fixedDrawDistance`
on too, so a fog's edge moves in with it. Fog silhouettes (a `silhouetteReach` of 2 or more, the default) and
lights (a `fadeDistanceScale` of 2 or more) still reach as far as they would at the full distance,
so the skyline and far torches stay put. Between 1 and 2 they ramp in smoothly from the shorter
distance, so nudging either setting just past 1 nudges the reach rather than doubling it: at
half scale, a reach of 1.5 goes 2.5x the halved draw distance (1.25x the full one).
A reach of 1 or less stays within the shorter distance. While the draw distance eases after a
change of scale, a reach of 2 or more holds still rather than easing with it. On an Express, this takes a frame in thirdPerson's
town from ~155 ms to ~130 ms.

Change it with `game.setDrawDistanceScale()`, e.g. from a player's draw distance setting,
or to draw the full distance on every device:

```brighterscript
game.setDrawDistanceScale(1)
```

The distance actually used is
`camera.getEffectiveMaxDrawDistance()`, which is also capped per device to avoid
running out of memory: 900 in the simulator, 1000 on an HD Roku, 2500 on an FHD one. A camera
whose renderer draws no ground plane or terrain, such as one baking a model from far away, can
skip the cap with `camera.capsDrawDistanceForDevice = false`.

A change in draw distance, from a level change or a new `maxDrawDistance`, eases in over
`camera.drawDistanceTransitionSeconds` (0.75 by default), so far objects fade in or out
rather than popping. Set it to 0 to apply changes at once, or call `camera.snapDrawDistance()`
to skip one transition, e.g. after a camera cut.

Ground planes (`DrawablePlane`) are the exception: whatever the current level, they draw
out to the farthest any level draws objects. That's `maxDrawDistance` times the biggest
level scale (1.5x, from Ultra), or the biggest `drawDistanceOverride` if that's farther,
capped per device. So the horizon never jumps when the level changes. Only other objects
are culled closer or further. With `fixedDrawDistance` or fog on, planes draw to
`maxDrawDistance` like everything else.

## Change what a level does

```brighterscript
' this game's world is small - never draw further than 300 at High
game.renderQuality.overridePreset(BGE.RenderQualityLevel.high, {drawDistanceOverride: 300})
' smoother ground at Medium
game.renderQuality.overridePreset(BGE.RenderQualityLevel.medium, {planeSliceCount: 50})
```

Fields you don't name keep the engine's values. See `BGE.RenderQualitySettings`
for every field.

Two fields control when a billboard (an image, rectangle, polygon and so on facing the
camera) reuses last frame's rendering instead of drawing again:

- `billboardReuseError` - how far off the reused rendering may be while it moves, as a
  fraction of its size on screen. 0.08 at Basic down to 0 at Ultra, where 0 means a fixed
  16 pixels.
- `billboardReuseMaxAngleDegrees` - how far the direction it's seen from may turn before it's
  redrawn. 180 (no limit) up to Medium, 20 at High, 10 at Ultra.

Model impostors (a `DrawableModel` reusing its last drawing while the camera moves) have their
own: `modelImpostorError`, `modelImpostorMaxSizeChange`, `modelImpostorMaxAngleDegrees`,
`modelImpostorMaxDepthRatio` and the rest, with values at every level. See
[Model Impostors](/model-impostors#quality-settings).

A model with baked views (`DrawableModel.sprites`, see
[Drawables](/drawables-and-scene-objects)) draws as one of them instead of its mesh while it's
at most `modelSpriteMaxPixels` across on screen:

| Level  | `modelSpriteMaxPixels` |
| ------ | ---------------------- |
| Basic  | 100000 (always)        |
| Low    | 100000 (always)        |
| Medium | 240                    |
| High   | 120                    |
| Ultra  | 72                     |

A model up close costs a few ms a frame as a mesh (an ammo box 1.4 m away in firstPerson took a
Roku Ultra at Medium from 25.5 to 22.4 fps as a mesh; at 240 px it stays a sprite there), so Basic
and Low, the levels low-end devices run at, always draw sprites.

## Walls

[`DrawableWalls`](/drawables-and-scene-objects) (and `DrawableGridWalls`) draws one strip per
`wallStripWidth` pixels, so that setting sets its cost. Wider strips are cheaper and a little
coarser (a fine stair-step along wall feet and tops).

| Level  | `wallStripWidth` |
| ------ | ---------------- |
| Basic  | 16               |
| Low    | 8                |
| Medium | 8                |
| High   | 6                |
| Ultra  | 4                |

Override it like any other field, e.g. `{wallStripWidth: 6}` at Medium. Halving the strip
width roughly doubles the walls' cost, which is why High sits at 6 between Medium's 8 and Ultra's 4.
A room level's walls merge most strips into runs that draw their texels wherever they fall, so
wider strips cost little sharpness there: firstPerson uses 16 at Low, 12 at Medium (walls 19 to
15.5 ms a frame on a Roku Ultra) and 8 at High.

A room level ([`DrawableRoomLevel`](/drawables-and-scene-objects)) draws its walls the same way,
and its floors and ceilings as one textured span per run of rays every `roomSurfaceRowStep`
screen rows. Bigger steps are cheaper and blockier toward the horizon.

| Level  | `roomSurfaceRowStep` |
| ------ | -------------------- |
| Basic  | 6                    |
| Low    | 4                    |
| Medium | 4                    |
| High   | 3                    |
| Ultra  | 2                    |

Rows grow away from the horizon until a row's far depth is `roomSurfaceBandRatio` times its
near one (never shorter than `roomSurfaceRowStep`), so the many thin rows toward the canvas
bottom and top become fewer, taller ones. A row near the eye reads every texture row it covers,
so they stay sharp; the cost is a slight bend in the texture across each row, toward the canvas
sides. With the top-down textures now drawn only as deep as the surfaces reach, it cut the floor
and ceiling draws in firstPerson's hangar on a Roku Ultra by more than
half (12-15 to ~7 ms a frame spinning on the spot).

| Level  | `roomSurfaceBandRatio` |
| ------ | ---------------------- |
| Basic  | 1.12                   |
| Low    | 1.08                   |
| Medium | 1.06                   |
| High   | 1.04                   |
| Ultra  | 1.02                   |

Each floor or ceiling texture in view is drawn top-down into a bitmap of up to
`roomSurfaceTextureScale` times the device's budget (about 2 MB on an HD device at 1). A big
room can show five at once, which on a Roku Express (64 MB) left too little for the rest, and
floors went undrawn when a bitmap couldn't be made. Those out of view for 90 frames are freed,
and a failed one frees every one not drawn in the last frame and tries again.

| Level  | `roomSurfaceTextureScale` |
| ------ | ------------------------- |
| Basic  | 0.4                       |
| Low    | 0.5                       |
| Medium | 1                         |
| High   | 1                         |
| Ultra  | 1                         |

Far floor and ceiling spans read rows averaged down to about a pixel each, halving the detail
in steps as they recede, up to `roomSurfaceDepthMips` halvings (3 from Medium up; 0 reads every span from the full texture),
so distant floors don't shimmer as the camera moves. About 0.6 ms a frame in firstPerson on a
Roku Ultra, most of it on turning frames, which rebuild the averaged copies, and texture memory:
about 11 MB in firstPerson on a Roku Express (HD, 64 MB), which is why Basic and Low go without.

A wall strip that can't merge with its neighbours (a wall receding steeply) draws the texels
it spans rather than one column stretched across it with `wallStripTexels`: sharper side walls
in corridors, at wide strips especially, for about 2 ms a frame in firstPerson on a Roku Ultra.

| Level  | `wallStripTexels` |
| ------ | ----------------- |
| Basic  | false             |
| Low    | false             |
| Medium | true              |
| High   | true              |
| Ultra  | true              |

Fog silhouettes (`Camera3d.fog`, see [Drawables](/drawables-and-scene-objects)) are filled
with rects stepping down each edge in stairs at most `fogSilhouetteBand` pixels tall and across
(at least 1). A near-upright wall costs a rect or two; a sloped edge, a pitched roof say, costs
about one rect per band it spans, so smaller bands follow it more closely for more draws.

| Level  | `fogSilhouetteBand` |
| ------ | ------------------- |
| Basic  | 16                  |
| Low    | 8                   |
| Medium | 4                   |
| High   | 3                   |
| Ultra  | 2                   |

With fog on, the far ground fades into the fog colour in `fogGroundBands` steps (see
`fog.groundFade`), one rect each.

| Level  | `fogGroundBands` |
| ------ | ---------------- |
| Basic  | 4                |
| Low    | 6                |
| Medium | 8                |
| High   | 12               |
| Ultra  | 16               |

Past `wallLodDistanceFraction` of the current draw distance, walls draw one strip per two rays,
twice as wide: far walls are small on screen, and each strip costs about the same however big
it is. Every ray still closes exactly, so hiding and floors are unchanged.

| Level  | `wallLodDistanceFraction` |
| ------ | ------------------------- |
| Basic  | 0.25                      |
| Low    | 0.3                       |
| Medium | 0.4                       |
| High   | 0.6                       |
| Ultra  | 1 (never)                 |

While the camera turns, walls widen their strips, up to `wallTurnStripScale` times. That means
fewer rays to walk and shade, on the frames where motion hides the detail. The widening ramps
with turn speed, in half steps: none up to `DrawableWalls.turnMinDegreesPerSecond` (15), the
full `wallTurnStripScale` from `turnFullDegreesPerSecond` (120, about a full stick's turn in
`FirstPersonControls`). While the camera still turns, a narrower width waits `turnHoldFrames`
(4) frames, so an uneven turn doesn't switch widths back and forth. The frame after the camera
stops, the walls walk again at full width. A jump of more than `turnCutDegrees` (30) in one
frame is a cut (a teleport, a respawn), not a turn, and draws at full width with nothing held.
With the camera pitched or rolled, strips lean, and leaning strips much wider than 16 px can
leave slivers of background between them and under their slanting ends while the turn lasts.
Set `DrawableWalls.turnLeaningMaxWidth` (0, no limit, by default) to 16 to cap widening there
and close most of them. It costs speed: firstPerson spinning 30 degrees pitched at Medium on a
Roku Ultra ran 22.5 fps with the cap and 24.1 without.
On a Roku Ultra at Medium, firstPerson's walls took 18.0 ms a frame spinning on the spot with
strips 1x, 13.2 at 2x and 10.4 at 4x. Past 4x, strip drawing barely gets cheaper.

| Level  | `wallTurnStripScale` |
| ------ | -------------------- |
| Basic  | 4                    |
| Low    | 4                    |
| Medium | 4                    |
| High   | 2                    |
| Ultra  | 1 (never)            |

With the camera pitched, a wall strip's depth changes along it, so its texture, stretched
evenly from foot to top, bends away from where perspective puts it: most on near walls, where
horizontal detail sags (#952). A strip straying more than `wallMaxAffineErrorPixels` is drawn
in up to `wallMaxSubStrips` pieces, each ending on a whole texel row placed exactly; n pieces
stray about 1 / n² as far as one, and each costs a draw. A strip only splits if its ends'
depths differ by more than `wallMinSplitDepthRatio` (the nearest walls, where the bend shows)
or it strays more than `wallAlwaysSplitErrorPixels` (a tall near strip under a slight pitch,
whose ends' depths are close). Splitting on the error alone, a camera pitched even a little
strays most near strips past a few pixels. thirdPerson's crypt, chase camera still:

| Device, level        | Never split | Error alone | Ratio alone | Ratio and stray |
| -------------------- | ----------- | ----------- | ----------- | --------------- |
| Roku Express, Basic  | 33.3 fps    | 29.3        | 33.2        | 33.4            |
| Roku Express, Low    | 30.8        | 23.2        | 30.8        | 29.4            |
| Roku Express, Medium | 30.4        | 22.6        | 30.3        | 29.1            |
| Roku Ultra, Ultra    | 36.6        | 21.9        | 36.7        | not measured    |

A stray cap of 32 px or less lost most of the gain on the Express (8 px at Ultra on a Roku
Ultra: 24.3 fps). With the ratio alone, a near wall 10° down bent about 55 px at Medium; the
cap splits it. firstPerson looking 35° down at a near wall splits on the ratio. thirdPerson
turns the cap off: its chase camera strays near strips 32-64 px with their ends' depths close,
rough stone hides it, and at Auto on the Express the cap took the crypt from 29.7 to 26 fps. A level camera
never splits, and neither does a `wallMaxAffineErrorPixels` of 0.

| Level  | `wallMaxAffineErrorPixels` | `wallMaxSubStrips` | `wallMinSplitDepthRatio` | `wallAlwaysSplitErrorPixels` |
| ------ | -------------------------- | ------------------ | ------------------------ | ---------------------------- |
| Basic  | 16                         | 2                  | 1.5                      | 64                           |
| Low    | 12                         | 2                  | 1.45                     | 48                           |
| Medium | 8                          | 2                  | 1.4                      | 48                           |
| High   | 3                          | 4                  | 1.35                     | 48                           |
| Ultra  | 1.5                        | 8                  | 1.3                      | 48                           |

A [voxel terrain](/voxel-terrain) marches `voxelColumns` screen columns, each taking
`voxelBandSteps` depth steps before its step doubles. Its cost is about columns x steps
(~4 µs each on a Roku Ultra), so these are its two levers.

| Level  | `voxelColumns` | `voxelBandSteps` |
| ------ | -------------- | ---------------- |
| Basic  | 50             | 20               |
| Low    | 64             | 20               |
| Medium | 80             | 20               |
| High   | 100            | 20               |
| Ultra  | 100            | 28               |

An oriented sprite (`BGE.DrawableOrientedSprite`) with a `lodDistance` plays the far
stand-in you gave `setLodAnimation()` (an idle loop held on one frame, say) past that distance
from the camera. Set `lodDistance` for Medium: `animationLodDistanceScale` scales it, so
higher levels keep characters animating further out.

```brighterscript
m.sprite.lodDistance = World.metres(10)   ' 10 m at Medium, 20 m at Ultra
m.sprite.setLodAnimation("idle", "still")
```

| Level  | `animationLodDistanceScale` |
| ------ | --------------------------- |
| Basic  | 0.6                         |
| Low    | 0.8                         |
| Medium | 1                           |
| High   | 1.5                         |
| Ultra  | 2                           |

## Scale your own content

Every entity and scene gets `onQualityChanged(level)` when the level changes:

```brighterscript
override sub onQualityChanged(level as BGE.RenderQualityLevel)
  m.sparks.maxParticles = [20, 40, 80, 120, 200][level]
end sub
```

## Plane memory

Every textured `DrawablePlane` on screen keeps a scratch bitmap sized off
`maxDrawDistance`, and a `tiledImage` plane also caches a "supertexture" bitmap sized
the same way. They grow with the square of the distance, so keep `maxDrawDistance`
modest in scenes with several textured planes. Because planes already reach as far
as any level draws, a level change never rebuilds them.
