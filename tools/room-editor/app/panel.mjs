// The properties panel: the level, or the selected room, edge or object, as a form. Each
// change is one undoable edit.

import * as ops from './ops.mjs';
import { outlineOf, openOutline, planesOf, edgeSide, edgeLength, storeyRooms } from './geometry.mjs';
import { textureUrl } from './paths.mjs';
import { isMany, itemsOf, itemNamed, roomsOf, objectsOf, selectionOf } from './selection.mjs';

// The value every one of `values` has, or MIXED
const MIXED = Symbol('mixed');
const shared = (values) => (values.every((v) => v === values[0]) ? values[0] : MIXED);

const ROOM_TEXTURES = ['wallTexture', 'floorTexture', 'ceilingTexture'];

export class Panel {
  constructor(element, doc, ui, levelUrl) {
    this.levelUrl = levelUrl;
    this.onBrowse = () => {};
    this.el = element;
    this.doc = doc;
    this.ui = ui;
    this.onError = () => {};
    this.onDuplicate = () => {};
    this.onDelete = () => {};
    this.onRotate = () => {};
    this.onRoomBeyond = () => {};
    this.onLeave = () => {};
    this.cornersOpen = false;
    this.held = false;
    this.stale = false;
    this.shownFor = '';
    this.keepFocus();
  }

