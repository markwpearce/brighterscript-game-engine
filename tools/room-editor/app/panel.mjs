// The properties panel: the level, or the selected room, edge or object, as a form. Each
// change is one undoable edit.

import * as ops from './ops.mjs';
import { outlineOf } from './geometry.mjs';
import { isMany, itemsOf, roomsOf, objectsOf } from './selection.mjs';

// The value every one of `values` has, or MIXED
const MIXED = Symbol('mixed');
const shared = (values) => (values.every((v) => v === values[0]) ? values[0] : MIXED);

const ROOM_TEXTURES = ['wallTexture', 'floorTexture', 'ceilingTexture'];

export class Panel {
  constructor(element, doc, ui) {
    this.el = element;
    this.doc = doc;
    this.ui = ui;
    this.onError = () => {};
    this.onDuplicate = () => {};
    this.onDelete = () => {};
  }

  render() {
    const doc = this.doc;
    const sel = doc.selection;
    const data = doc.data;
    this.el.replaceChildren();
    if (isMany(sel)) {
      if (sel.kind === 'room') {
        this.roomsForm(roomsOf(sel).filter((i) => data.rooms?.[i]));
      } else if (sel.kind === 'edge') {
        this.edgesForm(itemsOf(sel).filter((e) => data.rooms?.[e.room]));
      } else {
        this.objectsForm(objectsOf(sel).filter((i) => data.objects?.[i]));
      }
    } else if (sel?.kind === 'room' && data.rooms?.[sel.room]) {
      this.roomForm(sel.room);
    } else if (sel?.kind === 'edge' && data.rooms?.[sel.room]) {
      this.edgeForm(sel.room, sel.edge);
    } else if (sel?.kind === 'object' && data.objects?.[sel.object]) {
      this.objectForm(sel.object);
    } else {
      this.levelForm();
    }
    this.errorList();
  }

  // An edit to the storeys that keeps the plan on the storey it shows (they sort by floor, and
  // the plan holds a position in that list): All when that storey goes
  editStoreys(label, fn) {
    this.edit(label, (d) => {
      const shown = d.editor?.storeys?.[this.ui.storey];
      fn(d);
      // before the edit's listeners redraw
      if (shown) {
        this.ui.storey = (d.editor?.storeys || []).indexOf(shown);
      }
    });
  }

  edit(label, fn) {
    try {
      this.doc.apply(label, fn);
    } catch (e) {
      this.onError(e.message);
    }
  }

  // --- building blocks

  heading(text) {
    const h = document.createElement('h2');
    h.textContent = text;
    this.el.append(h);
  }

  section(text) {
    const h = document.createElement('h3');
    h.textContent = text;
    this.el.append(h);
  }

  note(text) {
    const p = document.createElement('div');
    p.className = 'note';
    p.textContent = text;
    this.el.append(p);
  }

  row(label, input) {
    const row = document.createElement('div');
    row.className = 'row';
    const l = document.createElement('label');
    l.textContent = label;
    row.append(l, input);
    this.el.append(row);
    return input;
  }

  // A number field: blank removes the value (when optional)
  // (value MIXED: the items differ; blank shows "mixed")
  number(label, value, set, { optional = true, step = 0.1 } = {}) {
    const input = document.createElement('input');
    input.type = 'number';
    input.step = String(step);
    input.value = typeof value === 'number' ? String(value) : '';
    input.placeholder = value === MIXED ? 'mixed' : optional ? 'default' : '';
    input.addEventListener('change', () => {
      if (input.value === '' && optional) {
        set(undefined);
      } else if (Number.isFinite(Number(input.value)) && input.value !== '') {
        set(Number(input.value));
      } else {
        input.classList.add('bad');
      }
    });
    return this.row(label, input);
  }

  text(label, value, set, { list = null } = {}) {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = typeof value === 'string' ? value : '';
    input.placeholder = value === MIXED ? 'mixed' : '';
    if (list) {
      const id = `list-${label.replace(/\W/g, '')}`;
      const datalist = document.createElement('datalist');
      datalist.id = id;
      for (const option of list) {
        const o = document.createElement('option');
        o.value = option;
        datalist.append(o);
      }
      this.el.append(datalist);
      input.setAttribute('list', id);
    }
    input.addEventListener('change', () => set(input.value === '' ? undefined : input.value));
    return this.row(label, input);
  }

