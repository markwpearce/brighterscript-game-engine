---
paths:
  - "src/source/engine/*.bs"
  - "src/source/engine/loading/**"
  - "src/source/engine/debug/**"
  - "src/source/engine/controller/**"
  - "src/source/engine/controllers/**"
  - "src/source/utils/controlEvents.bs"
---

# Game loop, entities, scenes, loading

Docs: `docs/engine-internals.md`, `docs/loading-assets.md`.

## `Game.Play()` per frame
1. Collect input/ECP/audio/URL events.
2. **UI input first** (`processUiInput`): a widget can `input.consume()` before `GameEntity.onInput()`.
3. Update entities (current scene first, then `sortedEntities` in reverse): input callbacks, `onUpdate`, velocity; then `tweenManager` (a tween beats velocity on the same field); then the scene's `onPostUpdate` (after-everyone-moved work, e.g. `BGE.separateCircles()`, follow cameras).
4. Collisions via `roCompositor` → `onCollision`.
5. Draw game canvas (`onDrawBegin`/`render()`/`onDrawEnd`), UI canvas, then `debugUi` (update+draw).
6. Swap buffers, periodic GC, apply any pending scene change.

Callbacks can delete entities or change scene mid-frame: re-check `isValidEntity()` after **every** callback in `Game.bs`. Internal `Game` state is fenced by `****BEGIN/END - For Internal Use****`.

