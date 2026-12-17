---
title: Loading Assets
group: Guides
order: 9
---

# Loading Assets

Loading a big model or building a large level in one go freezes the screen. A scene can instead queue its loading work in `onLoad()`. The engine runs that work a little each frame, shows a loading screen, and calls `onCreate()` when it's all done. For the rest of the engine, see the [Game Engine Overview](/game-engine-overview).

## Loading in `onLoad`

```brightscript
class LevelScene extends BGE.GameScene

  override sub onLoad(loader as BGE.AssetLoader, args as roAssociativeArray)
    loader.loadBitmap("ground", "pkg:/images/ground.png")
    loader.load3dModel("ship", "pkg:/models/ship.obj")
    loader.loadSound("boom", "pkg:/sounds/boom.wav")
    loader.registerFont("pkg:/fonts/title.ttf")
  end sub

  override sub onCreate(args as roAssociativeArray)
    ' everything queued above is loaded by now
    ship = m.game.get3dModel("ship")
  end sub

end class
```

When you call `changeScene()`, the old scene and its entities are removed first, then `onLoad()` runs. If it queued anything, the engine works through the queue each frame, within `game.loadingBudgetMs` (12ms by default). A loading screen appears if loading takes longer than a quarter of a second. When the queue is empty, `onCreate()` runs at the end of that frame and the fade-in starts. If `onLoad()` queues nothing, `onCreate()` runs straight away, as it always did.

While loading, the scene and any non-persistent entities it added get no `onUpdate()`, `onInput()` and so on. That includes `onGameEvent()` and `onQualityChanged()`: events posted during loading are skipped, not saved for later, so read anything you need (e.g. `game.renderQuality.getLevel()`) in `onCreate()`. Persistent entities and `gameUi` keep updating, so check `game.isLoading()` if they read the new scene's state. UI buttons can't be activated while loading, so a menu button can't be pressed again under the loading screen. If something calls `changeScene()` meanwhile, the change waits and happens right after the loading scene's `onCreate()`.

`loader.getProgress()` weights each task by its `weight` (default 1). Set a higher weight on a task you know is big so the progress bar moves at a believable rate:

```brightscript
task = loader.load3dModel("terrain", "pkg:/models/terrain.stl")
task.weight = 10
```

## Images

`loader.loadBitmap()` decodes an image with Roku's texture manager, which on a Roku runs off the main thread. Even a large image loads without dropping a frame. In testing, a 2048x1024 PNG that stalls a frame for 160ms with `game.loadBitmap()` didn't drop a single frame this way, and was ready about 10 frames later.

Images can be PNG, JPG, WebP, BMP or GIF. A Roku channel must be under 4 MB zipped, so save big images as WebP: lossy WebP at quality 90 keeps a lossless alpha channel and is often a quarter the size of the PNG, and lossless WebP still beats PNG for pixel art. The manifest's splash screen and channel icons must be PNG or JPG, so use JPG for big ones.

The loader can also resize an image as it loads, so only the smaller copy uses texture memory:

```brightscript
loader.loadBitmap("mapThumb", "pkg:/images/worldMap.png", {width: 320, height: 180})
' pixel art: resize without smoothing
loader.loadBitmap("hero", "pkg:/images/hero.png", {width: 64, height: 64, smooth: false})
```

