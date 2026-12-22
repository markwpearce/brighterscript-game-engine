---
title: Cutscenes
group: Guides
order: 23
---

# Cutscenes

`BGE.Cutscene` plays a short scripted scene. Tracks move entities, the camera or any number
through keyframes. Events fire at set times: a sound, a spawn, a particle burst, a screen fade
or a line of text. The game keeps running while it plays, but the player's input is held. Back
or OK skips to the end, and a callback tells you when it's over.

It works the same in 2D and 3D scenes. The tweens example plays one: pick the "Cutscene"
aspect and press OK.

## A first cutscene

Build the cutscene, add its tracks and events, then call `play()`. It adds itself to the game
if it isn't added yet.

```brighterscript
sub playIntro()
  cut = new BGE.Cutscene(m.game, {onEnd: onIntroDone, context: m})
  cut.moveEntity(m.ship, [
    {time: 0, value: BGE.Math.VectorOps.create(100, 360)},
    {time: 3, value: BGE.Math.VectorOps.create(640, 360), easing: BGE.Tweens.Easing.QuadraticEaseOut}
  ])
  cut.caption(0.5, "SECTOR 7", 2.5)
  cut.playSound(3, "boom")
  cut.fade(3.5, 1, 0.5)
  cut.play()
end sub

' a plain sub: `context` is what you passed in the options
sub onIntroDone(context as dynamic, skipped as boolean)
  scene = context as LevelScene
  scene.startLevel()
end sub
```

Times are seconds from the start. The cutscene lasts until its last key or event, or for
`duration` if you give one.

## Tracks

Each track drives one target through keys in time order:

| Method | Drives |
|---|---|
| `moveEntity(entity, keys)` | `entity.position` |
| `rotateEntity(entity, keys)` | `entity.rotation` (radians) |
| `scaleEntity(entity, keys)` | `entity.scale` |
| `moveCamera(camera, keys)` | a `Camera2d` or `Camera3d`: position, zoom, and where a 3D one looks |
| `animateVector(vector, keys)` | any vector, in place |
| `fadeDrawable(drawable, keys)` | a drawable's `alpha`, 0-255 |
| `animateField(target, fieldName, keys)` | any number field on any object |

Entity and vector keys are `{time, value, easing}` with a vector `value`. Number keys have a
number `value`. A key's `easing` (any `BGE.Tweens.Easing`, linear by default) shapes the
segment arriving at that key, so `{time: 3, value: p, easing: QuadraticEaseOut}` slows down
as it reaches `p`. Two keys at the same time make a cut.

```brighterscript
cut.moveCamera(m.camera, [
  {time: 0, position: BGE.Math.VectorOps.create(0, 80, 400), lookAt: m.gate.position},
  {time: 4, position: BGE.Math.VectorOps.create(200, 120, 200), easing: BGE.Tweens.Easing.SinusoidalEaseInOut},
  {time: 6, position: BGE.Math.VectorOps.create(200, 120, 200), lookAt: m.boss.position}
])
```

`moveCamera()` takes the same keys for both cameras:

- `position`: where the camera is. A `Camera2d` uses its x and y, the middle of the view.
- `zoom` (optional): eased in log space, like `zoomTo()`, so 1 to 4 reaches 2 halfway.
- `lookAt` (optional, 3D only): the point a `Camera3d` turns to. A `Camera2d` ignores it.

Leave `lookAt` or `zoom` out of every key to leave that alone. Leave it out of one key and the
camera keeps the last one given. The look-at point is read when you add the key, so a moving
entity's position is where it was then.

```brighterscript
' a 2D pan and zoom onto the boss
cut.moveCamera(m.game.canvas.renderer.camera, [
  {time: 0, position: m.player.position},
  {time: 2, position: m.boss.position, zoom: 2, easing: BGE.Tweens.Easing.QuadraticEaseInOut}
])
```

A track writes nothing before its first key. After its last key it writes that value once and
then lets go, so your own code can take over. Tracks run after every entity's `onUpdate()`,
velocity, tweens and the scene's `onPostUpdate()`, so a track wins over those on the same
frame. A `Camera2d` that follows an entity (`follow()`) stops following it while the cutscene
plays and follows it again when it ends.

