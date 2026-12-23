---
title: Controller Input
group: Guides
order: 6
---

# Controller Input

A phone or tablet's browser can act as a twin-stick controller for your
channel - no app install, no SceneGraph, no second computer. The Roku
itself hosts a small web page; a player opens it in their browser over the
local network.

## Enabling it

```brighterscript
game.enableControllerInput()   ' starts the server on port 8888
```

Show the connection URL somewhere in your UI so a player knows what to
open:

```brighterscript
label.setText(game.getControllerConnectionInfo())
```

`game.getConnectedControllerCount()` is how many phone/browser controllers
are connected. It's cheap enough to compare every frame, e.g. to hide that
URL once one connects (thirdPerson's Controls screen does).

## Mapping input

`game.controls` (a `BGE.Controller.ControlMap`) is the only concept you
need: bind a logical action/axis name once, then read it every frame -
your game code never has to know whether the remote or a connected
controller produced the input.

```brighterscript
game.controls.bindAction("jump", "OK", "ok")   ' name, remoteButton, controllerButton
game.controls.bindAxis("move")                 ' defaults to the controller's stick "1"
```

`controllerButton`/the stick name are whatever the browser page sends - the built-in
page's default on-screen buttons send `"ok"`/`"b"`/`"back"` (not their on-screen "A"/"B"/
"Back" labels) and its two sticks send `"1"`/`"2"` (a game can choose other buttons - see
"Choosing the page's buttons and sticks" below), but a custom page can send any name
it likes (e.g. `"reload"`) and bind to it with no engine change. When a real gamepad is
connected, the built-in page also sends its standard-mapping face/menu buttons under
these same names (alongside their raw numeric index, e.g. `"0"`), so a binding to
`"ok"`/`"b"`/`"back"` works for a touch tap, a remote press, and a real controller
button with no extra binding needed - see "Simulator gamepad buttons" below.
The gamepad's X/Y also send `"x"`/`"y"` (L1/R1 send `"l1"`/`"r1"`, L2/R2 `"l2"`/`"r2"`, and the stick clicks L3/R3 `"l3"`/`"r3"`), and its D-pad
sends `"up"`/`"down"`/`"left"`/`"right"` and drives stick `"1"` while held. Controller
input reaches `gameUi` widgets' `onInput()` too (not just entities and the focus
system), so a custom widget can handle a gamepad press the same as a remote one.
`game.controls.matchesAction("jump", input)` tells it whether that one input is for a
button bound to the action, since `isActionPressed()` only updates once a frame.

The recommended way to read bound state each frame is `onControls()`, a
`GameEntity` lifecycle hook called once per frame with the game's
`ControlMap` (the same object as `m.game.controls`). Controller sticks under 0.08 read as
centred, so a resting gamepad's drift never hides the remote d-pad that `getAxis()` falls
back to:

```brighterscript
override sub onControls(controls as BGE.Controller.ControlMap)
  if controls.isActionPressed("jump") then ...
  move = controls.getAxis("move")   ' a BGE.Math.Vector
  m.velocity.x = move.x * speed
  m.velocity.y = move.y * speed
end sub
```

