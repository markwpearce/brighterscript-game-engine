#!/usr/bin/env node
// Builds the tutorial's step folders (steps/stepN) as their own zips, or validates all of them.
//
// Usage:
//   npm run package:step -- 3   -> out/bge-tutorial-step3.zip (the code at the end of step 3)
//   npm run validate            -> checks the guide's code matches steps/, then every step's bsconfig.stepN.json

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const EXAMPLE_DIR = __dirname;
const STEPS_DIR = path.join(EXAMPLE_DIR, 'steps');

// One command string with shell: true, so npx resolves on Windows too (args are fixed, nothing to escape)
function run(args) {
  const result = spawnSync(['npx', ...args].join(' '), { cwd: EXAMPLE_DIR, stdio: 'inherit', shell: true });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

function stepNumbers() {
  return fs.readdirSync(STEPS_DIR)
    .map((name) => /^step(\d+)$/.exec(name))
    .filter(Boolean)
    .map((match) => Number(match[1]))
    .sort((a, b) => a - b);
}

const arg = process.argv[2];

// Each brighterscript block in the guide must match its step's file exactly. A block's file is the
// **`src/...`** line above it, and its step the "## Step N" heading it sits under.
function checkGuideMatchesSteps() {
  const guidePath = path.join(EXAMPLE_DIR, '..', '..', 'docs', 'first-game-tutorial.md');
  const lines = fs.readFileSync(guidePath, 'utf8').split(/\r?\n/);
  const mismatches = [];
  let step = 0;
  let file = null;
  for (let i = 0; i < lines.length; i++) {
    const stepMatch = /^## Step (\d+)/.exec(lines[i]);
    const fileMatch = /^\*\*`src\/([^`]+)`\*\*/.exec(lines[i]);
    if (stepMatch) {
      step = Number(stepMatch[1]);
    } else if (fileMatch) {
      file = fileMatch[1];
    } else if (lines[i].startsWith('```brighterscript')) {
      const end = lines.indexOf('```', i + 1);
      const block = lines.slice(i + 1, end).join('\n');
      const stepFile = path.join(STEPS_DIR, `step${step}`, file || '(no file named)');
      const actual = fs.existsSync(stepFile) ? fs.readFileSync(stepFile, 'utf8').replace(/\r\n/g, '\n').trimEnd() : null;
      if (actual !== block) {
        mismatches.push(`step ${step}: ${file} (guide line ${i + 1})`);
      }
      file = null;
      i = end;
    }
  }
  if (mismatches.length > 0) {
    console.error(`docs/first-game-tutorial.md doesn't match steps/:\n  ${mismatches.join('\n  ')}`);
    process.exit(1);
  }
}

if (arg === 'validate') {
  checkGuideMatchesSteps();
  for (const step of stepNumbers()) {
    console.log(`Validating step ${step}`);
    run(['bsc', '--project', `bsconfig.step${step}.json`, '--validate', '--create-package=false']);
  }
} else if (/^\d+$/.test(arg || '') && stepNumbers().includes(Number(arg))) {
  const step = Number(arg);
  run(['bsc', '--project', `bsconfig.step${step}.json`, '--create-package=false']);
  run(['roku-deploy', 'zip', '--dir', `./build/step${step}`, '--out', `./out/bge-tutorial-step${step}.zip`]);
  console.log(`Wrote out/bge-tutorial-step${step}.zip`);
} else {
  console.error('Usage: npm run package:step -- <step number, 1-9>   or   npm run validate');
  process.exit(1);
}
