# thirdPerson: floors at several heights, and the Black Keep

The crypt was a flat maze that drew as a room level but moved on a 2D grid. Its levels now go up
and down, and a new optional level, the Black Keep, has three storeys over each other.

## Decisions

- **One source for shape.** `CryptLevels.bs` keeps text grids: `layout<n>()` (what's in a cell),
  `floors<n>()` (its height in metres, or a slope), `tops<n>()` (optional wall heights), and a
  letter per extra storey. `tools/crypt-rooms.js` turns them into the room files and refuses a
  level with a cell that can't be reached or left, a slope with no floor at an end, or too little
  headroom under a storey.
- **Rooms for everything that moves.** Bodies, enemy paths, sight and the camera boom use
  `BGE.RoomLevel`. The grid walls mode (`rooms=0`) is gone: it can't show heights.
- **`SolidWorld` only for furniture.** It ignores height, so the tool forbids altars, chests,
  bonfires, starts and exits under or over another storey's floor.
- **Slopes of 2.5 m a cell at most.** Steeper, the ground pushes the chase camera into the knight's
  back on the way down. Stair treads rise 0.5 m, under the 0.6 m step everyone climbs.
- **Ledges are one-way.** Everyone can drop down; nobody climbs. Falls do no damage.
- **Sight and chasing differ.** An enemy wakes on seeing the knight at any height, but once awake
  heads straight for him only within 1 m of its own height, and otherwise follows a path
  (`CryptFollower`). Without that it pushed at the wall under a ledge he stood on.
- **The keep is `CryptScene` level 4**, not a scene of its own: same rules, other stone, light,
  enemies and exit (`CryptLevel.exitScene`). The ending stays with `CryptLevels.DEEPEST`.

## Not done

- Measured on a Roku: the great hall opens long views, so its frame rate needs checking there.
- Easing enemies over stair treads as the knight is (`CryptScene.stepOffset`).