## Events

| Method | At `time`, it... |
|---|---|
| `callAt(time, callback)` | calls `callback(context, cutscene)` |
| `playSound(time, name, volume, channel)` | plays a sound you loaded with `Game.loadSound()` (on channel 0 unless you pass one: a sound cuts off the one playing on its channel) |
| `playMusic(time, path, loop, restart)` | plays music with `Game.musicPlay()` |
| `stopMusic(time)` | stops the music |
| `spawn(time, entity)` | adds an entity you built beforehand |
| `destroy(time, entity)` | invalidates an entity |
| `burst(time, pool, position, direction, style)` | plays a `BGE.ParticleBurstPool` burst |
| `fade(time, opacity, seconds, color)` | fades `game.screenFade` (1 covers the screen) |
| `caption(time, text, seconds)` | shows a line of text |
| `postEvent(time, name, data)` | posts a game event for `onGameEvent()` |

Events at the same time fire in the order you added them. A spawned entity can have tracks
that start when it appears.

Captions show on `cut.captionLine`, a `BGE.UI.NoticeLine` the cutscene adds to `gameUi` on
`play()` and takes away when it ends. Restyle it after the first `play()`, or make your own
before: `cut.captionLine = new BGE.UI.NoticeLine(m.game)`.

Callbacks are plain subs, not methods, so they get what they need from `context`:

```brighterscript
cut = new BGE.Cutscene(m.game, {context: m})
cut.callAt(2, openGate)

sub openGate(context as dynamic, cutscene as object)
  scene = context as CastleScene
  scene.gate.open()
end sub
```

## Skipping and ending

The player skips with back or OK (`skipButtons` changes them, `skippable: false` turns it off).
The buttons held when `play()` is called are ignored until they're released, so the press that
started a cutscene can't skip it.

A skip (and the first frame after `play()`) takes effect at the cutscene's step that frame,
after every entity has updated, so `skip()` and `play()` are safe to call from `onInput()` or
`onUpdate()`.

A skip jumps to the end. Every track writes its last key, and the events left still fire if
they change the game: `callAt`, `spawn`, `destroy` and `postEvent`. Fades jump to where they
end, and only the last music event left plays, so the music is what it would have ended on.
Sounds, captions and bursts are dropped. Then it ends as if it played out.

When it ends, `onEnd(context, skipped)` is called, and the cutscene removes itself from the
game. Pass `removeWhenDone: false` to keep it and `play()` it again. `stop()` ends it where it
is, without `onEnd`. A scene change stops it too.

You can also check `isPlaying()`, `isFinished()`, `getTime()` and `getDuration()`.

## Input while it plays

`play()` calls `game.holdInput()`, and the end calls `game.releaseInput()`. While input is
held:

- Pauseable entities (the default) get no `onInput()`, `onControls()`, `onECPInput()` or
  `onECPKeyboard()`. They still update, so enemies keep moving and animations keep playing.
- `game.controls` reads every action as idle, and `getAxis()` and `consumeLookDelta()` as
  neutral, so code that polls the controls in `onUpdate()` stops too.
- Non-pauseable entities, such as `BGE.PauseMenu`, and UI widgets still get input. An entity
  with `ignoresInputHold = true` does too (the cutscene sets it on itself).

When the last hold is released, the buttons held then are ignored until released, so the
button that skipped doesn't also fire a gun. Pass `holdsInput: false` for a cutscene the
player can play through.

You can hold input yourself for other scripted moments. Pair each `holdInput()` with a
`releaseInput()`. A scene change releases every hold.

## Pausing

A cutscene is pauseable. While the game is paused (a pause menu is open), it stops where it
is, and its time doesn't move.

## Cost per frame

Keys are unpacked into float arrays when you add them, and the easing functions are looked up
once. A frame finds each track's segment from where it was last frame and writes the values
straight into the target, so playing a cutscene allocates nothing. Entities a track moves get
their transform updated as they move.
