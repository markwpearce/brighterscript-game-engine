# Cutscenes (#1091) — design

Keyframed timelines that move entities and the camera while the game holds the player's input.
First use: the firstPerson ending. Guide: `docs/cutscenes.md`.

## Shape

- `BGE.Cutscene extends GameEntity` (`engine/cutscenes/Cutscene.bs`): tracks + time-sorted
  events, `play()`/`skip()`/`stop()`, `onEnd(context, skipped)`. An entity so it gets its skip
  button through `onInput()`, pauses with the game (`pauseable`), and stops on a scene change
  (`onChangeScene()`). `play()` adds it to the game if needed; it removes itself when done
  unless `removeWhenDone: false`.
- `BGE.CutsceneTrack` (`CutsceneTrack.bs`, separate file for the bsc self-reference bug): one
  target, keys unpacked to float arrays, easing functions looked up once from
  `BGE.Tweens.GetTweens()`. Kinds: `field` (one number), `vector` (in place, then the entity's
  matrix: `updateTransformationMatrix()` or `markMoved()` if idle), `camera3d` (position, and
  orientation written in place from the look-at; `Camera3d.setTarget()` allocates) and
  `camera2d` (x/y), both with optional zoom eased in log space. `moveCamera()` takes either,
  picked by `camera.name`. A following `Camera2d` stops following for the cutscene and
  re-follows at the end (`begin()`/`finishPlayback()`), since `follow()` applies at draw.
- A key's easing shapes the segment *arriving* at it. Before the first key a track writes
  nothing; past the last it writes it once and lets go. Same-time keys cut.

## Frame order

`Game` keeps `activeCutscenes` (registered by `play()`, removed on stop/end) and advances
them after the scene's `onPostUpdate()`, before collisions, so a track beats `onUpdate()`,
velocity, tweens and follow cameras run from `onPostUpdate()`. Skipped while paused (for
pauseable cutscenes) and on a frame with a scene change pending. `Camera2d.follow()` applies
later, at draw, so `moveCamera()` suspends it.

## Input hold

`Game.holdInput()`/`releaseInput()` (counted, reset by a scene change). While held, pauseable
entities without `ignoresInputHold` get no input callbacks (`onInput`, controller input,
`onECPInput`, `onECPKeyboard`, `onControls`), and `ControlMap.setHeld(true)` makes actions read
idle and axes/look delta neutral (state is still tracked). UI and non-pauseable entities (pause
menu) still get input. The last release calls `suppressInputUntilRelease()`. `play()` also
suppresses held buttons so the press that started it can't skip it.

`skip()` and `play()`'s first evaluation are deferred to that step (`skipPending`,
`startingFrame`): a track write during the entity loop calls `updateTransformationMatrix()`,
and an entity later in the loop then sees no movement and clears its moved flag, so the
renderer never redrew it (seen on the Ultra: a skipped box stayed mid-slide).

## Events and skipping

Events: callback, sound, music (play/stop), spawn, destroy, particle burst, screen fade, caption (own
`BGE.UI.NoticeLine` added to `gameUi` while playing), game event. A skip writes every track's
last key and fires the remaining events in skip mode: state events (callback, spawn, destroy,
game event) run, fades jump (`fadeTo(x, 0)`), only the last music event left plays, sounds/captions/bursts are dropped.

## Not done

- Look-at points are copied when keys are added; no "look at a moving entity" track.
- No spline paths: segments are straight lines between keys.
- Captions don't pause with the game (UI keeps updating).
