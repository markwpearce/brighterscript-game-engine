import test from 'node:test';
import assert from 'node:assert/strict';
import { itemsOf, isMany, contains, selectionOf, toggle, addAll, roomsOf, objectsOf } from '../app/selection.mjs';

const room = (r) => ({ kind: 'room', room: r });

test('one item is the plain selection; several keep the last picked as the primary', () => {
  assert.deepEqual(selectionOf([room(1)]), room(1));
  const many = selectionOf([room(1), room(2), room(1)]);
  assert.equal(many.room, 2);
  assert.deepEqual(itemsOf(many), [room(1), room(2)]);
  assert.equal(isMany(many), true);
  assert.equal(selectionOf([]), null);
  assert.deepEqual(itemsOf(null), []);
});

test('Shift-click adds, removes, and another kind starts again', () => {
  let sel = toggle(null, room(1));
  sel = toggle(sel, room(2));
  assert.deepEqual(roomsOf(sel), [1, 2]);
  sel = toggle(sel, room(1));
  assert.deepEqual(sel, room(2));
  sel = toggle(sel, room(2));
  assert.equal(sel, null);
  sel = toggle(selectionOf([room(1), room(2)]), { kind: 'object', object: 4 });
  assert.deepEqual(sel, { kind: 'object', object: 4 });
});

test('a box adds to a selection of its kind and replaces another', () => {
  const sel = addAll(room(1), [room(2), room(3)]);
  assert.deepEqual(roomsOf(sel), [1, 2, 3]);
  assert.deepEqual(objectsOf(addAll(sel, [{ kind: 'object', object: 0 }])), [0]);
  assert.equal(addAll(sel, []), sel);
  assert.equal(contains(sel, room(3)), true);
  assert.equal(contains(sel, { kind: 'edge', room: 3, edge: 0 }), false);
});
