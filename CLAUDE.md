# Claude: working on the Hanami app

Hanami is Ryan and Shania's Japan trip planner, served by GitHub Pages at https://ryancasti.github.io/hanami/ from `main`. The trip data lives in the separate repo `RyanCasti/hanami-data` (`trip.json`). Read that repo's CLAUDE.md and README.md for data edits. Most requests are data edits, not app changes.

## Setup

Attach both repos with push access (`RyanCasti/hanami` and `RyanCasti/hanami-data`) and clone each one shallow. Ryan has already approved this, so just ask for access and carry on.

## App changes

- Plain ES modules with no build step: `index.html`, `js/`, `styles.css`, `sw.js`.
- Run the tests with `node --test`. They must all pass before you push.
- When shipped files change, bump `CACHE` in `sw.js` (for example `hanami-shell-v9` to `v10`) and the matching assertion in `tests/sw.test.js`, so phones pick up the new version.
- Keep unknown data fields working, because the app preserves fields it doesn't know.
- When you add a data field, document it in `hanami-data/README.md`, and update `tools/check-trip.js` if it should be validated.
- Pull before editing, commit to `main`, and push. Pages deploys in about a minute.
