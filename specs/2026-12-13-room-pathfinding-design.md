# Room level pathfinding: a room-graph search and follower

Issue: #985. Builds on the room level toolkit (specs/2026-12-10-room-level-toolkit-design.md:
queries #973, movement #974).

## Intent

`BGE.NavGrid` finds paths across a `SolidWorld`, but nothing finds paths through a room level.
Rooms and their openings already form a graph (`findRoomsNear()` walks it), and every room is
convex, so a search over openings plus string pulling gives short, clean paths without a grid.
NPCs can then chase or patrol across rooms (firstPerson's heavies chase the player out of
sight).

## Goals

- A* through the openings a given `BGE.RoomBody` fits, judged as `moveAndSlide()` judges them,
  honouring its `blockedRooms`.
- The shortest plan path through the chosen openings (funnel / string pulling), with waypoints
  a body can walk or fly straight between.
- Spread over frames like `NavGrid.startSearch()`, with the same statuses and partial paths.
- A follower like `NavFollower`, sharing its timers and waypoint logic through a base class.
- No change to `NavGrid`/`NavFollower` behaviour or their public API.

## Non-goals

- Dynamic obstacles, other agents, local avoidance (`BGE.separateCircles()` does that).
- Paths that need a jump or a fall a walker couldn't climb back: drops are allowed one way, as
  `RoomBody` takes them, but nothing plans a jump.
- Rebuilding when the level changes: levels don't change; doors are `blockedRooms`.

## API

```brighterscript
m.roomNav = new BGE.RoomNav(level)                       ' once: per-opening data
path = m.roomNav.findPath(body, target)                  ' BGE.Math.Vector[]; [] if none
search = m.roomNav.startSearch(body, target, options)    ' BGE.RoomPathSearch
' each frame:
if search.step(2)
  ' search.status: BGE.NavPathStatus found / partial / failed
  ' search.path: Vector[] (path[0] the body's position); search.rooms: integer[] per waypoint
end if
```

- `body` is the agent's `BGE.RoomBody`, placed (`placeAt()`) or moved by the level. The search
  starts at its `x, y, z` in its `room` (looked up when -1) and judges openings by its
  `radius`, `height`, `stepUp`, `flying` and `blockedRooms`. A body not in any room fails.
