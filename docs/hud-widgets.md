---
title: HUD and Info Widgets
group: Guides
order: 14
---

# HUD and Info Widgets

Screen-space widgets for `game.gameUi`. Each works with defaults and has fields for its
colors, fonts and timing. `Meter`, `Banner` (and its `LevelTitleCard`) and `NoticeLine` can
also be drawn by hand from a draw hook (`Meter.drawAt()`, or `drawOn()` for the others, with
`update(dt)` each frame) if you'd rather not put them in the widget tree.

## Meter

`BGE.UI.Meter` is a bar on a backing, for health, stamina or a boss:

![Two Meters from examples/thirdPerson: a red health bar above a green stamina bar](images/hud-meters.jpg)

```brighterscript
health = new BGE.UI.Meter(m.game)
health.customPosition = true
health.customX = 128
health.customY = 72
health.width = 380
health.height = 14
health.lagEnabled = true ' lost health lingers, then drains
m.addUi(health)

' each frame
health.setValue(player.health, player.maxHealth)
```

- `lagEnabled`: a drop leaves the lost part in `lagColor` for `lagHoldSeconds`, then it
  drains at `lagDrainPerSecond`. `resetValue()` jumps without it.
- `refuse()` blinks the fill (e.g. not enough stamina); `blinkWhenEmpty` blinks an empty bar.
- `setLayer(key, fraction, color)` adds fills under the main one.
- `label` draws text above the bar, like a boss's name.

## Banner

`BGE.UI.Banner` fades a line of text in and out on a dark band across the screen:

```brighterscript
m.banner = new BGE.UI.Banner(m.game)
m.addUi(m.banner)
m.banner.show("Boss defeated", 3)
```

### Level title card

`BGE.UI.LevelTitleCard` is a `Banner` for the start of a level: a small line over the title
("LEVEL 2 OF 6"), the title, and the objective under it, centered with a drop shadow. It shows
at once and fades out over its last second, and stays inside the title-safe area (10% in from
the top and bottom; keep the lines short enough for the sides).

```brighterscript
m.card = new BGE.UI.LevelTitleCard(m.game)
m.addUi(m.card)
m.card.showLevel(2, 6, "Docking Hangar", "Clear the hangar") ' 4 seconds
' or any three lines (any of them ""), for 5 seconds:
m.card.showCard("ACT I", "The Crypt", "Find the key", 5)
```

- Fonts are keys: `kickerFontName`, `fontName` (the title, default `"heading"`) and
  `subtitleFontName`; colors `kickerColor`, `textColor` and `subtitleColor`.
- `centerY` (a fraction of the canvas height) and `anchorY` (0 the lines' top, 0.5 their
  middle, 1 their bottom) place the lines. `getLayout(canvasHeight)` says where they go.
- `levelFormat` (`"LEVEL ^0 OF ^1"`) and `levelNumberFormat` (`"LEVEL ^0"`, for a count of 0)
  write `showLevel()`'s small line.
- No band by default: give it a `bandColor` for one. `fadeInSeconds`/`fadeOutSeconds` are
  `Banner`'s.

## NoticeLine

`BGE.UI.NoticeLine` shows one line, "Picked up a keycard" or "Exit locked", for a few
seconds and fades it over the last half second. A new notice replaces the one showing.

```brighterscript
m.notice = new BGE.UI.NoticeLine(m.game)
m.addUi(m.notice)
m.notice.show("EXIT LOCKED")      ' 3 seconds
m.notice.show("ALL CLEAR", 5)

' don't repeat a nag while one shows
if not m.notice.isShowing()
  m.notice.show("EXIT LOCKED")
end if
```

`topY` places the line's top as a fraction of the canvas height (default 0.5833, a little
under a crosshair), kept inside the title-safe area. `fadeOutSeconds`, `textColor`,
`shadowColor`, `shadowOffset` and `fontName` restyle it, and `getSecondsShown()` says how long
it's been up.

Both draw themselves from `gameUi`. examples/firstPerson draws them by hand instead,
`update(dt)` in `onUpdate()` and `drawOn(uiRenderer)` in `onDrawEnd()`, so they go over its HUD
and the card hides while it's paused.

## CreditsView

`BGE.UI.CreditsView` shows entries of `{text, style}` (`"title"`, `"heading"`, `"body"` or
your own in `styleColors`/`styleFonts`), wrapped to fit, scrolling up or (`mode = "static"`)
laid out from the top. It fills the title-safe area by default.

```brighterscript
m.credits = new BGE.UI.CreditsView(m.game, [
  {text: "My Game", style: "title"},
  {text: ""},
  {text: "Code", style: "heading"},
  {text: "Me"}
])
m.addUi(m.credits)
' hold Down to speed up, OK to skip
m.credits.setFast(true)
if m.credits.isFinished() ...
```

## ControllerQrWidget

`BGE.UI.ControllerQrWidget` shows a [QR code](/qr-codes) for the phone/browser
[controller](/controller-input) page, with a caption and the URL under it. The URL comes
from `game.getControllerConnectionInfo()` unless you pass one.

```brighterscript
m.game.enableControllerInput()
qr = new BGE.UI.ControllerQrWidget(m.game, "", 240)
qr.caption = "Scan to use your phone as a controller"
qr.layout()
m.addUi(qr)
```

## Controls legend

`game.controls.describeBindings()` lists every bound action with its label and buttons, in
`bindAction()` order, so a controls screen doesn't have to be written by hand:

```brighterscript
for each binding in m.game.controls.describeBindings(true)
  lines.push(binding.text) ' "Attack: OK / A"
end for
```

Each entry also has `label` and `buttons` (display names, e.g. `["OK", "A"]`) to format your
own way.
