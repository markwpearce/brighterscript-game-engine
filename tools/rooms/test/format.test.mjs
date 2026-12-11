import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLevel, formatLevel } from '../format.mjs';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

test('a file the writer wrote round-trips to identical text', () => {
  const text = fs.readFileSync(path.join(FIXTURES, 'good/full.rooms.json'), 'utf8');
  assert.equal(formatLevel(parseLevel(text)), text);
});

test('unknown fields and editor state survive, in key order', () => {
  const data = parseLevel('{"rooms": [{"outline": [[0,0],[1,0],[1,-1]], "floor": 0, "ceiling": 1, "x-mine": [1, {"a": 2}]}], "editor": {"grid": 0.5}, "zzz": null}');
  const again = parseLevel(formatLevel(data));
  assert.deepEqual(again, data);
  assert.deepEqual(Object.keys(again), ['rooms', 'editor', 'zzz']);
});

test('arrays hold one entry per line; empty arrays stay on one line', () => {
  const text = formatLevel({ rooms: [{ a: 1 }, { b: 2 }], objects: [] });
  assert.equal(text, '{\n  "rooms": [\n    {"a":1},\n    {"b":2}\n  ],\n  "objects": []\n}\n');
});

test('bad JSON names the source', () => {
  assert.throws(() => parseLevel('{', 'deck.rooms.json'), /^Error: deck\.rooms\.json: isn't valid JSON/);
});

test('a leading UTF-8 byte order mark is skipped', () => {
  assert.deepEqual(parseLevel('﻿{"rooms":[]}'), { rooms: [] });
});