- `target` is a point (a walker's feet, a flyer's centre). Its room is
  `options.targetRoom` when given (e.g. the player's tracked room), else `level.findRoom()`.
- `BGE.RoomPathOptions`: `targetRoom`, `allowPartial` (default true), `smooth` (default true:
  string pulled; false: through each opening's middle), `maxExpandedOpenings` (default 5000).

### Which openings a body fits

An opening is a directed segment `s` from room A (`segmentRoom[s]`) into room B
(`segmentPortal[s]`), heights `segmentOpenBottom[s]..segmentOpenTop[s]`, plan stretch
`segments[s].a..b`. Rooms in `body.blockedRooms` are never entered.

- Walker: `openBottom <= floor[A] + stepUp` and `openTop >= max(floor[A], floor[B]) + height`
  (as `RoomBody.reach()`). A drop is fine one way; the graph is directed.
- Flyer: some centre height fits: `max(openBottom, floor[A], floor[B]) + r <=
  min(openTop, ceiling of each non-sky room) - r`.
- Both: the stretch is wide enough. Each end shrinks by the radius, unless the room's edge
  carries on there as another opening the body also fits (collinear, beyond that end): a big
  area split into convex pieces isn't full of narrow gaps. The usable stretch must be at
  least 0 long after shrinking (a doorway at least `2r` wide between walls).

One level of carrying on is checked (the neighbouring opening, not a chain of three).

### Search

Nodes are openings. From the start, every fitting opening of the start room is a step; from
opening `s` (arriving in B), every fitting opening of B other than straight back. Cost is the
plan distance between opening middles (the start point and goal point at the ends); the
heuristic is the plan distance to the goal. Entering the goal room adds a goal node at
`g + distance(middle, goal)`; the search ends when that node is taken. Start and goal in one
room: the path is `[start, goal]`.

Per-search arrays (g, parent, mark) are sized to the opening count and pooled by the
`RoomNav` (up to `maxPooledSearches`, default 4), as `NavGrid` pools its own. A binary heap
holds open nodes. `step(budgetMs)` checks the timer every 16 expansions; the funnel runs in
the step that finishes the search.

### Partial paths

Without a path to the goal (goal room unreachable, blocked, no room at all, or the search gives
up), with `allowPartial`: the path leads to the reached room (start room included) nearest the
goal in plan (0 when the goal is over or under it), ending at the point of that room nearest
the goal, pulled toward the room's middle by up to the radius. Status `partial`; with
`allowPartial: false`, `failed` and `[]`. Already as close as it gets: the path is just the
start.

### Smoothing

The opening sequence is a channel of convex rooms, so the simple stupid funnel algorithm over
the openings' usable stretches (shrunk as above, left and right as seen from the room being
left) gives the shortest plan path: corners only at stretch ends. `smooth: false` gives the
usable stretch's middle per opening instead.

Waypoint heights:
- Walker: the floor of the room the waypoint is in (an opening corner takes the room it leads
  into); the goal keeps its own y.
- Flyer: the path also gets a waypoint where it crosses each opening, so every leg stays in one
  room. Heights run from the start's y toward the goal's y along the path, each crossing's
  clamped into what fits there; in a room with a flat floor and ceiling a straight leg between
  two fitting points fits.

## Follower

`BGE.PathFollower` is `NavFollower`'s timers, repath and waypoint following, with hooks:

| Hook | NavFollower | RoomNavFollower |
| --- | --- | --- |
| `beginSearch(from, target)` | `nav.startSearch(x, planeY, ...)` | `nav.startSearch(body, target, searchOptions)` (`targetRoom` from the follower's field) |
| `checkSight(from, target)` | grid line of sight | `level.hasLineOfSight()` from `from + eyeHeight` to `target + eyeHeight`, with `sightOptions` (`passRooms`, `blockedRooms`; `room` looked up per call) |
| `firstWaypoint(from)` | 0 when `from` is in a blocked cell, else 1 | 1 |
| `towards(from, point)` | unit vector on the plane, invalid within `arriveRadius` | walker: unit vector on xz; flyer: 3D; invalid within `arriveRadius` (plan distance for walkers) |
| `goalOf(target)` / `goalDistanceSquared` | plane coordinates | x, z (and y for flyers) |

`path` moves to the base as `roArray` (a `NavFollower` still holds `BGE.NavPoint`s,
`RoomNavFollower` `BGE.Math.Vector`s). Everything else in `NavFollowerOptions` is the base's and
keeps its name and default; `RoomNavFollowerOptions` adds `eyeHeight`, `sightOptions`, `searchOptions` and
`targetRoom`, and `arriveRadius` defaults to the body's radius.

```brighterscript
m.follower = new BGE.RoomNavFollower(m.roomNav, m.body, {eyeHeight: 1.5 * u, sightOptions: {blockedRooms: closed}})
' each frame:
m.follower.targetRoom = player.room
way = m.follower.steer(m.position, player.position, dt)
```

## firstPerson

Heavies chase: once alert and out of sight of the player, a heavy follows a
`RoomNavFollower` path instead of driving straight at the player. Its body may enter the rooms
within two openings of its spawn (its wake rooms; was one), so a path out of reach ends as a
partial path at the edge of its patch. In sight it acts as now. Drones keep their leash.

## Testing

Rooibos specs with small levels built in code:
- a stair flight (walker climbs, too-high riser refuses, drop allowed one way)
- a lintel too low for a tall walker, fine for a short one
- a doorway narrower than `2r`; a wide area split into strips (no false narrow gaps)
- `blockedRooms` routes round a room or ends partial
- a flyer through a window a walker can't use; its crossing heights
- string pulling round a corner gives the corner points; `smooth: false` gives middles
- partial paths, failed start, same-room path, `step()` over several calls
- `NavFollower`'s specs unchanged and passing; `RoomNavFollower` steering, sight, repath

Device: firstPerson on the Ultra with a heavy chasing round a corner.

## Docs

`docs/pathfinding.md` gets a "Room levels" section and reference rows; `docs/room-levels.md`
points to it; `.claude/rules/collision-navigation.md` gets a line.
