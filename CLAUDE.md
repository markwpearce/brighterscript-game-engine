# CLAUDE.md

Object-oriented Roku game engine in [BrighterScript](https://github.com/rokucommunity/brighterscript), shipped via ROPM. Engine source: `src/source/` (namespace `BGE`). `examples/` are sample channels consuming it via ROPM (the end-to-end check). Unit tests: colocated Rooibos `*.spec.bs`.

Topic rules live in `.claude/rules/` and load when you touch matching files. Before changing a subsystem, read its guide in `docs/` or spec in `specs/`.

## Commands (repo root)

- `npm run check` — lint, validate, tool tests, `check:crypt-rooms`, headless tests. **Always run after engine changes.** (Skips `validate`'s test-config pass: each test shard's build validates its own files.)
- `npm run check:all` — `check` + validate every example.
- `npm run validate` / `lint` / `build` / `clean`.
- `npm run test:ci` — headless tests in shards (`scripts/run-tests-sharded.js`), run at once as cores/memory allow (`TEST_SHARD_CONCURRENCY`, `TEST_SHARDS=a,b`); add a shard past ~1000 tests. CI runs one shard per job. `npm run test:device` runs the same shards on a Roku (`ROKU_HOST`/`ROKU_PASSWORD`, ~4 min a shard on an Express).
- `scripts/examples.js <task>` exits 1 if any example failed; `EXAMPLES_SHARD=i/n` runs a subset (CI splits examples across 3 jobs).
- `npm run check:credits` — new asset files since `origin/main` must be named in a nearby `CREDITS.md` (CI runs it on PRs).
- `npm run check:crypt-rooms` — thirdPerson's `crypt*.rooms.json` must match the layouts and floor heights in `CryptLevels.bs` (it also fails if a cell can't be reached and left again); after editing one, regenerate with `node examples/thirdPerson/tools/crypt-rooms.js`. CI runs it.
- `npm run check:zip-size` — packages every example and fails on a zip of 7 MB or more (the simulator silently refuses it; warns from 6.5 MB). CI runs it per examples shard.
- `scripts/*.js` are plain Node (must run on Windows).
- Run/drive an example on a Roku: the `rokubot-examples` skill.

## Conventions

- No single-line `if` (bslint `inline-if-style: never`).
- **Always `import` files whose symbols you use** — SceneGraph component scopes aren't ambient (`cannot-find-name`).
- **Real types**, not `as object`/`as dynamic`: classes, `interface X extends roAssociativeArray`, native types, typed casts. Options bags are interfaces with `optional` fields (iterate `.Keys()` with `m[key] = options[key]`, or read `options.someField`: a device's `Keys()` lowercases names, so never compare a key to a camelCase string). `sub(...)` callback types need `as void`. No `invalid` in unions — use `as dynamic`. Cast computed integers to enums.
- **`continue for` after an inner loop in the same loop body crashed on device** ("non-numeric array index"; headless tests pass). Use an `if` block instead.
- **`??` compiles to an inline anonymous function** (created and called per use: tens of µs on an Express). Never in per-frame/per-object code; read into a local and `if invalid = x` instead.
- **`=` between two objects crashes at runtime** (Type Mismatch; bsc misses it, casts don't help). Compare an id/scalar.
- **bsc self-reference bug**: a namespace function returning, or method param typed as, a class from the same file can corrupt types in that file. Move it to another file or type the param `as object`.
- Doc comments (`'` JSDoc, `@param`/`@return`) are for consumers; rationale goes in short inline comments.
- Releasing: never by hand — see `.claude/rules/releasing.md`.