An animated GIF or WebP loads only its first frame. For animation, use a sprite sheet with `AnimatedImage` (see [Sprite atlases](#sprite-atlases)). Roku's native `roAnimatedImage` plays animated WebP and Lottie, but the engine doesn't use it (#664). It can't play GIFs. It doesn't exist on older Rokus. You can't make an `roRegion` from it, and `DrawScaledObject` with a colour and `DrawTransformedObject` reject it, so it misses most of what `Image` does. Each copy also decodes on its own and gets slow when there are many. A sprite sheet costs the same to draw. rendererTest's `animated-image-probe` and `animated-image-benchmark` demos show this.

Give both `width` and `height`. `game.unloadBitmap(name)` frees the texture manager's copy too, so free a scene's big images when you leave it (or let the scene own them, below).

> Before Roku OS 16, you can't draw into a bitmap from the texture manager. If you'll draw into a loaded image, pass `drawable: true`. That image is decoded the slower way, in a single frame. Drawing *from* a loaded bitmap (regions, sprites, `DrawObject`) works either way.

## Sprite atlases

A packed sprite atlas is a `.json` frame list plus the sheets it names. `loader.loadSpriteAtlas()` loads both, and `game.getSpriteAtlasFrames()` gives the frames every sprite made from it shares:

```brightscript
override sub onLoad(loader as BGE.AssetLoader, args as roAssociativeArray)
  ' reads orc.json, then loads orc.png, orc_1.png, ... from the same folder
  loader.loadSpriteAtlas("orc", "pkg:/sprites/orc.json")
end sub

' later, e.g. in an entity's onCreate()
frames = m.game.getSpriteAtlasFrames("orc")
sprite = m.addOrientedSprite("body", frames, 0, 0, 16)
```

The `.json` is what `tools/render-character.py --packed` writes:

```json
{"sheets": ["orc.png", "orc_1.png"], "frames": [{"sheet": 0, "x": 85, "y": 573, "width": 78, "height": 62, "offsetX": 14, "offsetY": 21, "sourceWidth": 92, "sourceHeight": 88}]}
```

Each frame is a `BGE.SpriteFrameRect` (see [Drawables and Scene Objects](/drawables-and-scene-objects)). Sheet files are relative to the `.json`, and they decode side by side through the texture manager, like `loadBitmap()`. Their bitmaps are named `orc#0`, `orc#1` and so on (`game.getSpriteAtlas("orc").sheets`). Loading the same atlas again, say when a scene restarts, reads the `.json` but not the sheets that are still loaded. Loading a different atlas under the name replaces it, unloading the old sheets the new one doesn't have; if the new one fails, the old one stays, sheets and all. A reload that kept a still-loaded sheet fails if that sheet is unloaded or replaced before it finishes (by `unloadSpriteAtlas()` or another load of the name). `game.unloadSpriteAtlas("orc")` frees them.

A missing or malformed `.json`, or a sheet that won't load, fails the task with a message naming the file, and the atlas isn't registered, so `getSpriteAtlasFrames()` logs a warning and returns `invalid`. Given a URL, the `.json` and its sheets are all downloaded (see [Loading from URLs](#loading-from-urls)). `game.loadSpriteAtlas(name, path)` does the same in one frame, for local files.

### Smaller sheets on HD devices

A Roku Express has 64 MB of texture memory, and a big character sheet can take 10 MB of it. On an
HD or SD Roku, `loadSpriteAtlas()` loads the sheets at 75% of their size, 56% of the memory,
when the `.json` lists their sizes (`"sheetSizes": [[2042, 1202]]`, which
`tools/render-character.py --packed` writes). Sprites made from them draw the same size, from
fewer texels: `SpriteFrames.texelScale` (1.33 at 75%) carries through to each sprite's
`Drawable.texelScale`. Pick the scale yourself with `scale`, e.g. full size for a sprite drawn big
right in front of the camera:

```brighterscript
loader.loadSpriteAtlas("knight", "pkg:/sprites/knight.json", {scale: 1})
```

`BGE.getDefaultSpriteAtlasScale()` is the default. A packed atlas's frames sit edge to edge, so a
shrunk frame can pick up a sliver of its neighbour along an edge. `game.loadSpriteAtlas()` loads at
full size unless you pass a `scale` too (`game.loadSpriteAtlas("sword", path, {scale: 0.85})`): it
decodes each sheet at full size and then draws it smaller, so keep that for small atlases, such as
gear swapped in mid-scene.

## Tiled maps

`loader.loadTiledMap("level1", path)` loads a map made in Tiled, its external `.tsj` tilesets and every tileset image, from a local path or a URL; `game.getTiledMap("level1")` then returns it. See [Tile Maps](/tile-maps#loading).

## Assets a scene owns

Everything a loader loads stays loaded until you unload it, so a game can keep what several
scenes use. For assets only one scene needs, load them with the scene's own loaders instead, and
the game frees them when it leaves the scene:

```brightscript
override sub onLoad(loader as BGE.AssetLoader, args as roAssociativeArray)
  ' this scene's: freed when the game leaves it
  m.loadSceneBitmap(loader, "townGround", "pkg:/sprites/town_ground.webp")
  m.loadSceneModel(loader, "keep", "pkg:/models/keep.obj")
  m.loadSceneSpriteAtlas(loader, "townsfolk", "pkg:/sprites/townsfolk.json")
  m.loadSceneTiledMap(loader, "town", "pkg:/maps/town.tmj")
  ' shared: loaded unless it already is, and kept
  m.loadSceneBitmap(loader, "nightSky", "pkg:/sprites/night_sky.webp", {}, true)
end sub
```

They take the same arguments as the loader's own `loadBitmap()`, `load3dModel()`,
`loadSpriteAtlas()` and `loadTiledMap()`, plus `shared`, and return the task, or `invalid` when
there was nothing to load:

- An asset that's already loaded by anything else (the loader directly, `game.assets`, a shared
  load) isn't loaded again, and the scene doesn't own it.
- The scene's assets are freed after its `onDestroy()`, once the next scene's `onLoad()` has run
  but before any of its loads start. If the next scene asks for one of them too (the same scene
  again, for the next level or `resetScene()`, or another scene that uses the same model), it
  takes it over without loading it again, and frees it when it's left in turn.
  `game.getLeavingScene()` returns the scene being left while the next one's `onLoad()` runs
  (`invalid` at any other time), if you need to look at it.
- `scene.unloadSceneAssets()` frees them early; `getSceneAssets()` and `ownsSceneAsset(kind,
  name)` say what the scene owns. Override `unloadSceneAsset(asset)` (and
  `isSceneAssetLoaded()`) to change how they're freed.

## Your own work

`loader.addStep()` calls a function once per step until it says it's done. Return `true` when finished, or a number from 0 to 1 for progress (done at 1). This builds a level one row at a time:

```brightscript
override sub onLoad(loader as BGE.AssetLoader, args as roAssociativeArray)
  m.rowsBuilt = 0
  ' context, weight, oncePerFrame
  loader.addStep(buildRowStep, {scene: m}, 1.0, true)
end sub

function buildRowStep(context as object) as dynamic
  context.scene.buildNextRow()
  return context.scene.rowsBuilt / 20.0
end function
```

`oncePerFrame` (the last argument) calls the step at most once a frame, so the loading screen can show each row appearing. Leave it off and the loader keeps calling the step until the frame's budget runs out.

The loader takes turns between tasks: each frame starts one task further along the queue, so a slow task can't hold up the others.

For something more involved, extend `BGE.LoadTask`. `step(budgetMs)` does a bit of work and returns `true` when finished, and `getProgress()` reports 0 to 1:

```brightscript
class SpawnEnemiesTask extends BGE.LoadTask

  private scene as BGE.GameScene
  private spawned as integer = 0

  sub new(scene as BGE.GameScene)
    super()
    m.name = "spawn enemies"
    m.weight = 3
    m.scene = scene
  end sub

  override function step(budgetMs as integer) as boolean
    ' ... create a few enemies ...
    m.spawned++
    return m.spawned >= 100
  end function

  override function getProgress() as float
    return m.spawned / 100.0
  end function

end class
```

Queue it with `task = new SpawnEnemiesTask(m)` and then `loader.addTask(task)`. If a task needs another to finish first, chain `task.after(otherTask)`. When the first one fails, the dependent task fails without running. A task that sets `error` or throws counts as finished, so one bad file doesn't stall the scene. Tasks that wait on each other in a cycle fail with an error instead of leaving the loading screen up forever. A task can also wait on one in another loader (e.g. `game.assets`); if that, or a task that was never queued, holds everything up for `loader.stallWarningSeconds` (10 by default), a warning is logged.

## Loading from URLs

The built-in loads also take `http://` and `https://` URLs. The file is downloaded first, then
loaded as if it were local:

```brightscript
override sub onLoad(loader as BGE.AssetLoader, args as roAssociativeArray)
  base = "https://example.com/game/"
  loader.loadBitmap("level2", base + "images/level2.png")
  loader.load3dModel("boss", base + "models/boss.obj")
  loader.loadSound("roar", base + "sounds/roar.wav")
end sub
```

Downloads are saved in the device's `cachefs:` cache, so the next time the same URL is loaded,
even after the channel is relaunched, the saved file is used and no request is made. The OS can
clear the cache when it needs space, so the game must still work when everything downloads
again. A URL is assumed to always serve the same file, so when a file changes, give it a new
URL (`level2.png?v=2` or `v2/level2.png`).

The loaders choose how to read a file by its extension, so a download is saved with one. It's
the URL's own extension when that's a type the engine loads (`.png`, `.obj`, `.wav` and so on),
otherwise the type the server reports (its `Content-Type`), otherwise the type the file's first
bytes show. So `https://example.com/image.php?id=5` loads as a bitmap if the server says it's an
image. For a server that sends the wrong type, set the `extension` download option:

```brightscript
loader.loadBitmap("avatar", "https://example.com/avatar?user=7", {extension: ".jpg"})
```

A file that downloads but then won't load (say a Wi-Fi sign-in page served in place of an image)
is deleted rather than cached, so the next load downloads it again. A real image that fails to
load (when texture memory runs out, say) is kept.

An `.obj` from a URL downloads its `.mtl` and texture too: the `.mtl` relative to the model's URL,
and the texture relative to the `.mtl`'s.
`texturePath` may also be a URL.

Each load takes download options: `cache: false` keeps the file only until the channel exits,
`refresh: true` downloads again over a cached copy, `extension` sets the saved file's type, and
`timeoutSeconds` (30) and `retries` (1) control failures. Within one launch a `cache: false` file is reused from `tmp:` like a cached
one, so add `refresh: true` to download it every time. A 404 isn't retried; a network error, a server error or a timeout is.
`timeoutSeconds` limits each whole attempt, not the time without data, so raise it for big files
on slow connections.

```brightscript
loader.loadBitmap("news", "https://example.com/news.png", {cache: false})
loader.load3dModel("boss", base + "boss.obj", {}, {refresh: true})
```

`loader.download(url)` downloads without loading anything, and its task's `localPath` is the
file once done. At most `loader.maxConcurrentDownloads` (4) downloads run at once, counted per
loader (`game.assets` has its own limit). Two loads in one loader that need the same URL (two
models sharing a texture, say) share one download.
`game.assets.clearCache()` deletes every cached download.

A download reports no progress while it runs, because the device only shows the file once it's
complete. Its share of the progress bar jumps from 0 to done, so give a big download a higher
`weight` to keep the bar's pace believable.

`game.loadBitmap()` and the other synchronous loaders only take local files, since waiting for a
download would freeze the game. Given a URL they log an error and return false.
`game.musicPlay()` does take a URL - the music player streams it.

### Keeping big files out of the package

The BrightScript Simulator won't start a zip over about 7 MB, so music and other big files can
live on a server instead, downloaded when they're needed. `BGE.RemoteAssets` keeps the base URL
in one place, and lets the `assetBase=<url>` launch param replace it (to try files that aren't
published yet):

```brighterscript
remote = new BGE.RemoteAssets(game, "https://example.com/mygame/", new BGE.LaunchParams(args))
remote.url("sprites/boss.json") ' https://example.com/mygame/sprites/boss.json
remote.playMusic("music/town.mp3", true, false)
```

`playMusic()` downloads the track with `game.assets` (cached like any download), stops the music
playing now, and starts the track once it arrives, unless other music was asked for meanwhile. A
failed download, or a file that isn't an MP3 or WAV (a Wi-Fi sign-in page, say), is logged and
leaves the game without music, so a game works offline. Call `remote.stopMusic()` rather than
`game.musicStop()`, or a track still downloading starts when it arrives. `remote.prefetchMusic(path)`
downloads a track into the cache without playing it, for one that has to start the moment
something happens (a boss's ending). For anything else, pass
`remote.url()` to a loader in `onLoad()`, and decide what the game does if it fails (check
`game.getSpriteAtlas()` and friends in `onCreate()`).

The examples keep these files in the repo, outside `src/` so they aren't packaged, in
`examples/<name>/remote-assets/`, and fetch them from GitHub
(`https://raw.githubusercontent.com/markwpearce/brighterscript-game-engine/main/examples/<name>/remote-assets/`).
Credit them in a `CREDITS.md` there as usual. Until a branch is merged its files 404 on `main`,
so test it with `assetBase=` set to the branch's URL (`.../brighterscript-game-engine/<branch>/examples/<name>/remote-assets/`).

## Playing sounds

`game.playSound("boom")` plays a loaded WAV, with an optional volume (0-100) and channel. A new
sound stops whatever its channel was playing. Devices have one or two channels
(`game.getSoundChannelCount()`), so put a sound that mustn't be cut off, like a voice line, on
channel 1 and the rest on 0:

```brighterscript
m.game.playSound("announceFight", 100, 1)
m.game.playSound("punch", 80)
```

`game.stopSound("announceFight")` cuts a sound short, and `game.isSoundPlaying("announceFight")`
says whether it's still going. Both return false for a name with nothing loaded under it.

### Louder the nearer it is

`game.playSoundAt()` sets the volume by how far a world position is from the game camera:
`maxVolume` (default 100) at the camera, falling in a straight line to `minVolume` (default 0)
at `range` world units (default 1000). Beyond `range` it plays at `minVolume`, or not at all
when that's 0. It returns whether the sound played.

```brighterscript
m.game.playSoundAt("droneFire", m.position, {range: 25 * metre, minVolume: 25, channel: 1})
```

A `Camera3d` measures straight-line distance; a `Camera2d` measures across x and y from the
centre of the view. Unlike `playSound()`, a channel the device doesn't have skips the sound
instead of playing it on channel 0, so far-off world sounds never cut off the player's own
sounds there. `game.soundVolumeAt(position, options)` gives the volume without playing anything.

`game.soundVolume` (0-100, default 100) scales every sound `playSound()` plays, pools and
positioned sounds included, so a game's volume setting is one line: `m.game.soundVolume = 60`.
At 0 nothing plays.

### Sound pools

The same sample on every gunshot or footstep sounds mechanical. A sound pool holds a few
interchangeable sounds and picks one each time it plays, at random but never the same one twice
in a row:

```brighterscript
' in setup: loaded as "gunFire#1", "gunFire#2", "gunFire#3"
m.game.addSoundPool("gunFire", ["pkg:/sounds/gun_fire_1.wav", "pkg:/sounds/gun_fire_2.wav", "pkg:/sounds/gun_fire_3.wav"])

m.game.playSoundPool("gunFire", 100, 0)
m.game.playSoundPoolAt("gunFire", enemy.position, {range: 800})   ' by distance, like playSoundAt()
```

Options (`BGE.SoundPoolOptions`): `shuffle: true` plays every sound once, in a random order,
before any repeats; `volumeVariation: 0.1` varies each play's volume by up to 10% either way
(off by default). `addSoundPool()` loads local files only, like `loadSound()`. For sounds that
are already loaded, such as through an `AssetLoader` or from URLs, make the pool from their keys with
`addLoadedSoundPool(name, soundNames, options)`. `unloadSoundPool(name)` unloads its sounds
and forgets the pool. Playing an unknown pool logs a warning and returns `false`.

`stopSound()` and `isSoundPlaying()` take one sound's key, and a pool doesn't say which of its
sounds it played, so use `game.stopSoundPool("gunFire")` to stop whichever is playing (on a
scene change, say) and `game.isSoundPoolPlaying("gunFire")` to check. Both return `false` for
an unknown pool.

## Errors

A failed task is logged and its message kept. Check for them in `onCreate()`:

```brightscript
override sub onCreate(args as roAssociativeArray)
  for each message in m.game.getSceneLoader().getErrors()
    m.game.log("load problem: " + message)
  end for
end sub
```

A failed download's message says why, e.g. "HTTP 404 downloading https://...".

## Loading screens

The default screen is a black background with a progress bar and the label "Loading". To change its colours or label, set `game.loadingScreen`:

![The default loading screen in examples/loading, 7% of the way through: "Loading" over a progress bar, with the example's own frame-time readout below](images/loading-screen-default.jpg)

```brightscript
screen = new BGE.DefaultLoadingScreen(game.getFont("hud"))
screen.backgroundColor = BGE.Colors.Blue
screen.barColor = BGE.Colors.Yellow
screen.label = "Getting ready"
game.loadingScreen = screen
```

For your own look, extend `BGE.LoadingScreen` and override `draw()`. It's drawn on the UI canvas, above the game UI and the fade overlay:

```brightscript
class DotsLoadingScreen extends BGE.LoadingScreen

  sub new()
    super()
    m.showAfterSeconds = 0.1
  end sub

  override sub draw(renderer as BGE.Renderer, progress as float, dt as float)
    size = renderer.getCanvasSize()
    renderer.drawRectangle(0, 0, size.x * progress, 10, BGE.Colors.White)
  end sub

end class
```

The first scene's loading is shown by the [splash screen](/splash-screen) instead, if it's still loading when the splash starts.

`onShow()` and `onHide()` are also available. A single scene can use its own screen by overriding `getLoadingScreen()` to return one. Otherwise `game.loadingScreen` is used, then `DefaultLoadingScreen`. Because the scene's `getLoadingScreen()` is called while it's loading, build the screen there rather than relying on anything `onCreate()` sets up. `game.isLoading()` and `game.getLoadingProgress()` are there if you want to draw progress yourself, and `game.isLoadingScreenShown()` says whether the screen is up yet (it waits `showAfterSeconds` before showing).

A screen doesn't have to cover everything. `examples/loading`'s custom scene returns a `DotsLoadingScreen` from `getLoadingScreen()`: a strip along the bottom, so you can watch the level build a row per frame above it:

![examples/loading's custom loading screen: five rows of coloured tiles built so far at the top, and a "Building level" strip with a thin yellow bar at the bottom](images/loading-screen-custom.jpg)

## Background loading

`game.assets` is a second `AssetLoader` that runs every frame, even when no scene is loading. Use it to fetch things the player will need later while they play. It's limited to `game.assetsBudgetMs` per frame (4ms by default), so it won't hurt the frame rate.

```brightscript
game.assets.loadBitmap("level2_bg", "pkg:/images/level2.png")
game.assets.load3dModel("boss", "pkg:/models/boss.obj")
game.assets.onComplete = sub(loader as BGE.AssetLoader)
  print "level 2 assets ready"
end sub
```

`onComplete` is called once when the queue empties. Adding more tasks afterwards starts a new batch, with progress and errors starting over.

A loader you make yourself (`new BGE.AssetLoader(game)`, updated from your own code) only runs while you keep calling `update()`. If you stop partway, for example because the menu that owned it closed, call `loader.cancel()`. Its unfinished tasks give back their downloads and texture requests, and a map, room level or sprite atlas load unloads the images it had loaded so far. Without `cancel()` those images stay in memory for the rest of the game, under names nothing else can unload. A cancelled loader is empty and doesn't call `onComplete`.

One native call can't be split up, so reading a huge file or loading one sound still takes a single frame and will hitch the frame it lands in. Models are parsed a slice at a time, and images decode off the main thread (see [Images](#images)). On the BrightScript Simulator, though, the texture manager decodes on the main thread, so images hitch there just as `game.loadBitmap()` does.

See `examples/loading` for a runnable example: one scene loads every model and some large textures (one resized as it loads) under a loading screen with a timing readout, one downloads an image, a textured model and a sound and shows which came from the cache, one shows failed loads, and another builds a tile grid a row per frame under a custom screen.
