# firstPerson Gun Feel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The firstPerson rifle gets sound, tracers, impact sparks, spray (bloom), a real muzzle flash, view kick and shake, and hit/kill marker ticks, at today's frame rate (#944).

**Architecture:** Pure helpers and the `ViewKick` live in `Entities/GunFeel.bs` (unit tested). A new `GunEffects` entity owns the tracer pool, impact styles and sounds; `Gun.fire()` calls into it. The Player (or the scene, flying) adds the `ViewKick` when applying the camera, because the gun updates before the Player (entities update newest first) and the renderer sets the camera up before any draw hook.

**Tech Stack:** BrighterScript (bsc 1.0 alpha), Rooibos tests, Node + sharp + ffmpeg for assets.

Design: `specs/2026-12-08-first-person-gun-feel-design.md`.

## Global Constraints

- Repo conventions (CLAUDE.md): no single-line `if`; `import` every file whose symbols you use; real types (no `as object`/`as dynamic`); no `??` in per-frame code; never `=` between two objects; no `continue for` after an inner loop.
- No allocation per frame in GunEffects' update; per shot only what's unavoidable (camera basis vectors).
- Sounds: mono 16-bit **16 kHz** WAV; all seven together **≤ 130 KB**.
- New assets named in `examples/firstPerson/CREDITS.md`; CC-BY-SA sounds stay CC-BY-SA.
- Frame rate: within noise of today on Ultra and Express (`perf=1`).
- Example file header: the 4-line examples/LICENSE comment every firstPerson `.bs` starts with.
- Commit messages start `firstPerson: `, end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Open a PR at the end; don't merge.

## File map

| File | Change |
| --- | --- |
| `examples/firstPerson/src/source/Entities/GunFeel.bs` | new: `GunHitKind`, `ViewKick`, `gunCameraToWorld()`, `gunTracerPoint()`, `viewKickTarget()` |
| `examples/firstPerson/tests/GunFeel.spec.bs` | new: specs for the above |
| `examples/firstPerson/bsconfig.test.json` | add `GunFeel.bs` |
| `scripts/audio.js` | `buildSfx()` takes an optional `sampleRate` |
| `examples/firstPerson/tools/prepare-gun-feel.js` | new: builds sounds and muzzle frames |
| `examples/firstPerson/src/sounds/*.wav`, `src/images/muzzle_*.webp` | new, generated |
| `examples/firstPerson/CREDITS.md` | rows for the new assets |
| `examples/firstPerson/src/source/Entities/GunEffects.bs` | new: tracers, impacts, sounds |
| `examples/firstPerson/src/source/main.bs` | load the sounds |
| `examples/firstPerson/src/source/Entities/Gun.bs` | call effects, kick, muzzle frames, tint lift, kill marker |
| `examples/firstPerson/src/source/Entities/Player.bs` | apply the kick |
| `examples/firstPerson/src/source/Scenes/MainScene.bs` | bursts always, GunEffects, ViewKick, HUD kill flag |
| `examples/firstPerson/src/source/Hud.bs` | hit/kill ticks |

---

### Task 1: GunFeel helpers and ViewKick (TDD)

**Files:**
- Create: `examples/firstPerson/src/source/Entities/GunFeel.bs`
- Create: `examples/firstPerson/tests/GunFeel.spec.bs`
- Modify: `examples/firstPerson/bsconfig.test.json` (the `files` list)

