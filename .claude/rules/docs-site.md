---
paths:
  - "docs/**"
  - "specs/**"
  - "jsdoc.json"
  - "tools/docs/**"
  - ".github/workflows/docs.yml"
---

# Docs site

- `docs-site/` is generated and gitignored; `docs.yml` deploys it to GitHub Pages on every push to `main` (`https://markwpearce.github.io/brighterscript-game-engine/`). `npm run docs` / `npm run docs-server` (serves under `/brighterscript-game-engine`).
- **Every markdown file under `docs/` is published** (`opts.docs`, recursive). Internal designs/plans go in `specs/`.
- Guides need frontmatter (`title`, `group: Guides`, `order`). Cross-link with root-relative slugs (`[Engine Internals](/engine-internals)`); literal `opts.menu` links in `jsdoc.json` need the `/brighterscript-game-engine` prefix by hand.
- No Mermaid — diagrams are SVG/PNG in `docs/images/`.
- Code fences: `brighterscript` (also `brightscript`, `bs`, `brs`) highlights with the BrightScript grammar vendored at `tools/docs/brightscript.tmLanguage.json` (from vscode-brightscript-language), wired up in `jsdoc.json`'s `opts.shiki`. Other languages must be ones shiki bundles.