`onControls()` is only called on a frame where the game has bound at least
one action/axis (`ControlMap.hasBindings()`) - a game that never calls
`bindAction`/`bindAxis` never gets this callback at all, keeping the
zero-cost-when-unused guarantee. `isActionPressed`/`isActionReleased` read
true only on the frame the bound button was pressed/released, and
`isActionHeld` every frame in between. `getActionHeldTimeMs("jump")` gives how
long the bound button has been held, in ms (0 when it isn't), e.g. for a charged
attack.

You can still read `m.game.controls` directly from `onUpdate()` (or
anywhere else) instead, if you want different per-frame ordering or would
rather keep controller reads alongside your other update logic - the two
approaches read the exact same state, `onControls()` just saves the
`m.game.controls` boilerplate and guarantees the read happens before
`onUpdate()` runs:

```brighterscript
sub onUpdate(deltaTime as float)
  if m.game.controls.isActionPressed("jump") then ...
end sub
```

`bindAxis`'s axis falls back to the remote d-pad whenever the bound
controller stick reads neutral, so binding once supports both input
sources automatically.

## First-person controls

`BGE.FirstPersonControls` is a ready-made first-person scheme over `game.controls`:

```brighterscript
fps = new BGE.FirstPersonControls(game.controls)
fps.bindDefaults()   ' move/look axes, plus the "fire", "alt", "reload" and "menu" actions

' each frame
fps.update(dt)
wanted = fps.getWantedMove()                      ' world-space x/z delta, y = 0
eye = collideWithWalls(eye, wanted)               ' your own collision
fps.applyToCamera(camera, eye)
if game.controls.isActionPressed("fire") then ...
```

Pass options as the second argument (`walkSpeed`, `strafeSpeed`, `turnSpeed`, `pitchSpeed`,
`deadZone`, `lookExponent`, `minPitch`, `maxPitch`, `invertLook`, `mouseSensitivity`, `playerIndex`,
or other axis names with `moveAxis`/`lookAxis`). `yaw` and `pitch` are readable and writable; yaw 0 faces -z.
`getAimDirection()` is the unit vector the view faces, and `aimAt(direction)` turns to face one.

The defaults are tuned so small stick pushes make small turns:

- `deadZone` 0.08: the same as the controller registry's, under which sticks already read as
  centred. A resting gamepad drifts about 0.01-0.04.
- `lookExponent` 1: a linear response. A curve (say 1.5) slows small pushes further, which
  made fine aim feel dead on a gamepad.
- `turnSpeed` 2.0 rad/s at full stick, or a held d-pad.
- `outerDeadZone` 0.95: a stick at or past this counts as full, since worn sticks never quite
  reach 1.0. 1 turns it off.
- `edgeTurnSpeed` 2.0: extra turn rate (rad/s) once the look stick has been held at the edge
  (`edgeThreshold`, default 0.95) for `edgeTurnDelay` seconds (0.25), ramped in over
  `edgeTurnRampTime` (0.35). Fine aim stays slow, and you can still turn round quickly. 0
  turns it off.
- Pitch has its own rate, `pitchSpeed` (1.6), slower than `turnSpeed`.

| Action | Remote | Controller | Laptop browser (see below) |
| --- | --- | --- | --- |
| move / look | d-pad (see below) | left stick walks and strafes, right stick turns and pitches | WASD / arrows walk and strafe, the mouse looks |
| `fire` | OK, R2 | R2 (A also fires: it sends `"ok"`) | left click (Space and Enter send `"ok"`) |
| `alt` | L2 | L2 | right click |
| `reload` | X, Replay | X | R |
| `menu` | Options | Start / Menu (sends `"back"`) | Tab or P |

Remote Back is left to your game (`input.isRemoteBack()`, which is false for Start's `"back"`,
so quitting on it doesn't stop the menu opening).

With only a remote there is no second stick, so it plays like classic DOOM: up/down walk
forward/back, left/right turn, and there is no strafe or pitch. `update()` picks between the
two each frame from whether a controller stick has any data, and `isDualStick()` tells you
which is active (e.g. to choose a hint line).

Mouse look from the controller page (see [Mouse and keyboard](#mouse-and-keyboard)) turns the
view by `mouseSensitivity` radians per pixel (default 0.002, about 3100 pixels for a full turn).
It's applied directly: no dead zone, response curve or edge-turn boost, and not scaled by `dt`.
It counts as a controller, so it walks and strafes with WASD and keeps pitch control. `update()`
takes the frame's mouse look, so call it once a frame.

## Mouse and keyboard

In a laptop browser the controller page also takes the keyboard and mouse, so a first-person game
can be played with mouse look. Nothing in the game needs to change for it beyond reading the look
delta (`BGE.FirstPersonControls` does).

- **Mouse look.** Clicking the page (not one of its buttons) captures the mouse with the browser's
  Pointer Lock API. The page sums the mouse's movement and sends the total as `look` with its next
  message, at most every 15 ms, so none is lost between sends. Esc lets go of the mouse (the
  browser's rule), and so does switching away from the tab.
- **Keys.** WASD and the arrows drive stick `"1"`, diagonals at length 1 like the gamepad D-pad
  (the arrows also send `"up"`/`"down"`/`"left"`/`"right"`, as the D-pad does, so they move
  through menus). Space and Enter send `"ok"`, R `"x"`, E `"y"`, Q `"b"`, and Tab and P `"back"`.
  Keys held with Ctrl, Alt or Cmd are left to the browser.
- **Mouse buttons.** While the mouse is captured, left click sends `"r2"` and right click `"l2"`
  (a gamepad's triggers: fire and alt-fire in `FirstPersonControls`). In menus the left click
  presses the focused button like OK (`FocusManager.isAcceptButton()` follows the layout's
  `mouse` map), so a browser controller gamepad's R2 does too.

Mouse look is a relative amount ("turn by this much"), not a stick position ("turn at this rate"),
so it never goes through the stick path. Read it once a frame with `consumeLookDelta()`:

```brighterscript
look = game.controls.consumeLookDelta()   ' playerIndex 0 by default
m.yaw -= look.x * mouseSensitivity        ' page pixels, +x right
m.pitch += look.y * mouseSensitivity      ' +y up, like the sticks
```

It returns the mouse movement that arrived before this frame, then zero for the rest of the
frame. Movement nobody reads by the next frame is dropped, so look that arrives during a pause
doesn't jerk the view when it ends. A `look` message sent with any message carries `{"x", "y"}`
in page pixels (+y up); a custom page can send it too.

With an aim assist attached, mouse look gets only `mouseFriction` (0.2, lighter than the stick's
`friction`), and never magnetism or pull: the PC shooter convention, as a mouse already aims
precisely and pulling it fights the player's hand.

To change the keys or mouse buttons, give the layout `keyboard` and `mouse` maps (see
[Choosing the page's buttons and sticks](#choosing-the-pages-buttons-and-sticks)):

```brighterscript
game.controls.setControllerLayout({
  keyboard: {"KeyF": "y", "KeyQ": "", "ShiftLeft": "l3"},   ' KeyboardEvent.code -> button name
  mouse: {"middle": "r3"}                                  ' left / middle / right
})
```

They're added to the defaults above; `""` unbinds a key or button, and naming WASD or an arrow
makes it a button instead of a direction. Keys are `KeyboardEvent.code` values, matched ignoring
case (an unquoted key in a BrightScript AA literal arrives lowercased). Esc can't be bound: the
browser keeps it for letting go of the mouse.

Caveats:

- **Unverified:** whether current Chrome, Safari and Firefox allow Pointer Lock on a plain
  `http://` LAN page like this one has not been checked yet. If a browser refuses, the page says
  so and the keys still work.
- A fast mouse turn shows the Roku's frame rate and input lag more than a stick does. Measure it
  with the page's `?lag=1` probe (see [Measuring input lag](#measuring-input-lag)).
- Each tab is one connection, so a mouse and keyboard player takes a player slot like a phone.

### In the simulator window

A brs-engine simulator that supports mouse capture can take the mouse and keyboard in its own
window, with no controller page and no `enableControllerInput()` call. Turn it on in the manifest:

```
mouse_controls=1
multi_key_events=1
```

`multi_key_events` lets more than one key or button be held at once; without it a click stops you
walking. A Roku ignores both.

Click the game to capture the mouse and Esc to let it go; a second Esc is Back. While it's
captured, the mouse and keyboard act as one more controller page: the same mouse look, mouse
buttons and keys as above, and the same `keyboard` and `mouse` maps from the layout. What differs:

- The arrows and Enter stay the remote's d-pad and OK, so in `FirstPersonControls` the arrows turn
  instead of strafing. Tab isn't sent: P is `"back"`.
- A layout's `keyboard` map can use letters, digits, `Space` and `Backquote`; other keys never
  arrive.
- Letters, digits and symbols don't type into the game (`TextInput`, `onECPKeyboard()`) until the
  mouse is let go.
- It takes a player slot at the first capture and keeps it, the way a controller page takes one:
  player 0, unless a controller page connected first or the game called
  `enableControllerInput(port, false)` (then the next free slot from 1). It isn't counted in
  `getConnectedControllerCount()`.
- Mouse look only turns while the mouse is captured, and the click that captures it isn't a
  press.


## Aim assist

Aiming with a thumbstick is harder than with a mouse: the stick sets turn *speed*, so small
corrections overshoot. `BGE.AimAssist` adds the small, stackable assists console shooters use.
Nothing runs unless you create one.

```brighterscript
assist = new BGE.AimAssist({strength: 1.0, range: 1200, aimHeight: 40, game: game, ignoreEntity: player})
fps.setAimAssist(assist)   ' fps.update() now applies friction and magnetism

' each frame, after filtering the targets (alive, hostile)
assist.setCandidates(living, eye)
fps.update(dt)

if game.controls.isActionPressed("fire")
  dir = assist.shotDirection(eye, fps.getAimDirection())   ' shot bending + vertical auto-aim
  hit = game.raycast(eye, dir)
end if
if game.controls.isActionPressed("alt")
  snap = assist.snapDirection(eye, fps.getAimDirection())  ' optional aim-down-sights snap
  if invalid <> snap
    fps.aimAt(snap)
  end if
end if
```

Candidates are entities, or AAs with a `position` and a unique string `id` (the assist uses
it to stick to the target it has). The point aimed at is `aimHeight` above
`position`.

What it does:

- **Target selection.** The candidate nearest the crosshair wins, within `range` and
  `coneAngle` (radians) or with the crosshair inside its `radius` bubble, scored by angle with distance counting against it a little
  (`distanceWeight`). The current target's score is multiplied by `stickiness` (0.7), so
  another has to be clearly closer before it switches. `getTarget()` returns it (e.g. for a
  HUD marker).
- **Line of sight.** With `game` set, the chosen target gets one ray cast (only colliders
  matching `collidableFlags` block, and never `ignoreEntity`'s: pass the player, whose collider
  usually holds the eye), repeated every `lineOfSightInterval` seconds (0.1). Or pass a `lineOfSight` callback, `function(eye, aimPoint, candidate, context) as
  boolean`, with `lineOfSightContext`. A blocked target is skipped for that interval, and the
  next best gets its check in the same frame (up to three a frame), so a hidden target near
  the crosshair doesn't take the assist off a visible one. Anything else the ray hits before
  the aim point blocks it, so with `game`, pass entities (or objects whose `id` is their
  collider's entity's) as candidates. With neither, everything counts as visible.
  `shotDirection()` and `snapDirection()` try up to three candidates when the best is hidden.
- **Friction.** Look speed drops by up to `friction` (0.5) while the crosshair is inside the
  target's bubble: `radius` world units round its aim point, so the bubble looks smaller the
  further away it is. Strongest at the center, gone at the edge. It never moves the view on
  its own.
- **Magnetism.** While the player moves or looks, the crosshair follows `magnetism` (0.3) of
  the target's motion across the view (from its movement and the player's), inside
  `magnetismRadius`. With no input it does nothing, so it never aims for the player. It
  restarts after a frame without look input (resting sticks, the remote), so it never makes
  up for motion the player didn't follow.
- **Pull.** Magnetism only follows motion, so it does nothing for a target hovering still.
  While the look stick moves, `pull` (2) also closes that fraction of the angle to the target
  per second, at full strength at its center and fading to nothing at `magnetismRadius`. It
  needs look input: walking alone never steers the view.
- **Pulling away.** When the look stick pushes away from the target, magnetism stops on that
  axis (and so does pull) and friction halves, so the player can always pull off.
- **Shot bending.** `shotDirection()` bends a shot onto the target's center if it's within
  `bendAngle` (0.06 rad) or the shot passes through its bubble. The camera doesn't move.
  It returns the direction you passed in when nothing qualifies.
- **Vertical auto-aim.** Like classic DOOM: a target roughly in line horizontally gets the
  shot's pitch, up to `maxAutoAimPitch` (0.6 rad) up or down. With the default
  `verticalAutoAim: BGE.VerticalAutoAim.remote` this only happens while the player has no
  pitch control: `FirstPersonControls` clears `hasPitchControl` when the remote turns or walks,
  and sets it again when a controller stick moves (resting sticks don't count); `always` and
  `off` are the other choices. A target below beats a nearer one off to the side.
- **Aim snap.** `snapDirection()` is the direction to the target within `snapAngle` (0.12 rad),
  or invalid. It's strong and some players dislike it, so it only happens if your game calls it.
- **Fading.** Friction and magnetism fade in over `fadeTime` seconds (0.1) on a new target,
  and fade linearly from `falloffStart` (0.5) of `range` out to `range`.
- **Projectile homing.** For shots that fly rather than hit at once, call
  `homingVelocity(position, velocity, dt)` each frame. It turns the velocity toward the
  nearest target within `homingAngle` (0.25 rad) of its heading, by at most `homingTurnRate`
  (0.6 rad/s), and keeps its speed. There's no line-of-sight check: a shot can curve toward a
  target behind a wall, but it still hits the wall.

  ```brighterscript
  m.velocity = assist.homingVelocity(m.position, m.velocity, dt)
  ```

`strength` (0 to 1) scales friction, magnetism and the bend, snap and 2D angles; 0 turns every
assist off. It makes a good accessibility or difficulty setting.

With only a remote, turning is digital, so friction and magnetism stay off; `update()` still
keeps the target current, and vertical auto-aim and shot bending do the work.

Cost: with an assist attached, `update()` loops over the candidates once (squared distances,
two `Sqr` calls for each one in the cone, no trig per candidate) plus a few trig calls for the
chosen target. `shotDirection()` and `snapDirection()` loop again, but only when called. Keep
the list to what's alive and nearby.

To see the assist while tuning it, call `debugDraw(renderer)` from an entity's `onDrawEnd()`
with the game renderer. It draws a ring round each candidate's aim point for the friction
`radius`, and on the current target a second ring for `magnetismRadius`, in red.

```brighterscript
override sub onDrawEnd(gameRenderer as BGE.Renderer, uiRenderer as BGE.Renderer)
  m.assist.debugDraw(gameRenderer)
end sub
```

### Twin-stick aim

`aim2d(direction, from)` bends a 2D aim direction (e.g. the right stick) onto the best
candidate within `aim2dAngle` (0.15 rad) and returns a unit vector. It works on `plane` (xy by
default; `BGE.SeparationPlane.xz` for top-down 3D, where you pass the direction as (x, 0, z)),
uses the list from `setCandidates()`, and sticks to the last target it bent to.

```brighterscript
assist = new BGE.AimAssist({range: 600})
assist.setCandidates(enemies, m.position)
aim = assist.aim2d(game.controls.getAxis("look"), m.position)
```

## Recoil and spread

Two small pieces give a first-person gun its feel. `BGE.ShotSpread` is the cone a shot goes in:
tight after a pause, wider with each shot of a burst, easing back off the trigger.
`BGE.CameraKick` lifts the eye a little and sways the view on each shot, then eases out.

```brighterscript
spread = new BGE.ShotSpread(0.003, 0.004, 0.02)   ' radians: at rest, added a shot, at most
kick = new BGE.CameraKick()
kick.recoilPerShot = 0.02 * unitsPerMetre          ' world units the eye rises a shot

' each frame
spread.update(dt)
kick.update(dt)

if game.controls.isActionPressed("fire")
  aim = assist.shotDirection(eye, fps.getAimDirection())
  dir = spread.shotDirection(aim)
  spread.shot()
  kick.kick(0.5)                                   ' shake strength, 0-1
  muzzle = camera.cameraToWorld(0.2, -0.2, -0.8)   ' camera space: +x right, +y up, -z ahead
end if

' after placing the camera
fps.applyToCamera(camera, eye)
kick.applyToCamera(camera, fps.yaw, fps.pitch)
```

The kick only touches the camera, never the controls' yaw and pitch, so aim and movement don't
feel it. It never pitches the view either: a pitched camera takes level walls' slower path.
For a shotgun's pellets, spray each one round the aim with
`BGE.Math.directionInCone(aim, halfAngle, Rnd(0), Rnd(0))`.

## Multiple controllers

`playerIndex` (0, 1, 2, ...) is shared across every input source - a
physical Roku remote, a brs-engine simulator gamepad, and a connected
browser all draw from the same pool. By default (`shareFirstControllerWithRemote`,
see `enableControllerInput()`), the very first browser to connect *shares*
index 0 with the first physical remote/gamepad, whichever of the two shows
up first - so a single-player game can ignore `playerIndex` entirely (it
defaults to 0) and its bindings respond to the remote and a connected phone
interchangeably, with no code caring which one the player actually used.
Only a second browser (or second remote/gamepad) gets its own index,
starting from 1, in the order each one connects.

For a genuinely multiplayer game where every input source should always get
its own distinct index - including the very first browser, which would
otherwise share player 0 with the remote - pass `false`:

```brighterscript
game.enableControllerInput(8888, false)   ' port, shareFirstControllerWithRemote
```

For a single-player game where either the remote/keyboard *or* a gamepad
should drive the same player - regardless of which one connects or sends
input first - call `setCombineRemoteInputs(true)`:

```brighterscript
game.setCombineRemoteInputs(true)
```

This is independent of `enableControllerInput()`/browser controllers, and
safe to call whether or not that's been used. Without it, whichever
physical device sends input first permanently claims index 0 and any other
device gets its own separate index - fine for genuinely distinct players,
but surprising for a single-player game where a player might pick up either
device at any time.

Pass `playerIndex` to `bindAction`/`bindAxis` to say which player's input a
binding listens to:

```brighterscript
game.controls.bindAction("p2fire", invalid, "b", 1)   ' player 1's button "b"
game.controls.bindAxis("p2move", "1", 1)              ' player 1's stick "1"

if game.controls.isActionPressed("p2fire") then ...
```

Reading an action or axis never takes a `playerIndex` - each name is bound
to one player at bind time, so `isActionPressed("p2fire")`/`getAxis("p2move")`
already know which controller they refer to. Give each player's actions
their own names.

## Simulator gamepad buttons

A brs-engine simulator gamepad arrives through the same remote-event path as
the Roku remote (not the browser-controller path above). A gamepad paired to
a real Roku barely reaches the channel: its A can arrive as the remote's OK,
but its D-pad and sticks send nothing. Use the browser controller page for
that (see below). The simulator gamepad's face/shoulder
buttons report as `"a"`, `"b"`, `"x"`, `"y"`, `"l1"`, `"r1"`, `"l2"`, `"r2"`
(see `BGE.buttonNameFromCode`). `"a"`/`"b"` are aliased to `"ok"`/`"back"`
(the conventional gamepad meaning - A confirms, B cancels), so no extra
code is needed for a gamepad's A/B to drive menus (`BGE.UI.FocusManager`'s
click handling) or any `isButton("back")` check a scene already has - and a
`bindAction("jump", "ok", ...)` binding fires for a gamepad's A press too,
with no changes.

`bindAction`'s `remoteButton`/`controllerButton` also accept an array of
names instead of one, if you want a gamepad button that has *no* built-in
alias (e.g. `"x"`) to trigger the same action as a remote button:

```brighterscript
game.controls.bindAction("jump", ["ok", "x"], "a")
```

Because B matches `isButton("back")`, don't use that check to quit the channel:
`input.isRemoteBack()` is true only for the remote's Back, so B can mean "cancel" without
leaving the game. It's also false for any browser-controller input, including the `"back"`
a browser gamepad's Start or the page's on-screen Back sends, so those can open a menu
without quitting. `input.isRawButton("back")` matches the remote's Back and a controller's
`"back"` alike (but not B).

A real gamepad plugged into the *browser* controller page is a separate,
unrelated case - see "Mapping input" above: its standard-mapping face/menu
buttons send the same `"ok"`/`"b"`/`"back"` names the on-screen buttons do,
so a `bindAction` already bound to those needs no changes at all. Its D-pad
sends `"up"`/`"down"`/`"left"`/`"right"` and also drives stick `"1"` while
held, so a `bindAxis` on stick 1 moves with the D-pad or the left stick.
This is the way to use a gamepad with a real Roku, which doesn't pass a
paired gamepad's D-pad or sticks to channels.

## Ignoring a press that's still held

The press that closes a panel or a line of dialogue is often still held when gameplay
resumes. `game.controls.blockUntilReleased("attack")` makes an action read as not pressed or
held until its button is released; `blockHeldActions()` does that for every held action.
`game.suppressInputUntilRelease()` goes further and drops held buttons' raw input to
`onInput()` and the UI too. `game.popModal()` calls it for you, and `game.pushModal()` blocks
the actions pressed that frame (`blockPressedActions()`) and the rest of that frame's raw input
to pauseable entities - see [Menus and Panels](/ui-menus).

To keep input from gameplay for a while without pausing it, call `game.holdInput()` and later
`game.releaseInput()`. While held, pauseable entities get no input callbacks and every action
reads as idle; the release then suppresses held buttons. A `BGE.Cutscene` does this for you -
see [Cutscenes](/cutscenes).

## Simulator analog sticks

The brs-engine simulator (not real Roku hardware) can report a connected
game controller's analog stick, if the consuming app's own manifest sets
`multi_controllers=1`:

```
#Channel Options
multi_controllers=1
```

With that flag set, `bindAxis`'s `getAxis()` picks up a bound player's
analog stick automatically - no code change needed beyond the manifest
flag - falling back to the remote d-pad exactly as before when no analog
data is available (real hardware, or the flag left unset). This is an
**experimental**, simulator-only capability with no real-Roku equivalent;
a real device always uses the digital d-pad path.

A connected gamepad's second (right) stick works the same way - bind it
with stick name `"2"`:

```brighterscript
game.controls.bindAxis("move", "1")   ' left stick - strafe/drive
game.controls.bindAxis("look", "2")   ' right stick - yaw/pitch
```

`getRawAxis()` (unlike `getAxis()`) treats this real per-stick analog data
the same way it treats a connected browser controller's stick - as
genuine independent-axis data, never falling back to the d-pad - so it's
the right call to use when deciding between a dual-stick scheme and a
single-source fallback scheme (see `BGE.FreeFlyCameraController` for a
worked example).

## Choosing the page's buttons and sticks

By default the page draws two sticks (`"1"`, `"2"`) plus A, B and Back (sending `"ok"`,
`"b"` and `"back"`). A game that binds more than that can choose what the page draws with
`game.controls.setControllerLayout()` (which can also set the page's `keyboard` and `mouse`
maps - see [Mouse and keyboard](#mouse-and-keyboard)). The page fetches the layout from the Roku
(`GET /layout.json`) when it loads, and falls back to the default if it can't.

```brighterscript
game.controls.setControllerLayout({buttons: [
  {name: "ok", label: "Attack"},
  {name: "x", label: "Roll"},
  {name: "y", label: "Draught"},
  {name: "back", label: "Menu"}
]})
```

A button's `name` is what the page sends when it's tapped, so bind it with `bindAction()`'s
`controllerButton` like any other: `"ok"`/`"b"`/`"x"`/`"y"`/`"l1"`/`"r1"` (the names a real
gamepad on the page sends too) or any name you like. `"a"` and `"b"` are aliases of `"ok"` and
`"back"` (`BGE.buttonAliasToName()`), so a button sending one also confirms or closes menus and
fires anything bound to the remote's OK or Back; pick another name for a gameplay-only button.
Buttons are drawn in the order given. A
button named `"back"` is a small pill near the top. With one or two other buttons they sit where
A and B do; with more they wrap into a grid (above the sticks in portrait, between them in
landscape). The page draws up to two sticks, the first on the left.

Whatever the layout leaves out comes from the game's bindings (every player's):

- No `sticks`: every stick passed to `bindAxis()`, sorted (`["1", "2"]`).
- No `buttons`: one button per `bindAction()` that has a controller button, in bind order,
  labelled with the action's label (or its name). Actions that share a button get their labels
  joined with `" / "`. `"ok"` and `"back"` are added if no action took them, so menus still
  work. An action bound to several controller buttons gets one touch button, sending the first
  name that isn't a raw gamepad index (`"6"`).
- A button with no `label`: the label of the first action bound to it, else its name (`"L1"`).

So `game.controls.setControllerLayout()` with no argument builds the whole layout from the
bindings, and `setControllerLayout({sticks: ["1"]})` keeps the derived buttons but draws one
stick. The layout is read when the page asks for it, so it can be set before or after
`enableControllerInput()` and bindings made later still count; a browser that's already open
picks up a change when it reloads. `getControllerLayout()` returns the resolved layout (the
default until `setControllerLayout()`), `getControllerLayoutJson()` the JSON the page gets,
and `clearControllerLayout()` goes back to the default.

`/layout.json` looks like this:

```json
{"sticks": ["1", "2"], "buttons": [{"name": "ok", "label": "Attack"}, {"name": "back", "label": "Menu"}]}
```

plus `"keyboard"` and `"mouse"` when the layout sets them.

## Labels and the raw custom payload

`bindAction`/`bindAxis` take an optional trailing `label` - once a browser
connects, the server sends it `{playerIndex, labels}` (its assigned player
number plus a name -> label map for every labeled binding), so a custom
controller page can render meaningful text instead of raw names:

```brighterscript
game.controls.bindAction("jump", "OK", "ok", 0, "Jump")
```

A custom on-screen control that isn't button/stick shaped (a slider, a
color picker, etc.) can send an arbitrary `custom` payload in its message;
read the latest one with `getCustomPayload()`:

```brighterscript
payload = game.controls.getCustomPayload()   ' the raw object, {} if none sent yet
```

## Advanced: raw controller input

Every controller button press also flows through the normal `onInput`
callback as a `BGE.GameInput`, with `playerIndex` set and `button` equal to
the raw name the browser sent. Most games won't need this - `ControlMap`
above is the intended way to consume controller input.

## Measuring input lag

Open the controller page with `?lag=1` (e.g. `http://<roku ip>:8888/?lag=1`). The page then
stamps every message it sends, and the game echoes the stamp back once the frame that read it
is on screen. The page shows the median round trip and how much of it the engine spent between
reading the message and swapping the buffers. Lag from a stick moving to the frame showing it
is roughly the engine time plus half the rest, plus the TV's own display lag. Nothing is
measured unless the page asks: a game doesn't need to do anything to support it.

On an Ultra, in `examples/firstPerson` with drones in view, the round trip was about 55 ms,
with about 40 ms (one frame) in the engine. A gamepad on the page sends as soon as its state
changes, at most once per animation frame.

## Limitations

- The controller page loads a small library from a public CDN - the
  *player's phone* needs internet access for the on-screen sticks to
  render (the Roku itself needs none). Without it the page still draws its buttons.
- Discovery is a plain LAN URL - draw it as a QR code with [`BGE.QrCode`](/qr-codes) instead of/alongside text so a player can scan rather than type it:

  ![A QR code drawn next to the controller connection URL text](images/qr-code-controller-connect.jpg)

See `examples/controller` for a full runnable demo.
