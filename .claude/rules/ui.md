---
paths:
  - "src/source/engine/ui/**"
---

# UI (`BGE.UI`)

- Retained-mode widget tree on its own canvas: `Game.gameUi` and `Game.debugUi` (`enableStandardDebugUi()` adds the standard debug windows).
- `UiContainer.onInput()` broadcasts to children. Focus is global via `Game.focusManager`, driven once per input event; the focused widget gets first refusal through `handleInput() as boolean`.
- `FocusNavigationMode.list` (default) steps in `addChild()` order; `pointer` uses a virtual cursor, optionally analog (`analogAxisName`) or moved by the mouse (`mouseMovesCursor`, which also switches list mode to pointer until a direction is pressed), and hits the top-most drawn widget (tree order, sibling `zIndex`; registration order between unrelated trees).
- `debugUi` never captures input and is never blocked by another capture.
- Widgets register for focus when added to any focus-enabled container: build modal panels fresh on show, tear down on hide (`BGE.UI.MenuList`/`MessagePanel` do).
- Buttons report clicks via `actionId` + `listener.onUiAction(actionId, button)`; `scene.addUi()` widgets are removed on scene change (guide: `docs/ui-menus.md`).
- Theme via `Game.defaultTheme` or `UiContainer.theme`.
- `BGE.UI.Keyboard` is one focusable widget running its own grid navigation (it consumes the d-pad so focus can't leave); it types through `TextInput.insertChar()`/`deleteBeforeCursor()` and bakes its key grid into a bitmap.
- HUD widgets (`Meter`, `Banner` and its `LevelTitleCard`, `NoticeLine`, `CreditsView`; guide `docs/hud-widgets.md`) draw from `gameUi` or by hand (`update(dt)` + `drawOn()`/`drawAt()`); timed text keeps inside the title-safe area.
- Lay out `gameUi` widgets from `Game.uiCanvas` (screen-sized by default), never `Game.canvas`.
