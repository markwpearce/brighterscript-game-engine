import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitOutline, signedArea, greedyRectangles } from '../split.mjs';
import { isConvex } from '../validate.mjs';

const area = (pieces) => pieces.reduce((sum, p) => sum + Math.abs(signedArea(p)), 0);
const close = (a, b) => Math.abs(a - b) < 1e-9;
const inside = ([x, z], poly) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      hit = !hit;
    }
  }
  return hit;
};
const centroid = (p) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

function assertGoodSplit(pieces, expectedArea) {
  for (const p of pieces) {
    assert.ok(isConvex(p), 'piece not convex: ' + JSON.stringify(p));
    assert.ok(signedArea(p) < 0, 'piece not clockwise: ' + JSON.stringify(p));
  }
  assert.ok(close(area(pieces), expectedArea), `area ${area(pieces)} != ${expectedArea}`);
}

test('a convex outline comes back as one piece, made clockwise', () => {
  const pieces = splitOutline([[0, 0], [0, -4], [4, -4], [4, 0]]);
  assert.equal(pieces.length, 1);
  assertGoodSplit(pieces, 16);
});

test('an L is two rectangles', () => {
  const L = [[0, 0], [4, 0], [4, -2], [2, -2], [2, -4], [0, -4]];
  const pieces = splitOutline(L);
  assert.equal(pieces.length, 2);
  assertGoodSplit(pieces, 12);
  for (const p of pieces) {
    assert.equal(p.length, 4);
  }
});

test('a concave outline that is not axis-aligned splits into few convex pieces', () => {
  const chevron = [[0, 0], [3, 2], [6, 0], [6, 3], [3, 5], [0, 3]];
  const pieces = splitOutline(chevron);
  assertGoodSplit(pieces, Math.abs(signedArea(chevron)));
  assert.ok(pieces.length <= 3, `${pieces.length} pieces`);
});

test('a square with a square hole is four rectangles round it', () => {
  const pieces = splitOutline([[0, 0], [6, 0], [6, -6], [0, -6]], [[[2, -2], [4, -2], [4, -4], [2, -4]]]);
  assertGoodSplit(pieces, 32);
  assert.equal(pieces.length, 4);
  for (const p of pieces) {
    assert.ok(!inside(centroid(p), [[2, -2], [4, -2], [4, -4], [2, -4]]));
  }
});

test('a hole in an outline that is not axis-aligned', () => {
  const hexagon = [[2, 0], [6, 0], [8, 3], [6, 6], [2, 6], [0, 3]];
  const hole = [[3, 2], [5, 2], [4, 4]];
  const pieces = splitOutline(hexagon, [hole]);
  assertGoodSplit(pieces, Math.abs(signedArea(hexagon)) - Math.abs(signedArea(hole)));
  for (const p of pieces) {
    assert.ok(!inside(centroid(p), hole), 'a piece lies in the hole');
  }
});

test('either winding of outline and hole works', () => {
  const outer = [[0, 0], [0, -6], [6, -6], [6, 0]];
  const hole = [[2, -2], [2, -4], [4, -4], [4, -2]];
  assertGoodSplit(splitOutline(outer, [hole]), 32);
  assertGoodSplit(splitOutline([...outer].reverse(), [[...hole].reverse()]), 32);
});

test('a self-crossing outline is an error', () => {
  assert.throws(() => splitOutline([[0, 0], [4, -4], [4, 0], [0, -4], [2, 1]]), /could not be split/);
});

test('greedyRectangles takes the biggest free rectangle first', () => {
  // 3 x 2 cells, the middle top cell taken
  const rects = greedyRectangles([0, 1, 2, 3], [0, 1, 2], (i, j) => !(i === 1 && j === 1));
  const total = rects.reduce((s, r) => s + (r.x1 - r.x0) * (r.z1 - r.z0), 0);
  assert.equal(total, 5);
  assert.deepEqual(rects[0], { x0: 0, z0: 0, x1: 3, z1: 1 });
  assert.equal(rects.length, 3);
});

test('a hole bridge never runs through another vertex', () => {
  // the nearest cut, [1,0] to [-12,0], runs through the hole's [-5,0]
  const outer = [[15, 0], [10, 10], [0, 15], [-9, 9], [-12, 0], [-11, -11], [0, -15], [10, -10]];
  const hole = [[1, 0], [-2, 2], [-5, 0], [-2, -3]];
  const pieces = splitOutline(outer, [hole]);
  assertGoodSplit(pieces, Math.abs(signedArea(outer)) - Math.abs(signedArea(hole)));
  for (const p of pieces) {
    assert.ok(!inside(centroid(p), hole), 'a piece lies in the hole');
  }
});

test('a hole that crosses itself is an error', () => {
  const hexagon = [[2, 0], [6, 0], [8, 3], [6, 6], [2, 6], [0, 3]];
  assert.throws(() => splitOutline(hexagon, [[[3, 2], [5, 4], [5, 2], [3, 4]]]), /could not be split/);
});

test('a hole that crosses the outline is an error off the grid, and clipped on it', () => {
  const hexagon = [[2, 0], [6, 0], [8, 3], [6, 6], [2, 6], [0, 3]];
  assert.throws(() => splitOutline(hexagon, [[[3, 2], [9, 2], [4, 4]]]), /could not be split/);
  // axis-aligned: the outline minus the part of the hole inside it
  assertGoodSplit(splitOutline([[0, 0], [6, 0], [6, -6], [0, -6]], [[[2, -2], [8, -2], [8, -4], [2, -4]]]), 28);
});

test('repeated and straight-on points are dropped', () => {
  const L = [[0, 0], [2, 0], [4, 0], [4, 0], [4, -2], [2, -2], [2, -4], [0, -4], [0, -2], [0, 0]];
  const rects = splitOutline(L);
  assertGoodSplit(rects, 12);
  assert.equal(rects.length, 2);
  const chevron = [[0, 0], [3, 2], [3, 2], [6, 0], [6, 3], [4.5, 4], [3, 5], [0, 3], [0, 1.5]];
  const pieces = splitOutline(chevron);
  assertGoodSplit(pieces, 18);
  for (const p of pieces) {
    assert.ok(p.every((q, i) => q[0] !== p[(i + 1) % p.length][0] || q[1] !== p[(i + 1) % p.length][1]), 'a piece repeats a point');
  }
});