  check(label, value, set) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = value !== MIXED && !!value;
    input.indeterminate = value === MIXED;
    input.addEventListener('change', () => set(input.checked));
    return this.row(label, input);
  }

  // A texture name picker: the level's textures, plus "(default)"
  texture(label, value, set, defaultText = '(default)') {
    const select = document.createElement('select');
    const names = Object.keys(this.doc.data.textures || {});
    const options = [['', defaultText], ...names.map((n) => [n, n])];
    if (typeof value === 'string' && value !== '' && !names.includes(value)) {
      options.push([value, `${value} (missing)`]);
    }
    if (value === MIXED) {
      // picking it again changes nothing
      options.unshift(['\u0000mixed', '(mixed)']);
    }
    for (const [v, t] of options) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = t;
      select.append(o);
    }
    select.value = value === MIXED ? '\u0000mixed' : typeof value === 'string' ? value : '';
    select.addEventListener('change', () => {
      if (select.value !== '\u0000mixed') {
        set(select.value === '' ? undefined : select.value);
      }
    });
    return this.row(label, select);
  }

  // A JSON object field (properties): invalid JSON is marked, not saved
  json(label, value, set) {
    const area = document.createElement('textarea');
    area.value = value && typeof value === 'object' ? JSON.stringify(value, null, 1) : '';
    area.placeholder = '{ }';
    area.addEventListener('change', () => {
      const textValue = area.value.trim();
      if (textValue === '') {
        set(undefined);
        return;
      }
      try {
        const parsed = JSON.parse(textValue);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('not an object');
        }
        area.classList.remove('bad');
        set(Object.keys(parsed).length ? parsed : undefined);
      } catch (e) {
        area.classList.add('bad');
      }
    });
    this.section(label);
    this.el.append(area);
  }

  button(text, onClick) {
    const b = document.createElement('button');
    b.textContent = text;
    b.addEventListener('click', onClick);
    this.el.append(b, document.createTextNode(' '));
    return b;
  }

  // --- forms

  levelForm() {
    const data = this.doc.data;
    this.heading('Level');
    this.number('unitsPerMetre', data.unitsPerMetre, (v) => this.edit('set unitsPerMetre', (d) => ops.setFields(d, { unitsPerMetre: v })), { step: 1 });
    this.number('Grid (m)', data.editor?.grid, (v) => this.edit('set grid', (d) => {
      d.editor = d.editor || {};
      ops.setFields(d.editor, { grid: v });
    }), { step: 0.05 });

    this.section('Textures (paths relative to the level file)');
    const table = document.createElement('table');
    for (const [name, path] of Object.entries(data.textures || {})) {
      const tr = document.createElement('tr');
      const nameCell = document.createElement('td');
      nameCell.textContent = name;
      const pathCell = document.createElement('td');
      const input = document.createElement('input');
      input.value = path;
      input.addEventListener('change', () => this.edit(`texture ${name}`, (d) => {
        d.textures[name] = input.value;
      }));
      pathCell.append(input);
      const removeCell = document.createElement('td');
      const remove = document.createElement('button');
      remove.textContent = 'x';
      remove.title = 'Remove';
      remove.addEventListener('click', () => this.edit(`remove texture ${name}`, (d) => {
        delete d.textures[name];
      }));
      removeCell.append(remove);
      tr.append(nameCell, pathCell, removeCell);
      table.append(tr);
    }
    const addRow = document.createElement('tr');
    const newName = document.createElement('input');
    newName.placeholder = 'name';
    const newPath = document.createElement('input');
    newPath.placeholder = 'textures/brick.png';
    const add = document.createElement('button');
    add.textContent = '+';
    add.title = 'Add a texture';
    add.addEventListener('click', () => {
      if (newName.value.trim() && newPath.value.trim()) {
        this.edit(`add texture ${newName.value.trim()}`, (d) => {
          d.textures = d.textures || {};
          d.textures[newName.value.trim()] = newPath.value.trim();
        });
      }
    });
    for (const el of [newName, newPath, add]) {
      const td = document.createElement('td');
      td.append(el);
      addRow.append(td);
    }
    table.append(addRow);
    this.el.append(table);

    this.section('Defaults');
    const defaults = data.defaults || {};
    const setDefault = (field) => (v) => this.edit(`default ${field}`, (d) => {
      d.defaults = d.defaults || {};
      ops.setFields(d.defaults, { [field]: v });
      if (!Object.keys(d.defaults).length) {
        delete d.defaults;
      }
    });
    for (const field of ROOM_TEXTURES) {
      this.texture(field, defaults[field], setDefault(field), '(none)');
    }
    this.number('wallTileWidth', defaults.wallTileWidth, setDefault('wallTileWidth'));
    this.number('wallTileHeight', defaults.wallTileHeight, setDefault('wallTileHeight'));

    this.json('Level properties', data.properties, (v) => this.edit('level properties', (d) => ops.setFields(d, { properties: v })));

    this.section('Storeys');
    (data.editor?.storeys || []).forEach((storey, i) => {
      const row = document.createElement('div');
      row.className = 'row';
      const name = document.createElement('input');
      name.value = storey.name;
      name.addEventListener('change', () => this.editStoreys('rename storey', (d) => {
        d.editor.storeys[i].name = name.value;
      }));
      const floor = document.createElement('input');
      floor.type = 'number';
      floor.step = '0.1';
      floor.value = String(storey.floor);
      floor.addEventListener('change', () => this.editStoreys('storey floor', (d) => {
        d.editor.storeys[i].floor = Number(floor.value);
        d.editor.storeys.sort((a, b) => a.floor - b.floor);
      }));
      const remove = document.createElement('button');
      remove.textContent = 'x';
      remove.addEventListener('click', () => this.editStoreys('remove storey', (d) => {
        d.editor.storeys.splice(i, 1);
        if (!d.editor.storeys.length) {
          delete d.editor.storeys;
        }
      }));
      row.append(name, floor, remove);
      this.el.append(row);
    });
    this.button('Add storey', () => {
      const storeys = data.editor?.storeys || [];
      const floor = storeys.length ? storeys[storeys.length - 1].floor + 3 : 0;
      this.editStoreys('add storey', (d) => ops.addStorey(d, `storey ${storeys.length + 1}`, floor));
    });
    this.note('Click a room, edge or object to edit it.');
  }

  roomForm(index) {
    const data = this.doc.data;
    const room = data.rooms[index];
    const set = (field) => (v) => this.edit(`room ${field}`, (d) => ops.setFields(d.rooms[index], { [field]: v }));
    this.heading(`Room ${room.name ?? index}`);
    this.note(`id ${room.id ?? '-'}, ${outlineOf(room).length} points`);
    this.text('name', room.name, set('name'));
    this.number('floor', room.floor, set('floor'), { optional: false });
    this.number('ceiling', room.ceiling, set('ceiling'), { optional: false });
    this.check('sky', room.sky, (v) => set('sky')(v || undefined));
    for (const field of ROOM_TEXTURES) {
      this.texture(field, room[field], set(field));
    }
    this.number('wallTileWidth', room.wallTileWidth, set('wallTileWidth'));
    this.number('wallTileHeight', room.wallTileHeight, set('wallTileHeight'));
    this.number('floorTileSize', room.floorTileSize, set('floorTileSize'));
    this.number('ceilingTileSize', room.ceilingTileSize, set('ceilingTileSize'));
    this.json('Room properties', room.properties, set('properties'));
    const group = ops.groupOf(data, room.id);
    if (group >= 0) {
      const g = data.editor.groups[group];
      this.section('Group');
      this.note(`${g.kind} "${g.name}": ${g.rooms.length} rooms`);
      if (g.kind === 'area') {
        if (!ops.areaIntact(data, group)) {
          this.note('Its rooms were changed one by one, so blocks can\'t be added or removed.');
        } else {
          this.note(`${(g.blocks || []).length} blocks. With the Area tool, drag inside the area to add one (Shift: a pillar).`);
        }
        if ((g.blocks || []).length && ops.areaIntact(data, group)) {
          this.button('Remove last block', () => this.edit('remove block', (d) => {
            ops.rebuildArea(d, group, d.editor.groups[group].blocks.slice(0, -1));
          }));
        }
      }
    }
    this.section('');
    this.button(group >= 0 ? 'Duplicate group' : 'Duplicate', () => this.onDuplicate()).title = 'Ctrl+D; Ctrl+C / Ctrl+V paste under the pointer, into this level or another';
    this.button('Delete room', () => {
      this.edit('delete room', (d) => ops.deleteRoom(d, index));
      this.doc.select(null);
    });
  }

  edgeForm(index, edge) {
    const data = this.doc.data;
    const room = data.rooms[index];
    const entry = (room.edges || []).find((e) => e && e.index === edge) || {};
    const set = (field) => (v) => this.edit(`edge ${field}`, (d) => ops.setEdge(d, index, edge, { [field]: v }));
    this.heading(`Edge ${edge} of ${room.name ?? 'room ' + index}`);
    this.check('solid', entry.solid, set('solid'));
    this.number('openingBottom', entry.openingBottom, set('openingBottom'));
    this.number('openingTop', entry.openingTop, set('openingTop'));
    this.note('A window: openingBottom and openingTop (absolute heights) narrow the opening into the room beyond.');
    this.number('wallTop', entry.wallTop, set('wallTop'));
    this.note('A sky room\'s wall height along this edge (absolute), over its ceiling: a building\'s face beside a railed terrace. Rooms still join by the ceiling.');
    this.texture('glassTexture', entry.glassTexture, set('glassTexture'), '(none)');
    this.texture('wallTexture', entry.wallTexture, set('wallTexture'));
    this.number('wallTileWidth', entry.wallTileWidth, set('wallTileWidth'));
    this.number('wallTileHeight', entry.wallTileHeight, set('wallTileHeight'));
    this.section('');
    this.button('Split at middle', () => {
      const outline = outlineOf(room);
      const a = outline[edge];
      const b = outline[(edge + 1) % outline.length];
      this.edit('split edge', (d) => ops.splitEdge(d, index, edge, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]));
    });
    this.button('Select room', () => this.doc.select({ kind: 'room', room: index }));
  }

  objectForm(index) {
    const data = this.doc.data;
    const object = data.objects[index];
    const set = (field) => (v) => this.edit(`object ${field}`, (d) => ops.setFields(d.objects[index], { [field]: v }));
    this.heading(`Object ${object.name || object.type}`);
    this.note(`id ${object.id ?? '-'}`);
    this.text('type', object.type, (v) => set('type')(v || 'spawn'), { list: ['spawn', 'light', 'ambient', 'exit'] });
    this.text('name', object.name, set('name'));
    this.number('x', object.x, set('x'));
    this.number('y', object.y, set('y'));
    this.number('z', object.z, set('z'));
    const degrees = typeof object.heading === 'number' ? Math.round((object.heading * 180) / Math.PI * 100) / 100 : undefined;
    this.number('heading (deg)', degrees, (v) => set('heading')(v === undefined ? undefined : Math.round((v * Math.PI) / 180 * 1e6) / 1e6), { step: 15 });
    const names = (data.rooms || []).map((r) => r.name).filter((n) => typeof n === 'string');
    this.text('room', typeof object.room === 'number' ? String(object.room) : object.room, (v) => {
      const asId = v !== undefined && /^\d+$/.test(v) ? Number(v) : v;
      set('room')(asId);
    }, { list: names });
    this.json('Object properties', object.properties, set('properties'));
    this.section('');
    this.button('Duplicate', () => this.onDuplicate()).title = 'Ctrl+D; Ctrl+C / Ctrl+V paste under the pointer, into this level or another';
    this.button('Delete object', () => {
      this.edit('delete object', (d) => ops.deleteObject(d, index));
      this.doc.select(null);
    });
  }

  // --- several items: the fields they can share; a change sets it on every one

  roomsForm(indexes) {
    const data = this.doc.data;
    const rooms = indexes.map((i) => data.rooms[i]);
    const value = (field) => shared(rooms.map((r) => r[field]));
    const set = (field) => (v) => this.edit(`room ${field} (${indexes.length} rooms)`, (d) => {
      for (const i of indexes) {
        ops.setFields(d.rooms[i], { [field]: v });
      }
    });
    this.heading(`${indexes.length} rooms`);
    this.note(names(rooms.map((r, k) => r.name ?? `room ${indexes[k]}`)));
    this.number('floor', value('floor'), set('floor'), { optional: false });
    this.number('ceiling', value('ceiling'), set('ceiling'), { optional: false });
    this.check('sky', shared(rooms.map((r) => !!r.sky)), (v) => set('sky')(v || undefined));
    for (const field of ROOM_TEXTURES) {
      this.texture(field, value(field), set(field));
    }
    for (const field of ['wallTileWidth', 'wallTileHeight', 'floorTileSize', 'ceilingTileSize']) {
      this.number(field, value(field), set(field));
    }
    this.manyButtons('rooms');
  }

  edgesForm(items) {
    const data = this.doc.data;
    const entries = items.map((item) => (data.rooms[item.room].edges || []).find((e) => e && e.index === item.edge) || {});
    const value = (field) => shared(entries.map((e) => e[field]));
    const set = (field) => (v) => this.edit(`edge ${field} (${items.length} edges)`, (d) => {
      for (const item of items) {
        ops.setEdge(d, item.room, item.edge, { [field]: v });
      }
    });
    this.heading(`${items.length} edges`);
    this.note(names(items.map((item) => `${data.rooms[item.room].name ?? 'room ' + item.room} edge ${item.edge}`)));
    this.check('solid', shared(entries.map((e) => !!e.solid)), set('solid'));
    this.number('openingBottom', value('openingBottom'), set('openingBottom'));
    this.number('openingTop', value('openingTop'), set('openingTop'));
    this.number('wallTop', value('wallTop'), set('wallTop'));
    this.texture('glassTexture', value('glassTexture'), set('glassTexture'), '(none)');
    this.texture('wallTexture', value('wallTexture'), set('wallTexture'));
    this.number('wallTileWidth', value('wallTileWidth'), set('wallTileWidth'));
    this.number('wallTileHeight', value('wallTileHeight'), set('wallTileHeight'));
    this.note('Shift-click edges to add or remove them.');
  }

  objectsForm(indexes) {
    const data = this.doc.data;
    const objects = indexes.map((i) => data.objects[i]);
    const value = (field) => shared(objects.map((o) => o[field]));
    const set = (field) => (v) => this.edit(`object ${field} (${indexes.length} objects)`, (d) => {
      for (const i of indexes) {
        ops.setFields(d.objects[i], { [field]: v });
      }
    });
    this.heading(`${indexes.length} objects`);
    this.note(names(objects.map((o) => o.name || o.type)));
    this.text('type', value('type'), (v) => set('type')(v || 'spawn'), { list: ['spawn', 'light', 'ambient', 'exit'] });
    this.number('y', value('y'), set('y'));
    const heading = value('heading');
    const degrees = typeof heading === 'number' ? Math.round((heading * 180) / Math.PI * 100) / 100 : heading;
    this.number('heading (deg)', degrees, (v) => set('heading')(v === undefined ? undefined : Math.round((v * Math.PI) / 180 * 1e6) / 1e6), { step: 15 });
    this.manyButtons('objects');
  }

  manyButtons(what) {
    this.section('');
    this.button('Duplicate', () => this.onDuplicate()).title = 'Ctrl+D; Ctrl+C / Ctrl+V paste under the pointer, into this level or another';
    this.button(`Delete ${what}`, () => this.onDelete());
    this.note('Shift-click to add or remove one; Shift-drag a box to add more.');
  }

  errorList() {
    const doc = this.doc;
    const box = document.createElement('div');
    box.id = 'errors';
    if (!doc.errors.length) {
      box.innerHTML = '<div class="note">No problems: the engine will load this level.</div>';
      this.el.append(box);
      return;
    }
    const title = document.createElement('h3');
    title.textContent = `${doc.errors.length} problem${doc.errors.length === 1 ? '' : 's'}`;
    const list = document.createElement('ul');
    for (const message of doc.errors) {
      const li = document.createElement('li');
      li.textContent = message;
      li.addEventListener('click', () => {
        const named = /^room "([^"]*)"/.exec(message);
        const numbered = /^room (\d+)\b/.exec(message);
        const index = named ? doc.data.rooms.findIndex((r) => r.name === named[1]) : numbered ? Number(numbered[1]) : -1;
        if (index >= 0) {
          doc.select({ kind: 'room', room: index });
        }
      });
      list.append(li);
    }
    box.append(title, list);
    this.el.append(box);
  }
}

// A list of names for a note, cut short past a few
function names(list) {
  return list.length > 6 ? `${list.slice(0, 6).join(', ')} and ${list.length - 6} more` : list.join(', ');
}