## Entities and scenes
- `GameEntity`: hooks `onCreate`/`onUpdate`/`onCollision`/`onInput`/…/`onDestroy`; `position`/`velocity`/`rotation`/`scale`, colliders, drawables, tags. `isOnScreen()` is a signal only — off-screen entities still update.
- `GameScene` is a `GameEntity` for one game state. Scenes are reused: old one gets `onChangeScene()` then `onDestroy()` — widgets added with `scene.addUi()` are removed after `onDestroy()`; ones added to `gameUi` directly stay (and keep taking input) until removed. Non-persistent entities get `onChangeScene()` and are destroyed (no `onDestroy()`). Opt-in ownership: `entity.addLight()` (removed on invalidate, or for a scene after `onDestroy()`) vs `game.addLight()` (stays); `scene.loadSceneBitmap/Model/SpriteAtlas/TiledMap(loader, ..., shared)` frees them after the next scene's `onLoad()` unless it asks for them (handover, no reload), while plain loader loads stay. A change to the current scene (`resetScene()`, next level) is a full leave + re-enter, own drawables included. `getSceneNames()` is in definition order; demo apps cycle with `BGE.SceneCycler`. Opt-in arcade flow: `BGE.GameSession` (score, lives, ready/playing/paused/over/levelComplete posting `sessionStateChanged`; prompts, start input and `persistHighScore()` are opt-in; guide `docs/game-session.md`); `BGE.LevelSequence` builds next/restart/new-run scene args for ordered levels with carried state (same guide). Opt-in scene exits/spawns (`engine/sceneFlow/`): `BGE.SceneExits` (fires once per visit, retries if the change is refused) with pluggable `BGE.ExitArea` shapes, `BGE.SpawnPoints.resolve(args, default)`.
- Idle entities (#791, `GameEntity.idle`, opt-in; guide in `docs/engine-internals.md`): kept in `Game.idleEntities`, not `sortedEntities`, so the update loop never visits them (no `onUpdate`/input/`onDrawBegin`/`onDrawEnd`/velocity). Before the update loop, `tickIdleEntities()` ticks flashes/`invalidateAfter()` (only if enabled and not paused) and destroys invalid ones, so their colliders are gone before collisions. It walks only `tickingIdleEntities`: `GameEntity.queueIdleTick()` (from `Drawable.flash()`, `invalidateAfter()`, `invalidate()`, or filing an already flashing/dying entity) registers one, and it leaves when it's done (idle scenery costs about 6 µs an entity per walk on an Express); the draw pass updates their drawables, after the others'. `processEntityOnCollision()` skips an other-entity with an invalid id, and `dispatchCollisionExits()` hands `onCollisionExit()` invalid for it (an invalidated entity's colliders stay in the compositor until it's destroyed). `setIdle()` compares against `inIdleList`, not `idle`; collisions visit only those with colliders (synced only when unsynced). Moves go through `markMoved()` (matrix, moved flag until after the next `render()`, collider sync). `setIdle()` is queued and applied at the start of the next update (`applyIdleChanges()`), never mid-loop. Anything that walks `sortedEntities` for every entity (lookups, pause/resume, scene change, game events, quality changes, raycasts, debug) must walk `idleEntities` too.
- `Game.maxDeltaTime` (off by default) caps `m.dt` for update code (not wall-clock tweens); `renderQuality` still sees the real frame time.
- Hit flashes (`Drawable.flash`) tick in `Game` before `onUpdate`, only while `GameEntity.hasActiveFlash`.
- Music: `Game.musicPlay(path, loop, restart = true)`; `restart = false` keeps a shared track across scenes. `BGE.RemoteAssets.playMusic()` (`loading/RemoteAssets.bs`) downloads a track (cached) through `game.assets`, then plays it unless superseded (`prefetchMusic()` caches one ahead); base URL overridable by `assetBase=`. `roAudioPlayer` can't fade. `Game.changeSceneWithFade()` for transitions.
- Sounds: `playSound(name, volume, channel)` falls back to channel 0; `stopSound(name)`/`isSoundPlaying(name)` wrap `Stop()`/`IsPlaying()` (`stopSoundPool`/`isSoundPoolPlaying` for a pool); `playSoundAt(name, position, BGE.SoundAtOptions)` sets volume by `camera.listenerDistanceTo()` (Camera2d: x/y only) and *skips* a missing channel; sound pools (`engine/SoundPool.bs`, `addSoundPool`/`addLoadedSoundPool`/`playSoundPool[At]`) pick a different sample each play. Guide: `docs/loading-assets.md` "Playing sounds".

- Cutscenes (`engine/cutscenes/`, guide `docs/cutscenes.md`, #1091): `BGE.Cutscene` entity; keyframed tracks (`CutsceneTrack`: float arrays, cached easing fns, no per-frame allocation; `moveCamera()` takes Camera2d or Camera3d by `camera.name`, zoom in log space, suspends a 2D follow) and time-sorted events (incl. music). `skip()`/`play()`'s first frame are deferred to the post-loop step: a track write mid-loop loses the entity's moved flag. `Game.activeCutscenes` are advanced after the scene's `onPostUpdate()` (tracks win over `onUpdate`/velocity/tweens). `Game.holdInput()`/`releaseInput()` (counted, scene change resets): pauseable entities without `ignoresInputHold` get no input callbacks, `ControlMap.setHeld()` reads actions idle/axes neutral; last release suppresses held buttons.
- Controllers (`engine/controllers/`, not entities: forward `update(dt)`): `FirstPersonControls`, `FreeFlyCameraController`, `AimAssist`, `CameraKick`/`ShotSpread` (gun feel, `docs/controller-input.md`), `CameraTourController` (looping stops for tours/benchmarks; drives a `Camera3d` or returns a pose; guide `docs/third-person-cameras.md`).

## Loading (`engine/loading/`)
`GameScene.onLoad(loader, args)` queues `LoadTask`s, run within `loadingBudgetMs` per frame behind a `LoadingScreen`; `onCreate` runs once the queue drains. Held entities get no callbacks meanwhile. Loaders accept http(s) URLs (cached under `cachefs:/bge/`); synchronous `Game` loaders don't. Bitmaps decode via `BGE.TextureLoader` (`roTextureManager`). `AssetLoader.cancel()` aborts unfinished tasks (map/level/atlas loads unload their `loading:N:` staged bitmaps) for a loader the game stops updating.

## Input (`GameInput`)
- `x`/`y` are world space, +y up (only the final canvas projection flips y).
- Modals: `game.pushModal()`/`popModal()` (counted pause; push blocks actions pressed that frame, and the rest of that frame's raw input to pauseable entities, since entities still update the rest of that frame; every pop calls `suppressInputUntilRelease()`). Changing scene resumes unless `keepPauseOnSceneChange`. `BGE.PauseMenu` is the stock pause entity.
- Quit on `input.isRemoteBack()`, not `isButton("back")` (gamepad B aliases to back).
- Fires on press **and** release — guard one-shots with `input.press and input.isButton(...)`.
- `GetRemoteID()` returns `"BT:1"`/`"IR:1"`; only trust `GetValue(axis)` analog data for `"BT:"`.
- Typed keyboard chars arrive as their own events (`GetChar() <> 0`) whose codes collide with buttons; `BGE.getControlEventKind()` routes them to `onECPKeyboard()` only. Backspace/Enter arrive as buttons.
- `BGE.Controller.SimulatorMouse` (brs-engine only, manifest `mouse_controls=1`) turns the simulator window's captured mouse and typed keys into one more controller-page connection; its default keys mirror `controller-web/index.html`, so change both together. Mouse events (`"MS:"` remote) must be taken before `getControlEventKind()`.

## Debug (`engine/debug/`)
Everything is opt-in (`enableDebugToggle()`, `debugPrintPerfStats()` options; usage in `docs/game-engine-overview.md`). brs-cli's `SortBy()` ignores a camelCase key written in an AA literal (dot-assigned keys are fine), so tests should dot-assign sort keys (#230).