  // A change redraws the form, which would drop the focus as you Tab from field to field, and
  // eat a click on a button straight after typing: Tab moves over the redrawn form, and a redraw
  // waits for the mouse button to come up.
  keepFocus() {
    this.el.addEventListener('pointerdown', () => {
      this.held = true;
    }, true);
    const letGo = () => {
      this.held = false;
      if (this.stale) {
        this.render();
      }
    };
    // after the click this ends
    const release = () => {
      if (this.held) {
        setTimeout(letGo, 0);
      }
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    // a select's list can swallow the pointerup
    window.addEventListener('pointermove', (e) => {
      if (e.buttons === 0) {
        release();
      }
    }, true);
    this.el.addEventListener('keydown', (e) => {
      if (this.held) {
        letGo();
      }
      if (e.key === 'Tab') {
        const to = this.fields().indexOf(document.activeElement) + (e.shiftKey ? -1 : 1);
        if (to < 0 || to >= this.fields().length) {
          return;
        }
        e.preventDefault();
        // commits the value, which may redraw the form
        document.activeElement.blur();
        const field = this.fields()[to];
        field?.focus();
        field?.select?.();
      } else if (e.key === 'Escape') {
        // back to the plan, dropping what was typed
        e.stopPropagation();
        if (e.target.dataset.shown !== undefined) {
          e.target.value = e.target.dataset.shown;
        }
        e.target.blur();
        this.onLeave();
      }
    });
  }

  fields() {
    return [...this.el.querySelectorAll('input, select, textarea, button, summary')].filter((f) => !f.disabled && f.offsetParent !== null);
  }

  // Whether a field of the panel shows the level's value, with nothing typed over it
  isUnedited(field) {
    return this.el.contains(field) && (field.dataset.shown === undefined || field.value === field.dataset.shown);
  }

  render() {
    if (this.held) {
      this.stale = true;
      return;
    }
    this.stale = false;
    const key = JSON.stringify(this.doc.selection);
    const same = key === this.shownFor;
    this.shownFor = key;
    const focused = same ? this.fields().indexOf(document.activeElement) : -1;
    const scroll = same ? this.el.scrollTop : 0;
    this.build();
    for (const field of this.el.querySelectorAll('input:not([type="checkbox"]), textarea')) {
      field.dataset.shown = field.value;
    }
    this.el.scrollTop = scroll;
    if (focused >= 0) {
      this.fields()[focused]?.focus({ preventScroll: true });
    }
  }

  build() {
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

  // false when the edit failed (its error shown)
  edit(label, fn) {
    try {
      this.doc.apply(label, fn);
      return true;
    } catch (e) {
      this.onError(e.message);
      return false;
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
  number(label, value, set, { optional = true, step = 0.1, blank = 'default' } = {}) {
    const input = document.createElement('input');
    input.type = 'number';
    input.step = String(step);
    input.value = typeof value === 'number' ? String(value) : '';
    input.placeholder = value === MIXED ? 'mixed' : optional ? blank : '';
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
  // (fallback: the texture used when it's unset, for the thumbnail)
  texture(label, value, set, { defaultText = '(default)', fallback } = {}) {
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
    this.row(label, select);
    select.after(thumbnail(value === MIXED ? null : textureUrl(this.doc.data, value || fallback, this.levelUrl)));
    return select;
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
      const imageCell = document.createElement('td');
      imageCell.append(thumbnail(textureUrl(data, name, this.levelUrl)));
      tr.append(imageCell, nameCell, pathCell, removeCell);
      table.append(tr);
    }
    const addRow = document.createElement('tr');
    addRow.append(document.createElement('td'));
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
    this.button('Browse images...', () => this.onBrowse()).title = 'Add textures from the images near the level';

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
      this.texture(field, defaults[field], setDefault(field), { defaultText: '(none)' });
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
    this.check('sky', room.sky, (v) => this.edit('room sky', (d) => ops.setSky(d.rooms[index], v)));
    this.slopeSection(index);
    this.section('Look');
    for (const field of ROOM_TEXTURES) {
      this.texture(field, room[field], set(field), { fallback: data.defaults?.[field] });
    }
    this.number('wallTileWidth', room.wallTileWidth, set('wallTileWidth'));
    this.number('wallTileHeight', room.wallTileHeight, set('wallTileHeight'));
    this.number('floorTileSize', room.floorTileSize, set('floorTileSize'));
    this.number('ceilingTileSize', room.ceilingTileSize, set('ceilingTileSize'));
    this.cornersSection(index);
    this.json('Room properties', room.properties, set('properties'));
    const group = ops.groupOf(data, room.id);
    if (group >= 0) {
      const g = data.editor.groups[group];
      this.section('Group');
      this.note(`${g.kind} "${g.name}": ${g.rooms.length} rooms`);
      if (g.rooms.length > 1) {
        this.button('Select all its rooms', () => this.doc.select(selectionOf(g.rooms.map((id) => ({ kind: 'room', room: data.rooms.findIndex((r) => r.id === id) })).filter((i) => i.room >= 0))));
      }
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
    this.rotateButton();
    this.button('Delete room', () => {
      this.edit('delete room', (d) => ops.deleteRoom(d, index));
      this.doc.select(null);
    });
  }

  // The low edge, and how high the floor and ceiling get at the point farthest from it
  slopeSection(index) {
    const room = this.doc.data.rooms[index];
    const outline = openOutline(room);
    const set = (field) => (v) => this.edit(`room ${field}`, (d) => ops.setFields(d.rooms[index], { [field]: v }));
    this.section('Slope');
    const select = document.createElement('select');
    const known = Number.isInteger(room.slopeEdge) && room.slopeEdge >= 0 && room.slopeEdge < outline.length;
    const options = [['', 'level'], ...outline.map((_, e) => [String(e), `edge ${e} (${edgeSide(outline, e)}, ${metres(edgeLength(outline, e))})`])];
    if (room.slopeEdge !== undefined && !known) {
      options.push([String(room.slopeEdge), `${room.slopeEdge} (no such edge)`]);
    }
    for (const [value, textContent] of options) {
      select.append(Object.assign(document.createElement('option'), { value, textContent }));
    }
    select.value = room.slopeEdge === undefined ? '' : String(room.slopeEdge);
    select.addEventListener('change', () => this.edit(select.value === '' ? 'make level' : 'set low edge', (d) => ops.setSlopeEdge(d, index, select.value === '' ? null : Number(select.value))));
    this.row('low edge', select);
    if (room.slopeEdge === undefined && room.floorTo === undefined && room.ceilingTo === undefined) {
      this.note('Pick the edge the floor and ceiling slope from (floor and ceiling are the heights along it).');
      return;
    }
    this.number('floorTo', room.floorTo, set('floorTo'), { blank: 'level' });
    if (!room.sky) {
      this.number('ceilingTo', room.ceilingTo, set('ceilingTo'), { blank: 'level' });
    }
    const { slope } = planesOf(room);
    if (!slope) {
      return;
    }
    const steep = (rise) => `${Math.round((Math.atan2(Math.abs(rise), slope.run) * 180) / Math.PI)} degrees`;
    const parts = [];
    if (slope.floorRise) {
      parts.push(`floor ${slope.floorRise > 0 ? 'rises' : 'falls'} ${metres(Math.abs(slope.floorRise))} (${steep(slope.floorRise)})`);
    }
    if (slope.ceilingRise) {
      parts.push(`ceiling ${slope.ceilingRise > 0 ? 'rises' : 'falls'} ${metres(Math.abs(slope.ceilingRise))} (${steep(slope.ceilingRise)})`);
    }
    this.note(parts.length ? `Over ${metres(slope.run)}: ${parts.join(', ')}.` : 'Level until floorTo or ceilingTo is set: the heights at the point farthest from the low edge.');
    if (!room.sky && slope.ceilingRise !== slope.floorRise) {
      this.button('Ceiling follows floor', () => this.edit('ceiling follows floor', (d) => {
        // the level as it is now: a height typed just before the click counts
        const live = d.rooms[index];
        live.ceilingTo = tidy(live.ceiling + (planesOf(live).slope?.floorRise ?? 0));
      })).title = 'Keep the same headroom all the way up';
    }
  }

  // Each corner's position, to type exactly; a corner shared with other rooms moves in them too
  cornersSection(index) {
    const outline = openOutline(this.doc.data.rooms[index]);
    const details = document.createElement('details');
    details.open = this.cornersOpen;
    details.addEventListener('toggle', () => {
      this.cornersOpen = details.open;
    });
    details.append(Object.assign(document.createElement('summary'), { textContent: `Corners (${outline.length})` }));
    outline.forEach((point, k) => {
      const row = document.createElement('div');
      row.className = 'row corner';
      row.append(Object.assign(document.createElement('label'), { textContent: String(k), title: `Edge ${k} starts here` }));
      [0, 1].forEach((axis) => {
        const input = Object.assign(document.createElement('input'), { type: 'number', step: '0.1', value: String(point[axis]), title: axis ? 'z' : 'x' });
        input.addEventListener('change', () => {
          const value = Number(input.value);
          if (input.value === '' || !Number.isFinite(value)) {
            input.classList.add('bad');
            return;
          }
          this.edit('move corner', (d) => ops.moveVertex(d, point, axis ? [point[0], value] : [value, point[1]]));
        });
        row.append(input);
      });
      const remove = Object.assign(document.createElement('button'), { textContent: 'x', title: 'Delete this corner', disabled: outline.length <= 3 });
      remove.addEventListener('click', () => this.edit('delete corner', (d) => ops.deleteVertex(d, index, k)));
      row.append(remove);
      details.append(row);
    });
    this.el.append(details);
  }

  rotateButton() {
    this.button('Rotate', () => this.onRotate()).title = 'A quarter turn clockwise (.)';
  }

  edgeForm(index, edge) {
    const data = this.doc.data;
    const room = data.rooms[index];
    const entry = (room.edges || []).find((e) => e && e.index === edge) || {};
    const set = (field) => (v) => this.edit(`edge ${field}`, (d) => ops.setEdge(d, index, edge, { [field]: v }));
    this.heading(`Edge ${edge} of ${room.name ?? 'room ' + index}`);
    const open = openOutline(room);
    if (edge < open.length) {
      this.note(`${edgeSide(open, edge)} side, ${metres(edgeLength(open, edge))} long`);
    }
    this.check('solid', entry.solid, set('solid'));
    this.number('openingBottom', entry.openingBottom, set('openingBottom'));
    this.number('openingTop', entry.openingTop, set('openingTop'));
    this.note('A window: openingBottom and openingTop (absolute heights) narrow the opening into the room beyond.');
    this.number('wallTop', entry.wallTop, set('wallTop'));
    this.note('A sky room\'s wall height along this edge (absolute), over its ceiling: a building\'s face beside a railed terrace. Rooms still join by the ceiling.');
    this.texture('glassTexture', entry.glassTexture, set('glassTexture'), { defaultText: '(none)' });
    this.texture('wallTexture', entry.wallTexture, set('wallTexture'), { fallback: room.wallTexture ?? data.defaults?.wallTexture });
    this.number('wallTileWidth', entry.wallTileWidth, set('wallTileWidth'));
    this.number('wallTileHeight', entry.wallTileHeight, set('wallTileHeight'));
    this.section('Slope');
    if (room.slopeEdge === edge) {
      this.note('The room slopes from this edge.');
      this.button('Make the room level', () => this.edit('make level', (d) => ops.setSlopeEdge(d, index, null)));
    } else {
      this.button('Slope the room up from this edge', () => {
        if (this.edit('set low edge', (d) => ops.setSlopeEdge(d, index, edge))) {
          this.doc.select({ kind: 'room', room: index });
        }
      });
    }
    this.section('Room beyond');
    this.number('depth (m)', this.ui.beyondDepth, (v) => {
      this.ui.beyondDepth = v;
    }, { optional: false });
    this.button('Add a room beyond', () => this.onRoomBeyond()).title = 'Open to this one along the edge, at its heights (N)';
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
    this.floorButton([index]);
    this.json('Object properties', object.properties, set('properties'));
    this.section('');
    this.button('Duplicate', () => this.onDuplicate()).title = 'Ctrl+D; Ctrl+C / Ctrl+V paste under the pointer, into this level or another';
    this.rotateButton();
    this.button('Delete object', () => {
      this.edit('delete object', (d) => ops.deleteObject(d, index));
      this.doc.select(null);
    });
  }

  floorButton(indexes) {
    this.button('Put on the floor', () => this.edit('put on the floor', (d) => {
      const among = storeyRooms(d, this.ui.storey);
      for (const i of indexes) {
        ops.dropObject(d, i, among);
      }
    })).title = 'Sets y to the floor under it (sloped or not)';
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
    this.check('sky', shared(rooms.map((r) => !!r.sky)), (v) => this.edit(`room sky (${indexes.length} rooms)`, (d) => {
      for (const i of indexes) {
        ops.setSky(d.rooms[i], v);
      }
    }));
    if (rooms.every((r) => r.slopeEdge !== undefined)) {
      this.number('floorTo', value('floorTo'), set('floorTo'), { blank: 'level' });
      if (!rooms.some((r) => r.sky)) {
        this.number('ceilingTo', value('ceilingTo'), set('ceilingTo'), { blank: 'level' });
      }
    }
    for (const field of ROOM_TEXTURES) {
      this.texture(field, value(field), set(field), { fallback: data.defaults?.[field] });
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
    this.texture('glassTexture', value('glassTexture'), set('glassTexture'), { defaultText: '(none)' });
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
    this.floorButton(indexes);
    this.manyButtons('objects');
  }

  manyButtons(what) {
    this.section('');
    this.button('Duplicate', () => this.onDuplicate()).title = 'Ctrl+D; Ctrl+C / Ctrl+V paste under the pointer, into this level or another';
    this.rotateButton();
    this.button(`Delete ${what}`, () => this.onDelete());
    this.note('Shift-click to add or remove one; Shift-drag a box to add more.');
  }

  errorList() {
    const doc = this.doc;
    const box = document.createElement('div');
    box.id = 'errors';
    if (!doc.errors.length) {
      box.append(Object.assign(document.createElement('div'), { className: 'note', textContent: 'No problems: the engine will load this level.' }));
    }
    for (const [messages, word, kind] of [[doc.errors, 'problem', 'error'], [doc.warnings, 'warning', 'warning']]) {
      if (!messages.length) {
        continue;
      }
      const list = document.createElement('ul');
      list.className = kind;
      for (const message of messages) {
        const li = document.createElement('li');
        li.textContent = message;
        li.addEventListener('click', () => {
          const item = itemNamed(doc.data, message);
          if (item) {
            doc.select(item);
          }
        });
        list.append(li);
      }
      box.append(Object.assign(document.createElement('h3'), { textContent: `${messages.length} ${word}${messages.length === 1 ? '' : 's'}` }), list);
    }
    this.el.append(box);
  }
}

// A small picture of a texture; a cross-hatched box when it has none or doesn't load
export function thumbnail(url) {
  const box = Object.assign(document.createElement('span'), { className: 'thumb' });
  if (url) {
    const image = Object.assign(new Image(), { src: url, alt: '' });
    image.addEventListener('error', () => image.remove());
    box.append(image);
  }
  return box;
}

const tidy = (v) => Math.round(v * 1000) / 1000;
const metres = (v) => `${Math.round(v * 100) / 100} m`;

// A list of names for a note, cut short past a few
function names(list) {
  return list.length > 6 ? `${list.slice(0, 6).join(', ')} and ${list.length - 6} more` : list.join(', ');
}