**Interfaces:**
- Produces:
  - `enum GunHitKind` — `none = 0`, `wall = 1`, `drone = 2`, `kill = 3`
  - `class ViewKick` — public `pitch as float`, `yaw as float` (radians, read each frame); `sub kick(strength as float)`; `sub update(dt as float)`; `function isActive() as boolean`
  - `function gunCameraToWorld(eye as BGE.Math.Vector, forward as BGE.Math.Vector, right as BGE.Math.Vector, up as BGE.Math.Vector, x as float, y as float, z as float) as BGE.Math.Vector` (camera space: +x right, +y up, -z ahead)
  - `sub gunTracerPoint(start as BGE.Math.Vector, finish as BGE.Math.Vector, t as float, out as BGE.Math.Vector)` (t clamped to 0-1, written into `out`)
  - `function viewKickTarget(eye as BGE.Math.Vector, yaw as float, pitch as float, kick as ViewKick) as BGE.Math.Vector` (a camera target one unit out, as `FirstPersonControls.applyToCamera()` aims, with the kick added)
  - `class GunSpray` — `function radians() as float` (the cone's half-angle for the next shot); `sub shot()`; `sub update(dt as float)`; public tuning `baseRadians`, `perShotRadians`, `maxRadians`, `recoverPerSecond`
  - `function gunSprayDirection(aim as BGE.Math.Vector, spread as float, u1 as float, u2 as float) as BGE.Math.Vector` (a unit direction within `spread` radians of the unit `aim`; `u1`, `u2` are randoms in 0-1, passed in so it's testable)

- [ ] **Step 1: Add GunFeel.bs to the test build**

In `examples/firstPerson/bsconfig.test.json`, after `"source/Entities/GunLighting.bs",` add:

```json
        "source/Entities/GunFeel.bs",
```

- [ ] **Step 2: Write the failing specs**

Create `examples/firstPerson/tests/GunFeel.spec.bs`:

```brighterscript
namespace tests
  @suite("firstPerson gun feel")
  class GunFeelTests extends rooibos.BaseTestSuite

    private function near(expected as float, actual as float) as boolean
      return Abs(expected - actual) < 0.0001
    end function

    @describe("gunCameraToWorld")

    @it("puts camera space x right, y up and -z ahead of the eye")
    function _()
      eye = BGE.Math.VectorOps.create(10, 2, 5)
      ' looking down -z: forward (0,0,-1), right (1,0,0), up (0,1,0)
      forward = BGE.Math.VectorOps.create(0, 0, -1)
      right = BGE.Math.VectorOps.create(1, 0, 0)
      up = BGE.Math.VectorOps.create(0, 1, 0)
      p = gunCameraToWorld(eye, forward, right, up, 0.5, -0.25, -2)
      m.assertTrue(m.near(10.5, p.x))
      m.assertTrue(m.near(1.75, p.y))
      m.assertTrue(m.near(3, p.z))
    end function

    @it("follows the view when it turns")
    function _()
      eye = BGE.Math.VectorOps.create(0, 0, 0)
      ' looking down +x: right is +z
      forward = BGE.Math.VectorOps.create(1, 0, 0)
      right = BGE.Math.VectorOps.create(0, 0, 1)
      up = BGE.Math.VectorOps.create(0, 1, 0)
      p = gunCameraToWorld(eye, forward, right, up, 1, 0, -3)
      m.assertTrue(m.near(3, p.x))
      m.assertTrue(m.near(0, p.y))
      m.assertTrue(m.near(1, p.z))
    end function

    @describe("gunTracerPoint")

    @it("runs from start to finish")
    function _()
      start = BGE.Math.VectorOps.create(0, 0, 0)
      finish = BGE.Math.VectorOps.create(10, 4, -20)
      out = BGE.Math.VectorOps.create()
      gunTracerPoint(start, finish, 0.25, out)
      m.assertTrue(m.near(2.5, out.x))
      m.assertTrue(m.near(1, out.y))
      m.assertTrue(m.near(-5, out.z))
    end function

    @it("clamps before the start and past the finish")
    function _()
      start = BGE.Math.VectorOps.create(1, 1, 1)
      finish = BGE.Math.VectorOps.create(3, 3, 3)
      out = BGE.Math.VectorOps.create()
      gunTracerPoint(start, finish, -0.5, out)
      m.assertTrue(m.near(1, out.x))
      gunTracerPoint(start, finish, 1.5, out)
      m.assertTrue(m.near(3, out.x))
    end function

    @describe("ViewKick")

    @it("is still until kicked")
    function _()
      kick = new ViewKick()
      kick.update(0.016)
      m.assertFalse(kick.isActive())
      m.assertEqual(0.0, kick.pitch)
      m.assertEqual(0.0, kick.yaw)
    end function

    @it("pitches up on a kick, then settles back to still")
    function _()
      kick = new ViewKick()
      kick.kick(0.5)
      kick.update(0.016)
      m.assertTrue(kick.isActive())
      m.assertTrue(kick.pitch > 0, "pitched up")
      for i = 1 to 60
        kick.update(0.016)
      end for
      m.assertFalse(kick.isActive(), "settled within a second")
      m.assertEqual(0.0, kick.pitch)
      m.assertEqual(0.0, kick.yaw)
    end function

    @it("caps the recoil a held trigger builds up")
    function _()
      kick = new ViewKick()
      for i = 1 to 50
        kick.kick(0)
      end for
      kick.update(0)
      m.assertTrue(kick.pitch <= 3 * kick.recoilPerShot + 0.0001)
    end function

    @describe("viewKickTarget")

    @it("aims as the controls do with no kick")
    function _()
      eye = BGE.Math.VectorOps.create(0, 1, 0)
      kick = new ViewKick()
      ' yaw 0, pitch 0 looks down -z
      target = viewKickTarget(eye, 0, 0, kick)
      m.assertTrue(m.near(0, target.x))
      m.assertTrue(m.near(1, target.y))
      m.assertTrue(m.near(-1, target.z))
    end function

    @it("adds the kick's pitch")
    function _()
      eye = BGE.Math.VectorOps.create(0, 0, 0)
      kick = new ViewKick()
      kick.pitch = 0.1
      target = viewKickTarget(eye, 0, 0, kick)
      m.assertTrue(m.near(sin(0.1), target.y))
      m.assertTrue(m.near(-cos(0.1), target.z))
    end function

    @describe("GunSpray")

    @it("starts at the base cone")
    function _()
      spray = new GunSpray()
      m.assertTrue(m.near(spray.baseRadians, spray.radians()))
    end function

    @it("blooms with each shot, up to the most")
    function _()
      spray = new GunSpray()
      spray.shot()
      m.assertTrue(m.near(spray.baseRadians + spray.perShotRadians, spray.radians()))
      for i = 1 to 50
        spray.shot()
      end for
      m.assertTrue(m.near(spray.maxRadians, spray.radians()))
    end function

    @it("eases back to the base off the trigger")
    function _()
      spray = new GunSpray()
      for i = 1 to 50
        spray.shot()
      end for
      spray.update(1)
      m.assertTrue(m.near(spray.baseRadians, spray.radians()))
    end function

    @describe("gunSprayDirection")

    @it("keeps the aim with no spread")
    function _()
      aim = BGE.Math.VectorOps.create(0, 0, -1)
      d = gunSprayDirection(aim, 0, 0.7, 0.3)
      m.assertTrue(m.near(0, d.x))
      m.assertTrue(m.near(0, d.y))
      m.assertTrue(m.near(-1, d.z))
    end function

    @it("stays a unit direction inside the cone")
    function _()
      spread = 0.04
      for each aim in [BGE.Math.VectorOps.create(0, 0, -1), BGE.Math.VectorOps.create(0.6, 0, 0.8), BGE.Math.VectorOps.create(0, 1, 0)]
        for each u in [[0, 0], [1, 0], [1, 0.25], [0.5, 0.5], [0.99, 0.99]]
          d = gunSprayDirection(aim, spread, u[0], u[1])
          length = sqr(d.x * d.x + d.y * d.y + d.z * d.z)
          m.assertTrue(m.near(1, length), "unit")
          dot = d.x * aim.x + d.y * aim.y + d.z * aim.z
          m.assertTrue(dot >= cos(spread) - 0.0001, "inside the cone")
        end for
      end for
    end function

    @it("reaches the cone's edge at u1 = 1")
    function _()
      aim = BGE.Math.VectorOps.create(0, 0, -1)
      d = gunSprayDirection(aim, 0.05, 1, 0)
      dot = -d.z
      m.assertTrue(m.near(cos(0.05), dot))
    end function

  end class
end namespace
```

- [ ] **Step 3: Run the specs to see them fail**

Run: `cd examples/firstPerson && npm test`
Expected: the build fails with `cannot-find-name` for `gunCameraToWorld`, `ViewKick`, etc.

- [ ] **Step 4: Write GunFeel.bs**

Create `examples/firstPerson/src/source/Entities/GunFeel.bs`:

```brighterscript
' BrighterScript Game Engine example project.
' Copyright (c) 2020-2026 Mark Pearce. Licensed under examples/LICENSE (not MIT):
' learn from it and reuse snippets freely, but don't publish this example, or a
' reskin of it, to the Roku Channel Store or any other game store.

import "pkg:/source/math/math.bs"
import "pkg:/source/math/vector.bs"

' What a shot hit, for its effects.
enum GunHitKind
  none = 0
  wall = 1
  drone = 2
  ' a drone, and the shot finished it
  kill = 3
end enum

' The view's recoil and shake from firing, as pitch and yaw offsets (radians) for whoever
' applies the camera to add (viewKickTarget()). The controls' own yaw and pitch never change,
' so aim and movement don't feel it. Advance it once a frame with update().
class ViewKick

  ' radians, added to the view this frame
  pitch = 0.0
  yaw = 0.0
  ' about 0.6 degrees a shot, at most three shots' worth
  recoilPerShot = 0.0105
  ' per second: the recoil is mostly gone in ~150 ms
  recoilEase = 14.0
  ' the shake's swing at full strength, radians, and how fast it dies away (per second)
  shakeRadians = 0.006
  shakeEase = 9.0

  private recoil = 0.0
  ' 0-1
  private shake = 0.0
  private shakePhase = 0.0

  ' One shot: recoil, and a shake of `strength` (0-1) unless one at least as strong is running.
  sub kick(strength as float)
    m.recoil += m.recoilPerShot
    if m.recoil > 3 * m.recoilPerShot
      m.recoil = 3 * m.recoilPerShot
    end if
    if strength > m.shake
      m.shake = strength
    end if
  end sub

  sub update(dt as float)
    if m.recoil = 0 and m.shake = 0
      return
    end if
    m.recoil -= m.recoil * BGE.Math.Min(1, dt * m.recoilEase)
    if m.recoil < 0.0002
      m.recoil = 0
    end if
    m.shake -= m.shake * BGE.Math.Min(1, dt * m.shakeEase)
    if m.shake < 0.01
      m.shake = 0
    end if
    m.shakePhase += dt * 55
    swing = m.shake * m.shakeRadians
    m.pitch = m.recoil + sin(m.shakePhase) * swing
    m.yaw = cos(m.shakePhase * 1.3) * swing
    if m.recoil = 0 and m.shake = 0
      m.pitch = 0
      m.yaw = 0
    end if
  end sub

  ' @return {boolean} whether there's any kick to add this frame
  function isActive() as boolean
    return m.pitch <> 0 or m.yaw <> 0
  end function

end class

' A camera space point (+x right, +y up, -z ahead, world units) in the world.
'
' @param {BGE.Math.Vector} eye
' @param {BGE.Math.Vector} forward unit view direction
' @param {BGE.Math.Vector} right unit
' @param {BGE.Math.Vector} up unit
' @param {float} x
' @param {float} y
' @param {float} z
' @return {BGE.Math.Vector}
function gunCameraToWorld(eye as BGE.Math.Vector, forward as BGE.Math.Vector, right as BGE.Math.Vector, up as BGE.Math.Vector, x as float, y as float, z as float) as BGE.Math.Vector
  return BGE.Math.VectorOps.create(eye.x + right.x * x + up.x * y - forward.x * z, eye.y + right.y * x + up.y * y - forward.y * z, eye.z + right.z * x + up.z * y - forward.z * z)
end function

' Where a tracer is, `t` (0-1, clamped) of the way from start to finish, written into `out`.
'
' @param {BGE.Math.Vector} start
' @param {BGE.Math.Vector} finish
' @param {float} t
' @param {BGE.Math.Vector} out
sub gunTracerPoint(start as BGE.Math.Vector, finish as BGE.Math.Vector, t as float, out as BGE.Math.Vector)
  if t < 0
    t = 0
  else if t > 1
    t = 1
  end if
  out.x = start.x + (finish.x - start.x) * t
  out.y = start.y + (finish.y - start.y) * t
  out.z = start.z + (finish.z - start.z) * t
end sub

' The camera target for a view at yaw and pitch with the kick added, one unit out from the eye,
' as BGE.FirstPersonControls.applyToCamera() aims it.
'
' @param {BGE.Math.Vector} eye
' @param {float} yaw
' @param {float} pitch
' @param {ViewKick} kick
' @return {BGE.Math.Vector}
function viewKickTarget(eye as BGE.Math.Vector, yaw as float, pitch as float, kick as ViewKick) as BGE.Math.Vector
  y = yaw + kick.yaw
  p = pitch + kick.pitch
  cosPitch = cos(p)
  return BGE.Math.VectorOps.create(eye.x - sin(y) * cosPitch, eye.y + sin(p), eye.z - cos(y) * cosPitch)
end function

' The rifle's spray: the half-angle (radians) of the cone a shot goes in round the aim. Small
' for the first shot after a pause, wider each shot of a burst, easing back off the trigger.
' Call update() each frame and shot() after each shot.
class GunSpray

  ' ~0.3 degrees
  baseRadians = 0.005
  ' ~0.35 degrees a shot
  perShotRadians = 0.006
  ' ~2.3 degrees
  maxRadians = 0.04
  ' back from the most to the base in about half a second
  recoverPerSecond = 0.07

  private current = 0.005

  sub new()
    m.current = m.baseRadians
  end sub

  ' @return {float} the cone's half-angle for the next shot, radians
  function radians() as float
    return m.current
  end function

  sub shot()
    m.current += m.perShotRadians
    if m.current > m.maxRadians
      m.current = m.maxRadians
    end if
  end sub

  sub update(dt as float)
    if m.current > m.baseRadians
      m.current -= m.recoverPerSecond * dt
      if m.current < m.baseRadians
        m.current = m.baseRadians
      end if
    end if
  end sub

end class

' A unit direction within `spread` radians of the unit `aim`, spread evenly over the cone's
' disc. `u1` (how far out) and `u2` (which way round) are randoms in 0-1.
'
' @param {BGE.Math.Vector} aim unit
' @param {float} spread radians
' @param {float} u1
' @param {float} u2
' @return {BGE.Math.Vector}
function gunSprayDirection(aim as BGE.Math.Vector, spread as float, u1 as float, u2 as float) as BGE.Math.Vector
  if spread <= 0
    return BGE.Math.VectorOps.create(aim.x, aim.y, aim.z)
  end if
  ' two unit vectors across the aim: side = aim x helper, lift = side x aim
  hx = 0.0
  hy = 1.0
  hz = 0.0
  if abs(aim.y) > 0.99
    hx = 1.0
    hy = 0.0
  end if
  sx = aim.y * hz - aim.z * hy
  sy = aim.z * hx - aim.x * hz
  sz = aim.x * hy - aim.y * hx
  sideLength = sqr(sx * sx + sy * sy + sz * sz)
  sx /= sideLength
  sy /= sideLength
  sz /= sideLength
  lx = sy * aim.z - sz * aim.y
  ly = sz * aim.x - sx * aim.z
  lz = sx * aim.y - sy * aim.x
  angle = spread * sqr(u1)
  turn = 2 * BGE.Math.PI * u2
  across = sin(angle)
  along = cos(angle)
  c = cos(turn) * across
  s = sin(turn) * across
  return BGE.Math.VectorOps.create(aim.x * along + sx * c + lx * s, aim.y * along + sy * c + ly * s, aim.z * along + sz * c + lz * s)
end function
```

If bsc reports the `pkg:/source/math/...` imports missing in the test build, match how `GunLighting.bs` imports math (check its header) and use the same form.

- [ ] **Step 5: Run the specs to see them pass**

Run: `cd examples/firstPerson && npm test`
Expected: all GunFeel and GunLighting specs pass.

- [ ] **Step 6: Commit**

```bash
git add examples/firstPerson/src/source/Entities/GunFeel.bs examples/firstPerson/tests/GunFeel.spec.bs examples/firstPerson/bsconfig.test.json
git commit -m "firstPerson: view kick, spray and gun effect helpers (#944)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Sounds and muzzle frames

**Files:**
- Modify: `scripts/audio.js` (`buildSfx`)
- Create: `examples/firstPerson/tools/prepare-gun-feel.js`
- Create (generated): `examples/firstPerson/src/sounds/gun_fire_1.wav`, `gun_fire_2.wav`, `gun_fire_3.wav`, `gun_empty.wav`, `gun_reload.wav`, `hit_wall.wav`, `hit_drone.wav`; `examples/firstPerson/src/images/muzzle_1.webp`, `muzzle_2.webp`, `muzzle_3.webp`
- Modify: `examples/firstPerson/CREDITS.md`

**Interfaces:**
- Produces: the files above at those `pkg:/` paths (`pkg:/sounds/gun_fire_1.wav`, `pkg:/images/muzzle_1.webp`, ...). Each muzzle frame is square, pointing from the muzzle toward the crosshair, its centre being the flash's centre.

- [ ] **Step 1: Give buildSfx an optional sample rate**

In `scripts/audio.js`, change `buildSfx`'s signature and the `-ar` argument:

```js
// @param {string[]} inputs - one file, or several to mix together
// @param {{start?: number, end?: number, sampleRate?: number}} [options] - sampleRate defaults to 22050
// @return {number} the output's size in bytes
function buildSfx(inputs, out, { start, end, sampleRate = 22050 } = {}) {
```

and in its first `ffmpeg([...])` call replace `'-ar', '22050'` with `'-ar', String(sampleRate)`. Update the header comment line for `sfx` to say "22.05 kHz by default". The CLI is unchanged.

- [ ] **Step 2: Write the asset script**

Create `examples/firstPerson/tools/prepare-gun-feel.js`:

```js
#!/usr/bin/env node
// Builds firstPerson's gun sounds and muzzle flash frames from the source downloads (#944).
// Needs ffmpeg on PATH. Plain Node (runs on Windows).
//
//   SHOOTER_DIR=.../shooter node examples/firstPerson/tools/prepare-gun-feel.js
//
// SHOOTER_DIR holds: q009/ (Sauerbraten weapon sounds), reloads/ (Gun reload sounds),
// kenney_impact-sounds/, kenney_sci-fi-sounds/ and "RC Art - Muzzle Effects/".

const path = require('path');
const sharp = require('sharp');
const { requireFfmpeg, buildSfx } = require('../../../scripts/audio.js');

const SRC = process.env.SHOOTER_DIR;
if (!SRC) {
  console.error('Set SHOOTER_DIR to the folder holding the sound and muzzle packs.');
  process.exit(1);
}
const OUT = path.join(__dirname, '..', 'src');
const RATE = 16000;
// the gun's reload, seconds: the reload sound is cut to it (Gun.reloadSeconds matches)
const RELOAD_SECONDS = 1.5;
// fire takes are cut short: at 5 rounds a second the next shot cuts the tail anyway
const FIRE_SECONDS = 0.35;
// the flash's direction on screen, degrees counterclockwise from pointing right: from the
// muzzle at rest (camera space x 0.198, y -0.219 units per metre) toward the crosshair
const FLASH_DEGREES = 132;

const SOUNDS = [
  ['q009/minigun.ogg', 'gun_fire_1.wav', { end: FIRE_SECONDS }],
  ['q009/minigun2.ogg', 'gun_fire_2.wav', { end: FIRE_SECONDS }],
  ['q009/minigun3.ogg', 'gun_fire_3.wav', { end: FIRE_SECONDS }],
  ['q009/outofammo.ogg', 'gun_empty.wav', {}],
  ['reloads/assaultriflereload1.wav', 'gun_reload.wav', { end: RELOAD_SECONDS }],
  ['kenney_impact-sounds/Audio/impactMetal_light_000.ogg', 'hit_wall.wav', {}],
  ['kenney_sci-fi-sounds/Audio/impactMetal_000.ogg', 'hit_drone.wav', {}],
];

async function muzzleFrames() {
  for (let i = 1; i <= 3; i++) {
    const from = path.join(SRC, 'RC Art - Muzzle Effects', 'Sprites', 'Muzzle Large Fire', `Muzzle Large Fire_${i}.png`);
    const to = path.join(OUT, 'images', `muzzle_${i}.webp`);
    // sharp turns clockwise for a positive angle; the sprites point right
    await sharp(from)
      .rotate(-FLASH_DEGREES, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ lossless: true, effort: 6, exact: true })
      .toFile(to);
    console.log(to);
  }
}

(async () => {
  requireFfmpeg();
  let total = 0;
  for (const [from, to, options] of SOUNDS) {
    const size = buildSfx([path.join(SRC, from)], path.join(OUT, 'sounds', to), { ...options, sampleRate: RATE });
    total += size;
    console.log(`${to}: ${(size / 1024).toFixed(1)} KB`);
  }
  console.log(`sounds: ${(total / 1024).toFixed(1)} KB`);
  await muzzleFrames();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
```

- [ ] **Step 3: Run it**

Run: `SHOOTER_DIR=/Users/mpearce/Downloads/bge/shooter node examples/firstPerson/tools/prepare-gun-feel.js`
Expected: seven WAV lines and a `sounds:` total **≤ 130 KB**, then three `muzzle_*.webp` paths. If the total is over, lower `FIRE_SECONDS` to 0.3 first, then `RATE` to 11025, and run again.

Check the reload's real trimmed length (trimming silence can make it shorter than 1.5 s):

Run: `npm run audio -- info examples/firstPerson/src/sounds/gun_reload.wav`
Note the duration; Task 4 sets `Gun.reloadSeconds` to it (rounded to 0.05 s, between 1.2 and 1.5).

Look at one frame (Read tool on `examples/firstPerson/src/images/muzzle_1.webp`): the flame should point up-left.

- [ ] **Step 4: Credit the assets**

Append to the table in `examples/firstPerson/CREDITS.md` (after the arms row):

```markdown
| `src/sounds/gun_fire_1.wav`, `gun_fire_2.wav`, `gun_fire_3.wav`, `gun_empty.wav` (from `minigun.ogg`, `minigun2.ogg`, `minigun3.ogg`, `outofammo.ogg`; adapted: cut short, mono 16 kHz, by `tools/prepare-gun-feel.js`) | Q009 | [CC-BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Q009's Sauerbraten weapon sounds |
| `src/sounds/gun_reload.wav` (`assaultriflereload1.wav`, cut to the reload, mono 16 kHz) | - | CC0 | [Gun reload sounds](https://opengameart.org/content/gun-reload-sounds) |
| `src/sounds/hit_wall.wav` (`impactMetal_light_000.ogg`, mono 16 kHz) | Kenney | CC0 | [Impact Sounds](https://kenney.nl/assets/impact-sounds) |
| `src/sounds/hit_drone.wav` (`impactMetal_000.ogg`, mono 16 kHz) | Kenney | CC0 | [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds) |
| `src/images/muzzle_1.webp`, `muzzle_2.webp`, `muzzle_3.webp` ("Muzzle Large Fire" 1-3, rotated by `tools/prepare-gun-feel.js`) | Reactorcore | CC0 | [Gun muzzle flash effects](https://opengameart.org/content/gun-muzzle-flash-effects-fire-and-ion-and-melee) |
```

and add `tools/prepare-gun-feel.js` to the "made for this repo" tools row.

- [ ] **Step 5: Check credits**

Run: `npm run check:credits`
Expected: passes (no uncredited files).

- [ ] **Step 6: Commit**

```bash
git add scripts/audio.js examples/firstPerson/tools/prepare-gun-feel.js examples/firstPerson/src/sounds examples/firstPerson/src/images/muzzle_*.webp examples/firstPerson/CREDITS.md
git commit -m "firstPerson: gun sounds and muzzle flash frames (#944)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: GunEffects entity

**Files:**
- Create: `examples/firstPerson/src/source/Entities/GunEffects.bs`
- Modify: `examples/firstPerson/src/source/main.bs` (load sounds)

**Interfaces:**
- Consumes: `GunHitKind`, `gunTracerPoint()` (Task 1); the sound files (Task 2).
- Produces:
  - `interface GunEffectsArgs extends roAssociativeArray` — `bursts as BGE.ParticleBurstPool`, `metre as float`
  - `class GunEffects extends BGE.GameEntity`:
    - `sub shot(muzzle as BGE.Math.Vector, hit as BGE.Math.Vector, kind as GunHitKind)` — tracer from muzzle to hit, then impact burst + sound at hit (none for `GunHitKind.none`)
    - `sub fired()` — a random fire sound
    - `sub emptyClick()`
    - `sub reloadStarted()`
  - Sound keys loaded in main.bs: `gunFire1`, `gunFire2`, `gunFire3`, `gunEmpty`, `gunReload`, `hitWall`, `hitDrone`

- [ ] **Step 1: Load the sounds**

In `examples/firstPerson/src/source/main.bs`, after `game.load3dModel("gun", ...)`:

```brighterscript
  ' the gun's sounds (GunEffects)
  for i = 1 to 3
    game.loadSound("gunFire" + i.toStr(), "pkg:/sounds/gun_fire_" + i.toStr() + ".wav")
  end for
  game.loadSound("gunEmpty", "pkg:/sounds/gun_empty.wav")
  game.loadSound("gunReload", "pkg:/sounds/gun_reload.wav")
  game.loadSound("hitWall", "pkg:/sounds/hit_wall.wav")
  game.loadSound("hitDrone", "pkg:/sounds/hit_drone.wav")
```

- [ ] **Step 2: Write GunEffects.bs**

Create `examples/firstPerson/src/source/Entities/GunEffects.bs`:

```brighterscript
' BrighterScript Game Engine example project.
' Copyright (c) 2020-2026 Mark Pearce. Licensed under examples/LICENSE (not MIT):
' learn from it and reuse snippets freely, but don't publish this example, or a
' reskin of it, to the Roku Channel Store or any other game store.

import "GunFeel.bs"

' What MainScene hands the gun's effects when it adds them.
interface GunEffectsArgs extends roAssociativeArray
  ' shared with the drones' death bursts
  bursts as BGE.ParticleBurstPool
  ' world units per metre
  metre as float
end interface

' One pooled tracer: a short run of glows sliding from the muzzle to where the shot landed.
interface GunTracer extends roAssociativeArray
  glows as BGE.Image[]
  start as BGE.Math.Vector
  finish as BGE.Math.Vector
  ' 0-1 along the path per glow behind the head (a fixed spacing, so per shot)
  trail as float
  elapsed as float
  active as boolean
  ' nothing was hit: it fades as it runs out to the range
  fades as boolean
  ' once played: its impact waits for it to arrive
  kind as GunHitKind
  direction as BGE.Math.Vector
end interface

' The rifle's shot effects: a tracer from the muzzle to the hit point in ~60 ms, then sparks and
' a sound where it landed; and the fire, empty and reload sounds. Everything is made once:
' TRACERS tracers of GLOWS glows each (camera-facing images, drawn after the rooms like
' DroneShot), two burst styles for the shared ParticleBurstPool, and the sound keys main.bs
' loads. Sounds: fire and reload on channel 0 (each shot cutting the last one's tail), impacts
' on channel 1 where the device has one; with one channel impacts are skipped, never the shot.
class GunEffects extends BGE.GameEntity

  tracerSeconds = 0.06

  private bursts as BGE.ParticleBurstPool
  private tracers = [] as GunTracer[]
  ' the next tracer to use when all are busy (the oldest)
  private nextTracer = 0
  private wallStyle as BGE.ParticleBurstStyle
  private droneStyle as BGE.ParticleBurstStyle
  private fireSounds = ["gunFire1", "gunFire2", "gunFire3"]
  private impactChannel = -1
  ' world units between glows
  private glowSpacing = 0.0
  private glowAlpha = [255, 170, 90]
  private scratch as BGE.Math.Vector

  sub new(game as BGE.Game)
    super(game)
    m.name = "GunEffects"
  end sub

  override sub onCreate(args as roAssociativeArray)
    setup = args as GunEffectsArgs
    m.bursts = setup.bursts
    u = setup.metre
    m.glowSpacing = 0.3 * u
    m.scratch = BGE.Math.VectorOps.create()
    if m.game.getSoundChannelCount() > 1
      m.impactChannel = 1
    end if
    glow = makeTracerGlow()
    size = 0.14 * u
    for i = 0 to 3
      tracer = {glows: [] as BGE.Image[], start: BGE.Math.VectorOps.create(), finish: BGE.Math.VectorOps.create(), trail: 0, elapsed: 0, active: false, fades: false, kind: GunHitKind.none, direction: BGE.Math.VectorOps.create()} as GunTracer
      for j = 0 to m.glowAlpha.count() - 1
        image = new BGE.Image(m, glow, {drawMode: BGE.SceneObjectDrawMode.directScaled, isShaded: false, room: BGE.NO_ROOM})
        ' each glow behind the head a little smaller
        image.scale = BGE.Math.createScaleVector(size * (1 - j * 0.2) / glow.GetWidth())
        image.setAnchor(0.5, 0.5)
        image.offset = BGE.Math.VectorOps.create()
        image.enabled = false
        m.addDrawable("tracer" + i.toStr() + "_" + j.toStr(), image)
        tracer.glows.push(image)
      end for
      m.tracers.push(tracer)
    end for
    options = {unitsPerMetre: u} as BGE.ParticlePresetOptions
    m.wallStyle = BGE.ParticlePresets.inUnits({
      shape: BGE.ParticleShape.Rectangle,
      count: 6,
      startColor: &hFFF0B0,
      endColor: &hFF8020,
      startSize: 0.04,
      endSize: 0.015,
      sizeInWorldUnits: true,
      lifetime: 0.25,
      lifetimeSpread: 0.08,
      speed: 2.5,
      speedSpread: 1.0,
      lift: 0.5,
      liftSpread: 0.5,
      spreadRadians: 0.9,
      acceleration: BGE.Math.VectorOps.create(0, -9, 0)
    }, options)
    m.droneStyle = BGE.ParticlePresets.inUnits({
      shape: BGE.ParticleShape.Rectangle,
      count: 8,
      startColor: &hFFFFFF,
      endColor: &hFF9030,
      startSize: 0.05,
      endSize: 0.02,
      sizeInWorldUnits: true,
      lifetime: 0.3,
      lifetimeSpread: 0.1,
      speed: 3.0,
      speedSpread: 1.0,
      lift: 0.5,
      liftSpread: 0.5,
      spreadRadians: 1.2,
      acceleration: BGE.Math.VectorOps.create(0, -9, 0)
    }, options)
  end sub

  ' A shot from `muzzle` that landed at `hit` (or ran out at the range: GunHitKind.none).
  '
  ' @param {BGE.Math.Vector} muzzle world space
  ' @param {BGE.Math.Vector} hit world space
  ' @param {GunHitKind} kind
  sub shot(muzzle as BGE.Math.Vector, hit as BGE.Math.Vector, kind as GunHitKind)
    tracer = m.freeTracer()
    tracer.start.x = muzzle.x
    tracer.start.y = muzzle.y
    tracer.start.z = muzzle.z
    tracer.finish.x = hit.x
    tracer.finish.y = hit.y
    tracer.finish.z = hit.z
    dx = hit.x - muzzle.x
    dy = hit.y - muzzle.y
    dz = hit.z - muzzle.z
    length = sqr(dx * dx + dy * dy + dz * dz)
    if length < 1
      length = 1
    end if
    tracer.direction.x = dx / length
    tracer.direction.y = dy / length
    tracer.direction.z = dz / length
    tracer.trail = m.glowSpacing / length
    tracer.elapsed = 0
    tracer.active = true
    tracer.fades = kind = GunHitKind.none
    tracer.kind = kind
    m.placeTracer(tracer)
  end sub

  ' A shot left the muzzle: one of the fire sounds, at random.
  sub fired()
    m.game.playSound(m.fireSounds[Rnd(3) - 1], 100, 0)
  end sub

  sub emptyClick()
    m.game.playSound("gunEmpty", 100, 0)
  end sub

  sub reloadStarted()
    m.game.playSound("gunReload", 100, 0)
  end sub

  override sub onUpdate(dt as float)
    for each tracer in m.tracers
      if tracer.active
        tracer.elapsed += dt
        if tracer.elapsed >= m.tracerSeconds
          m.endTracer(tracer)
        else
          m.placeTracer(tracer)
        end if
      end if
    end for
  end sub

  ' The glows where the tracer is now: the head, then each glow a spacing behind it.
  private sub placeTracer(tracer as GunTracer)
    t = tracer.elapsed / m.tracerSeconds
    fade = 1.0
    if tracer.fades
      fade = 1 - t
    end if
    for j = 0 to tracer.glows.count() - 1
      image = tracer.glows[j]
      gunTracerPoint(tracer.start, tracer.finish, t - j * tracer.trail, image.offset)
      image.alpha = m.glowAlpha[j] * fade
      image.enabled = true
    end for
  end sub

  ' Arrived: hide it, then the impact.
  private sub endTracer(tracer as GunTracer)
    tracer.active = false
    for each image in tracer.glows
      image.enabled = false
    end for
    kind = tracer.kind
    if kind = GunHitKind.none
      return
    end if
    ' the sparks fly back toward the shooter
    back = m.scratch
    back.x = -tracer.direction.x
    back.y = -tracer.direction.y
    back.z = -tracer.direction.z
    if kind = GunHitKind.wall
      m.bursts.play(tracer.finish, back, m.wallStyle)
      m.playImpact("hitWall")
    else
      m.bursts.play(tracer.finish, back, m.droneStyle)
      m.playImpact("hitDrone")
    end if
  end sub

  private sub playImpact(key as string)
    if m.impactChannel >= 0
      m.game.playSound(key, 90, m.impactChannel)
    end if
  end sub

  ' An idle tracer, else the oldest (its impact plays now, early).
  private function freeTracer() as GunTracer
    for each tracer in m.tracers
      if not tracer.active
        return tracer
      end if
    end for
    tracer = m.tracers[m.nextTracer]
    m.nextTracer = (m.nextTracer + 1) mod m.tracers.count()
    m.endTracer(tracer)
    return tracer
  end function

end class

' The tracers' glow: a soft yellow-white blob, 32 px.
'
' @return {roRegion}
function makeTracerGlow() as roRegion
  bmp = CreateObject("roBitmap", {width: 32, height: 32, alphaEnable: true})
  bmp.Clear(&h00000000)
  bmp.DrawRect(4, 10, 24, 12, &hFFB04050)
  bmp.DrawRect(10, 4, 12, 24, &hFFB04050)
  bmp.DrawRect(7, 7, 18, 18, &hFFD06090)
  bmp.DrawRect(10, 10, 12, 12, &hFFF0A0D0)
  bmp.DrawRect(13, 13, 6, 6, &hFFFFF0FF)
  bmp.Finish()
  return CreateObject("roRegion", bmp, 0, 0, 32, 32)
end function
```

Note: `BGE.ParticleBurstPool.play()` may keep the `position`/`direction` vectors it's handed; check its body (`src/source/engine/drawables/ParticleBurstPool.bs`, `play()`). If it stores rather than copies them, pass `BGE.Math.VectorOps.copy(...)` for both (per impact, a few times a second at most, is fine).

- [ ] **Step 3: Validate**

Run: `cd examples/firstPerson && npx bsc --create-package=false`
Expected: no errors. (GunEffects isn't added to the scene yet; this checks types and imports.)

- [ ] **Step 4: Commit**

```bash
git add examples/firstPerson/src/source/Entities/GunEffects.bs examples/firstPerson/src/source/main.bs
git commit -m "firstPerson: GunEffects, the shot's tracer, sparks and sounds (#944)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Wire the effects and kick into the gun, player and scene

**Files:**
- Modify: `examples/firstPerson/src/source/Entities/Gun.bs` (`GunArgs`, fields, `onCreate`, `onUpdate`, `fire`)
- Modify: `examples/firstPerson/src/source/Entities/Player.bs` (`PlayerArgs`, `onUpdate`)
- Modify: `examples/firstPerson/src/source/Scenes/MainScene.bs` (`onCreate`, `onUpdate`, `addDrones`, `updateHud`)
- Modify: `examples/firstPerson/src/source/Hud.bs` (`HudState`)

**Interfaces:**
- Consumes: `GunEffects` (`shot`, `fired`, `emptyClick`, `reloadStarted`), `ViewKick`, `viewKickTarget()`, `gunCameraToWorld()`, `GunHitKind`.
- Produces:
  - `GunArgs.effects as GunEffects`, `GunArgs.kick as ViewKick`
  - `PlayerArgs.kick as ViewKick`
  - `Gun.killMarkerSeconds as float` (public, seconds left of the kill marker)
  - `HudState.killMarker as boolean`

- [ ] **Step 1: Gun args and fields**

In `Gun.bs`, add `import "GunEffects.bs"` and `import "GunFeel.bs"` after `import "GunLighting.bs"`. Add to `GunArgs`:

```brighterscript
  ' the shot's tracer, sparks and sounds
  effects as GunEffects
  ' the view's recoil and shake, which the player adds when it applies the camera
  kick as ViewKick
```

Add public fields after `hitMarkerSeconds = 0.0`:

```brighterscript
  ' seconds left of a kill marker, for the HUD's crosshair
  killMarkerSeconds = 0.0
```

and private fields after `private camera as BGE.Camera3d`:

```brighterscript
  private effects as GunEffects
  private viewKick as ViewKick
  private spray as GunSpray = invalid
```

and in `onCreate`, after `m.range *= u`: `m.spray = new GunSpray()`.

Set `reloadSeconds` to the reload sound's trimmed length measured in Task 2 Step 3 (e.g. `reloadSeconds = 1.45`), and update the class comment's "reloads in 1.2 s" to match.

- [ ] **Step 2: Keep them in onCreate**

In `Gun.onCreate`, after `m.camera = setup.camera`:

```brighterscript
    m.effects = setup.effects
    m.viewKick = setup.kick
```

- [ ] **Step 3: Advance the kick and the kill marker, and sound reloads**

In `Gun.onUpdate`, after the `hitMarkerSeconds` countdown:

```brighterscript
    if m.killMarkerSeconds > 0
      m.killMarkerSeconds -= dt
    end if
    ' before the player applies the camera this frame (entities update newest first)
    m.viewKick.update(dt)
    m.spray.update(dt)
```

Replace the reload/fire branch:

```brighterscript
    else if controls.isActionPressed("reload") and m.ammo < m.magazineSize
      m.startReload()
    else if m.cooldown <= 0 and (controls.isActionHeld("fire") or controls.isActionPressed("fire"))
      ' pressed too: a tap shorter than a frame is never seen held
      if m.ammo > 0
        m.fire()
      else
        m.effects.emptyClick()
        m.startReload()
      end if
    end if
```

and add:

```brighterscript
  private sub startReload()
    m.reloadTime = 0
    m.effects.reloadStarted()
  end sub
```

`emptyClick()` and `reloadStarted()` both play on channel 0, so the reload cuts the click. If that sounds wrong on device, delay the reload sound: start it from `onUpdate` once `m.reloadTime >= 0.2` (keep a `reloadSounded` flag) and note it in the commit.

- [ ] **Step 4: Effects from fire()**

In `Gun.fire()`, after `m.flashSeconds = 0.06` add `m.effects.fired()`. After the assist's
bend (`aim = m.assist.shotDirection(eye, aim)`'s `end if`) and before `dx = aim.x`, add the
spray (after the assist, so a bent shot still sprays):

```brighterscript
    aim = gunSprayDirection(aim, m.spray.radians(), Rnd(0), Rnd(0))
    m.spray.shot()
```

Replace the tail from `if invalid <> hit` to the end of the sub with:

```brighterscript
    kind = GunHitKind.wall
    if best >= m.range
      kind = GunHitKind.none
    end if
    if invalid <> hit
      m.hitMarkerSeconds = 0.15
      hitTarget = hit as ShotTarget
      hitTarget.onShot(m.damage, best)
      kind = GunHitKind.drone
      if not hitTarget.canBeShot
        kind = GunHitKind.kill
        m.killMarkerSeconds = 0.3
      end if
    end if
    if kind = GunHitKind.kill
      m.viewKick.kick(1)
    else
      m.viewKick.kick(0.35)
    end if
    hitPoint = BGE.Math.VectorOps.create(eye.x + dx * best, eye.y + dy * best, eye.z + dz * best)
    m.effects.shot(m.muzzleWorld(eye), hitPoint, kind)
  end sub

  ' The muzzle in the world: the flash's camera space spot (or, with no gun drawn, about where
  ' it would be) through the camera's basis.
  private function muzzleWorld(eye as BGE.Math.Vector) as BGE.Math.Vector
    u = m.unit
    x = 0.2 * u
    y = -0.22 * u
    z = -1.1 * u
    if invalid <> m.muzzleFlash
      offset = m.muzzleFlash.offset
      x = offset.x
      y = offset.y
      z = offset.z
    end if
    return gunCameraToWorld(eye, m.camera.orientation, m.camera.getRightVector(), m.camera.getUpVector(), x, y, z)
  end function
```

Check `traceShot()`'s return for "nothing hit" (`Level/ShipLevel.bs`): if it returns exactly `maxDistance` when no wall is in range, `best >= m.range` is right; if it returns something else (e.g. a large sentinel), match that and clamp `best` to `m.range` before building `hitPoint`. Check `m.camera.orientation` is unit length (`Camera3d.setTarget()`); if not, normalize a copy.

`Task 5` replaces `m.muzzleFlash` with three images; `muzzleWorld()` then reads `m.flashOffsetX/Y/Z` instead (Task 5 Step 3 shows the change).

- [ ] **Step 5: The player adds the kick**

In `Player.bs`, add `import "GunFeel.bs"`, add to `PlayerArgs`:

```brighterscript
  ' the gun's recoil and shake, added to the view (not the aim) when applying the camera
  kick as ViewKick
```

a private field `private viewKick as ViewKick = invalid`, set it in `onCreate` (`m.viewKick = setup.kick`, using whatever the local for the args is there), and in `onUpdate` replace `m.controls.applyToCamera(m.camera, m.eye)` (line ~151, the per-frame one, not the one in onCreate) with:

```brighterscript
    m.controls.applyToCamera(m.camera, m.eye)
    if invalid <> m.viewKick
      if m.viewKick.isActive()
        m.camera.setTarget(viewKickTarget(m.eye, m.controls.yaw, m.controls.pitch, m.viewKick))
      end if
    end if
```

- [ ] **Step 6: The scene makes the bursts, effects and kick**

In `MainScene.bs`, add `import "../Entities/GunEffects.bs"` and `import "../Entities/GunFeel.bs"`. Add fields:

```brighterscript
  private bursts as BGE.ParticleBurstPool
  private viewKick as ViewKick
```

In `onCreate`, before the `if m.flying` block:

```brighterscript
    m.viewKick = new ViewKick()
    ' shared by the gun's sparks and the drones' death bursts
    m.bursts = new BGE.ParticleBurstPool(m.game)
    m.game.addEntity(m.bursts)
```

Pass `kick: m.viewKick` in the `PlayerArgs` literal. Before `weapon = new Gun(m.game)`:

```brighterscript
    effects = new GunEffects(m.game)
    m.game.addEntity(effects, {bursts: m.bursts, metre: m.metre} as GunEffectsArgs)
```

and add `effects: effects, kick: m.viewKick` to the `GunArgs` literal. In `addDrones`, delete the two lines making `bursts` and pass `bursts: m.bursts` in `DroneArgs`. In `onDestroy` add `m.bursts = invalid` and `m.viewKick = invalid`.

In `onUpdate`'s flying path, after `m.fps.applyToCamera(m.camera, m.eye)`:

```brighterscript
    if m.viewKick.isActive()
      m.camera.setTarget(viewKickTarget(m.eye, m.fps.yaw, m.fps.pitch, m.viewKick))
    end if
```

(Flying, the scene applies the camera before the gun updates, so the kick shown is a frame old; fine for a debug mode.)

- [ ] **Step 7: HUD state carries the kill**

In `Hud.bs`'s `HudState`, after `hitMarker as boolean`:

```brighterscript
  ' the shot finished a drone: bigger marker
  killMarker as boolean
```

In `MainScene.onCreate`'s `m.hudState = {...}` literal add `killMarker: false`; in `updateHud` add `state.killMarker = weapon.killMarkerSeconds > 0`.

- [ ] **Step 8: Validate and test**

Run: `npm run check`
Expected: lint, validate and tests pass.

- [ ] **Step 9: Run it on the Ultra**

Use the `rokubot-examples` skill to sideload firstPerson to the Ultra and fire at a wall, at a drone, and into open space (e.g. down the long corridor), and fire empty. Expected: a tracer each shot, a long burst at a wall scattering its sparks a little wider than the first shots (spray), sparks and an impact sound on walls and drones, none on a miss, the view kicks up and shakes (more on a kill), the click then the reload sound. Fix anything off before committing.

- [ ] **Step 10: Commit**

```bash
git add examples/firstPerson/src/source
git commit -m "firstPerson: tracers, impacts, sounds and view kick on each shot (#944)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Muzzle flash frames, tint lift and a stronger sprite kick

**Files:**
- Modify: `examples/firstPerson/src/source/Entities/Gun.bs` (`onCreate` flash block, `pose`, `updateTint`, `releaseBake`, `muzzleWorld`, delete `flashRegion`)

**Interfaces:**
- Consumes: `pkg:/images/muzzle_1.webp`..`muzzle_3.webp` (Task 2).
- Produces: nothing new for other tasks.

- [ ] **Step 1: Three flash images instead of the star**

Replace the field `private muzzleFlash as BGE.Image = invalid` with:

```brighterscript
  ' the flash frames (one shown a shot, at random), the one showing, and its spot at rest
  private flashes = [] as BGE.Image[]
  private muzzleFlash as BGE.Image = invalid
  private flashOffsetX = 0.0
  private flashOffsetY = 0.0
  private flashOffsetZ = 0.0
```

In `onCreate`, replace the block from `flashSize = 0.33 * u` to `m.game.getViewLayer().add(m.muzzleFlash)` with:

```brighterscript
    ' ~1.5x the old star; its centre a little toward the crosshair from the muzzle, as the
    ' frames are drawn centred on the flame
    flashSize = 0.5 * u
    m.flashOffsetX = m.restX + m.muzzleX - 0.04 * u
    m.flashOffsetY = m.restY + m.muzzleY + 0.04 * u
    m.flashOffsetZ = m.restZ + m.muzzleZ
    for i = 1 to 3
      name = "muzzle_" + i.toStr()
      bitmap = m.game.getBitmap(name, false)
      if invalid = bitmap
        m.game.loadBitmap(name, "pkg:/images/" + name + ".webp")
        bitmap = m.game.getBitmap(name)
      end if
      if invalid <> bitmap
        flash = new BGE.Image(invalid, CreateObject("roRegion", bitmap, 0, 0, bitmap.GetWidth(), bitmap.GetHeight()), {regionId: name})
        flash.scale = BGE.Math.createScaleVector(flashSize / bitmap.GetWidth())
        flash.setAnchor(0.5, 0.5)
        ' in front of the gun: the sprite stands at the gun's middle, nearer than the muzzle
        flash.sortBias = u
        flash.isShaded = false
        flash.enabled = false
        flash.offset = BGE.Math.VectorOps.create(m.flashOffsetX, m.flashOffsetY, m.flashOffsetZ)
        m.game.getViewLayer().add(flash)
        m.flashes.push(flash)
      end if
    end for
```

Delete `flashRegion()` and its doc comment.

- [ ] **Step 2: Pick a frame per shot**

In `fire()`, after `m.flashSeconds = 0.06`:

```brighterscript
    if m.flashes.count() > 0
      if invalid <> m.muzzleFlash
        m.muzzleFlash.enabled = false
      end if
      m.muzzleFlash = m.flashes[Rnd(m.flashes.count()) - 1]
    end if
```

In `pose()`, replace the flash block (from `' counted down after it's shown` to its `end if`) with:

```brighterscript
    ' counted down after it's shown, so it's drawn at least the frame it starts
    if invalid <> m.muzzleFlash
      if m.flashSeconds > 0
        m.muzzleFlash.enabled = true
        flashOffset = m.muzzleFlash.offset
        flashOffset.x = m.flashOffsetX + dx
        flashOffset.y = m.flashOffsetY + dy
        flashOffset.z = m.flashOffsetZ + dz
        m.flashSeconds -= dt
      else if m.muzzleFlash.enabled
        m.muzzleFlash.enabled = false
      end if
    end if
```

(`x`, `y`, `z` locals in `pose()` were only used by the flash; delete them if bslint flags them unused.)

- [ ] **Step 3: muzzleWorld reads the rest spot**

In `muzzleWorld()` (Task 4), replace the `if invalid <> m.muzzleFlash ... end if` block with:

```brighterscript
    if m.flashes.count() > 0
      x = m.flashOffsetX
      y = m.flashOffsetY
      z = m.flashOffsetZ
    end if
```

- [ ] **Step 4: Release all three**

In `releaseBake()`, replace the `m.muzzleFlash` removal with:

```brighterscript
    for each flash in m.flashes
      m.game.getViewLayer().remove(flash)
    end for
    m.flashes = [] as BGE.Image[]
```

(keep `m.muzzleFlash = invalid` at the end).

- [ ] **Step 5: The flash lifts the gun's tint**

In `updateTint()`, after `b = gunTintChannel(now.z, m.tintBakedB)`:

```brighterscript
    if m.flashSeconds > 0
      ' the flash lights the gun: halfway to full, at once (not eased)
      r += (1 - r) * 0.5
      g += (1 - g) * 0.5
      b += (1 - b) * 0.5
      m.tintR = r
      m.tintG = g
      m.tintB = b
    end if
```

- [ ] **Step 6: A stronger sprite kick**

In `pose()`, change `dz = m.kick * 0.05 * u` to `dz = m.kick * 0.08 * u` and the sprite's rise `dy += m.kick * 0.012 * u` to `dy += m.kick * 0.02 * u`.

- [ ] **Step 7: Validate**

Run: `npm run check`
Expected: passes.

- [ ] **Step 8: Look on the Ultra**

With `rokubot-examples`, fire and screenshot mid-flash (hold fire). Expected: the flame points from the muzzle toward the crosshair and sits at the muzzle. If it's off, adjust `FLASH_DEGREES` in `tools/prepare-gun-feel.js` (re-run it) or the ±0.04 offsets.

- [ ] **Step 9: Commit**

```bash
git add examples/firstPerson/src/source/Entities/Gun.bs examples/firstPerson/src/images examples/firstPerson/tools
git commit -m "firstPerson: muzzle flash frames, the flash lighting the gun, stronger kick (#944)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Hit and kill marker ticks

**Files:**
- Modify: `examples/firstPerson/src/source/Hud.bs` (`draw`)

**Interfaces:**
- Consumes: `HudState.hitMarker`, `HudState.killMarker` (Task 4).

- [ ] **Step 1: Draw the ticks**

In `Hud.draw`, after the four crosshair `drawRectangle` lines (the non-shadow ones):

```brighterscript
    ' hit: four short diagonal ticks round the crosshair; a kill, longer
    if state.hitMarker or state.killMarker
      inner = gap + tick
      outer = inner + tick
      if state.killMarker
        outer = inner + Int(tick * 1.8)
      end if
      for sx = -1 to 1 step 2
        for sy = -1 to 1 step 2
          for t = 0 to thick - 1
            ui.drawLine(cx + sx * inner + t, cy + sy * inner, cx + sx * outer + t, cy + sy * outer, m.hitColor)
          end for
        end for
      end for
    end if
```

Check `BGE.Renderer.drawLine`'s signature in `src/source/engine/renderer/Renderer.bs` (x1, y1, x2, y2, rgba) and update the class comment's crosshair line to mention the ticks.

- [ ] **Step 2: Validate**

Run: `npm run check`
Expected: passes.

- [ ] **Step 3: Look on the Ultra**

With `rokubot-examples`, shoot a drone and screenshot: red crosshair with four diagonal ticks; on the killing shot, longer ticks that last longer.

- [ ] **Step 4: Commit**

```bash
git add examples/firstPerson/src/source/Hud.bs
git commit -m "firstPerson: hit and kill marker ticks round the crosshair (#944)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Frame rate, docs and PR

**Files:**
- Modify: `examples/firstPerson/README.md` (the gun's description, the asset tool)

- [ ] **Step 1: Measure on the Ultra and the Express**

For each device (Ultra .102, Express .118; check the dev app on each isn't someone else's first), sideload `main` and this branch with `perf=1` and `at=` a room with drones in view, hold fire for 10 s, and note the PERF fps lines. Expected: this branch within noise of main. If not, cut the cost: fewer glows per tracer (2), fewer spark counts, then report.

- [ ] **Step 2: README**

In `examples/firstPerson/README.md`, where the gun is described, add a sentence: shots have sound, a tracer and sparks where they land, the view kicks and shakes, and the crosshair ticks on a hit. Where `tools/prepare-assets.sh` is mentioned, add `tools/prepare-gun-feel.js` (sounds and muzzle frames, from `SHOOTER_DIR`).

- [ ] **Step 3: Full checks**

Run: `npm run check && npm run check:credits && npm run check:zip-size`
Expected: all pass; firstPerson's zip well under 6.5 MB.

- [ ] **Step 4: Commit and open the PR**

```bash
git add examples/firstPerson/README.md
git commit -m "firstPerson: README for the gun's feel (#944)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -u origin feature/944-gun-feel
```

Open the PR with `gh pr create` (body via the `pr-voice` skill, `Closes #944`, the Ultra/Express fps numbers, ending with the Claude Code attribution line). Don't merge.
