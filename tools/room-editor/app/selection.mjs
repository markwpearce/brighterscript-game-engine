// Selections. One item is {kind: 'room', room}, {kind: 'edge', room, edge} or
// {kind: 'object', object}. Several (all one kind) are the last one picked, which code that
// works on one item uses, plus `items`: every item, that one included.

const key = (item) => (item.kind === 'edge' ? `edge ${item.room} ${item.edge}` : item.kind === 'room' ? `room ${item.room}` : `object ${item.object}`);

const single = (item) => (item.kind === 'edge' ? { kind: 'edge', room: item.room, edge: item.edge } : item.kind === 'room' ? { kind: 'room', room: item.room } : { kind: 'object', object: item.object });

// Every item in a selection (none for null)
export function itemsOf(selection) {
  if (!selection) {
    return [];
  }
  return Array.isArray(selection.items) ? selection.items : [single(selection)];
}

export const isMany = (selection) => itemsOf(selection).length > 1;

export function contains(selection, item) {
  return itemsOf(selection).some((i) => key(i) === key(item));
}

// A selection of these items (one kind; repeats dropped), the last the primary; null if none
export function selectionOf(items) {
  const seen = new Set();
  const unique = [];
  for (const item of items) {
    if (!seen.has(key(item))) {
      seen.add(key(item));
      unique.push(single(item));
    }
  }
  if (!unique.length) {
    return null;
  }
  const primary = unique[unique.length - 1];
  return unique.length === 1 ? primary : { ...primary, items: unique };
}

// Shift-click: adds the item, or takes it out if it's in. Another kind starts again with it
export function toggle(selection, item) {
  const items = itemsOf(selection);
  if (!items.length || items[0].kind !== item.kind) {
    return single(item);
  }
  if (contains(selection, item)) {
    return selectionOf(items.filter((i) => key(i) !== key(item)));
  }
  return selectionOf([...items, item]);
}

// The selection with these items added (Shift-box); another kind is replaced
export function addAll(selection, items) {
  if (!items.length) {
    return selection;
  }
  const current = itemsOf(selection);
  return selectionOf(current.length && current[0].kind === items[0].kind ? [...current, ...items] : items);
}

// Indexes of the selected rooms
export function roomsOf(selection) {
  return [...new Set(itemsOf(selection).filter((i) => i.kind === 'room').map((i) => i.room))];
}

export function objectsOf(selection) {
  return itemsOf(selection).filter((i) => i.kind === 'object').map((i) => i.object);
}

// What a validator message is about ('room "hall" edge 2: ...', 'object 3 (start): ...'), as a
// selection, or null
export function itemNamed(data, message) {
  const object = /^object (\d+)\b/.exec(message);
  if (object) {
    return data.objects?.[Number(object[1])] ? { kind: 'object', object: Number(object[1]) } : null;
  }
  const match = /^room (?:"([^"]*)"|(\d+))(?: edge (\d+))?/.exec(message);
  if (!match) {
    return null;
  }
  const room = match[1] !== undefined ? (data.rooms || []).findIndex((r) => r?.name === match[1]) : Number(match[2]);
  if (!data.rooms?.[room]) {
    return null;
  }
  const edge = match[3] === undefined ? -1 : Number(match[3]);
  return edge >= 0 && edge < (data.rooms[room].outline?.length ?? 0) ? { kind: 'edge', room, edge } : { kind: 'room', room };
}
