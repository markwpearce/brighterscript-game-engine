#!/usr/bin/env node
// Flags `??` in the engine's per-frame directories (#790). bsc compiles most `a ?? b` to an
// inline anonymous function, created and called on every evaluation (tens of µs on an
// Express). Read into a local and test `if invalid = x` instead.
//
// Allowed without a marker: a `??` that is the whole value of an assignment with a dotted or
// indexed operand (`x = a.b ?? 0`, `m.x = a[k] ?? {}`), which bsc lowers to plain statements.
// Elsewhere, mark intentional (load-time, setup, options) uses with a trailing
// `' nullish-ok` comment, or wrap a block in `' nullish-ok-start` / `' nullish-ok-end`.
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const HOT_DIRS = [
    'src/source/math',
    'src/source/utils',
    'src/source/engine/renderer',
    'src/source/engine/colliders',
    'src/source/engine/drawables',
    'src/source/engine/navigation',
    'src/source/engine/controller',
    'src/source/engine/sceneFlow'
];

function listFiles(dir) {
    let out = [];
    if (!fs.existsSync(dir)) {
        return out;
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out = out.concat(listFiles(full));
        } else if (entry.name.endsWith('.bs') && !entry.name.includes('.spec.')) {
            out.push(full);
        }
    }
    return out;
}

// The line's code with string contents blanked and any comment removed, and the comment.
function splitLine(line) {
    let code = '';
    let inString = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inString) {
            if (c === '"') {
                if (line[i + 1] === '"') {
                    code += '  ';
                    i++;
                    continue;
                }
                inString = false;
                code += c;
            } else {
                code += ' ';
            }
        } else if (c === '"') {
            inString = true;
            code += c;
        } else if (c === '\'') {
            return { code: code, comment: line.slice(i) };
        } else {
            code += c;
        }
    }
    return { code: code, comment: '' };
}

const ASSIGNMENT = /^\s*[A-Za-z_]\w*(\.\w+|\[[^\]]*\])*\s*(=|\+=|-=|\*=|\/=)(?!=)\s*(.*)$/;
// names and literals (with unary `-`/`not`): bsc turns these into a bslib_coalesce() call
const SIMPLE_OPERAND = /^\(*\s*(-|not\s+)?\s*([A-Za-z_]\w*[$%!#&]?|[\d.]+(e[+-]?\d+)?[!#&]?|&h[0-9a-f]+&?|"\s*"|true|false|invalid)\s*\)*$/i;

// True when bsc lowers this line's `??` to statements: the only `??`, at the top level of an
// assignment's value, with an operand that isn't a plain name or literal (those become a
// bslib_coalesce() call).
function isLoweredAssignment(code) {
    if (code.split('??').length !== 2) {
        return false;
    }
    const match = ASSIGNMENT.exec(code);
    if (!match) {
        return false;
    }
    const value = match[3];
    const at = value.indexOf('??');
    let depth = 0;
    for (let i = 0; i < at; i++) {
        const c = value[i];
        if (c === '(' || c === '[' || c === '{') {
            depth++;
        } else if (c === ')' || c === ']' || c === '}') {
            depth--;
        }
    }
    // only grouping parens may wrap it: `x = (a.b ?? 0)`
    const before = value.slice(0, at);
    const leadingParens = (/^\(*/.exec(before.trim()) || [''])[0].length;
    if (depth !== leadingParens) {
        return false;
    }
    const consequent = before.trim().slice(leadingParens);
    // the group must close the value: `x = (a.b ?? 0) - c` is not lowered
    const rest = value.slice(at + 2);
    let inner = 0;
    let closes = 0;
    let end = rest.length;
    for (let i = 0; i < rest.length; i++) {
        const c = rest[i];
        if (closes > 0) {
            if (c === ')') {
                closes++;
            } else if (!/\s/.test(c)) {
                return false;
            }
        } else if (c === '(' || c === '[' || c === '{') {
            inner++;
        } else if (c === ')' || c === ']' || c === '}') {
            if (inner > 0) {
                inner--;
            } else {
                closes = 1;
                end = i;
            }
        }
    }
    if (closes !== leadingParens) {
        return false;
    }
    const alternate = rest.slice(0, end).trim();
    return !(SIMPLE_OPERAND.test(consequent) && SIMPLE_OPERAND.test(alternate));
}

function check() {
    const problems = [];
    for (const dir of HOT_DIRS) {
        for (const file of listFiles(path.join(root, dir))) {
            const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
            let inAllowedBlock = false;
            lines.forEach((line, index) => {
                const { code, comment } = splitLine(line);
                if (/nullish-ok-start/.test(comment)) {
                    inAllowedBlock = true;
                } else if (/nullish-ok-end/.test(comment)) {
                    inAllowedBlock = false;
                }
                if (!code.includes('??') || inAllowedBlock || /nullish-ok\b/.test(comment)) {
                    return;
                }
                if (isLoweredAssignment(code)) {
                    return;
                }
                problems.push(`${path.relative(root, file).split(path.sep).join('/')}:${index + 1}: ${line.trim()}`);
            });
        }
    }
    return problems;
}

if (require.main === module) {
    const problems = check();
    if (problems.length > 0) {
        console.error('`??` in per-frame engine code compiles to a function call per use (#790):');
        for (const problem of problems) {
            console.error('  ' + problem);
        }
        console.error('Read into a local and test `if invalid = x`, or mark load-time/setup code with `\' nullish-ok`.');
        process.exit(1);
    }
    console.log('check-nullish-hot-paths: ok');
}

module.exports = { isLoweredAssignment, splitLine };
