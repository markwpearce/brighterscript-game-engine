#!/usr/bin/env node
// Fails when an example's packaged zip nears the BrightScript Simulator's ~7 MB cap (#761).
// The simulator won't start a bigger zip and says nothing, the channel just exits.
// Checks examples/*/out/*.zip, so run `node scripts/examples.js build` first.
// Honours EXAMPLES_SHARD like scripts/examples.js.
//
// Usage: node scripts/check-example-zip-size.js

const fs = require('fs');
const path = require('path');
const { listExampleDirs, EXAMPLES_DIR } = require('./examples');

const WARN_BYTES = 6.5 * 1000 * 1000;
const FAIL_BYTES = 7.0 * 1000 * 1000;
const IN_CI = Boolean(process.env.GITHUB_ACTIONS);
// Already over the cap; these warn instead of failing until their issue is fixed,
// but still fail past maxBytes so they can't keep growing unnoticed
// e.g. { rpg: { issue: '#768', maxBytes: 10.5 * 1000 * 1000 } }
const OVERSIZE_ALLOWED = {};

function mb(bytes) {
  return `${(bytes / 1000 / 1000).toFixed(2)} MB`;
}

// A GitHub annotation in CI, a plain line locally
function report(level, file, message) {
  if (IN_CI) {
    console.log(`::${level} file=${file}::${message}`);
  } else {
    console.log(`${level}: ${message}`);
  }
}

let failed = false;
const missing = [];
for (const exampleDir of listExampleDirs()) {
  const outDir = path.join(EXAMPLES_DIR, exampleDir, 'out');
  const zips = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((name) => name.endsWith('.zip')) : [];
  if (zips.length === 0) {
    missing.push(exampleDir);
    continue;
  }
  for (const zip of zips) {
    const file = path.posix.join('examples', exampleDir, 'out', zip);
    const size = fs.statSync(path.join(outDir, zip)).size;
    const allowed = OVERSIZE_ALLOWED[exampleDir];
    if (allowed && size >= allowed.maxBytes) {
      failed = true;
      report('error', file, `${file} is ${mb(size)}, past the ${mb(allowed.maxBytes)} allowed while ${allowed.issue} is open`);
    } else if (allowed && size >= FAIL_BYTES) {
      report('warning', file, `${file} is ${mb(size)}, over the simulator's ${mb(FAIL_BYTES)} cap (known: ${allowed.issue})`);
    } else if (size >= FAIL_BYTES) {
      failed = true;
      report('error', file, `${file} is ${mb(size)}; the simulator won't start a zip over ${mb(FAIL_BYTES)}`);
    } else if (allowed) {
      // Back under the cap, so drop the allowance and let a regrowth fail again
      report('warning', file, `${file} is ${mb(size)}, under the cap now: remove ${exampleDir} from OVERSIZE_ALLOWED in scripts/check-example-zip-size.js`);
    } else if (size >= WARN_BYTES) {
      report('warning', file, `${file} is ${mb(size)}, close to the simulator's ${mb(FAIL_BYTES)} cap`);
    } else {
      console.log(`ok: ${file} ${mb(size)}`);
    }
  }
}

if (missing.length > 0) {
  console.error(`No zip in out/ for: ${missing.join(', ')} (run \`node scripts/examples.js build\` first)`);
  failed = true;
}
process.exit(failed ? 1 : 0);
