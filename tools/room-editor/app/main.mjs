// The room editor's page: loads the level from the server, wires the plan, panel and preview
// together, and handles the toolbar, keys and saving.

import { Doc } from './doc.mjs';
import { PlanView } from './plan.mjs';
import { Panel, thumbnail } from './panel.mjs';
import { Preview } from './preview.mjs';
import * as ops from './ops.mjs';
import { copySelection, parseClip, pasteClip, describeClip, clipCentre } from './clipboard.mjs';
import { snapValue, storeyRooms, outlineOf, lowestFloor } from './geometry.mjs';
import { selectionOf, itemsOf, toggle, roomsOf, objectsOf } from './selection.mjs';
import { textureUrl, pathUrl, textureNameFor } from './paths.mjs';
import { setupSplitters } from './splitters.mjs';
import { parseLevel, formatLevel } from '../../rooms/format.mjs';

const TOOL_KEYS = { v: 'select', r: 'room', a: 'area', s: 'stairs', m: 'ramp', p: 'poly', e: 'edge', o: 'object', t: 'paint' };

// steps along [x, y, z] (-z is up the plan)
const NUDGES = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 0, -1], ArrowDown: [0, 0, 1], PageUp: [0, 1, 0], PageDown: [0, -1, 0] };

const $ = (id) => document.getElementById(id);

async function boot() {
  const info = await (await fetch('/api/level')).json();
  const doc = new Doc(parseLevel(info.text, info.file));
  const ui = { tool: 'select', storey: -1, objectType: 'spawn', paintTarget: 'floor', paintTexture: null, multi: false, showTextures: localStorage.getItem('room-editor-textures') === '1', steps: 6, rise: 0.25, rampRise: 1, blockTop: 1, beyondDepth: 4 };
  const levelUrl = new URL(info.levelPath, location.href).href;
  document.title = `${info.file} - room editor`;

  setupSplitters();
  const planCanvas = $('plan');
  planCanvas.tabIndex = 0;
  const plan = new PlanView(planCanvas, doc, ui, levelUrl);
  const panel = new Panel($('panel'), doc, ui, levelUrl);
  const preview = new Preview($('preview'), doc, levelUrl);
  const showError = (message) => flash(message, true);
  plan.onError = showError;
  panel.onError = showError;
  panel.onDuplicate = () => duplicate();
  panel.onDelete = () => deleteSelection();
  panel.onRotate = () => rotateSelection();
  panel.onRoomBeyond = () => addRoomBeyond();
  panel.onLeave = () => planCanvas.focus();
  // a click on a selected room's wall selects that edge, as on the plan
  preview.onPick = (hit, e) => {
    const adding = e.shiftKey || ui.multi;
    if (ui.tool === 'paint') {
      if (hit) {
        // the surface clicked; a wall alone, or with the target 'walls' all of the room's
        const surface = hit.surface === 'wall' ? (ui.paintTarget === 'walls' ? 'walls' : 'edge') : hit.surface;
        plan[e.altKey ? 'sample' : 'paint']({ room: hit.room, edge: hit.edge, surface });
      }
      return;
    }
    const sel = doc.selection;
    if (!hit) {
      if (!adding) {
        doc.select(null);
      }
      return;
    }
    // with edges selected, or in the Edge tool, walls pick edges
    const wall = hit.edge >= 0 && (ui.tool === 'edge' || sel?.kind === 'edge' || (!adding && sel?.room === hit.room));
    const item = wall ? { kind: 'edge', room: hit.room, edge: hit.edge } : { kind: 'room', room: hit.room };
    doc.select(adding ? toggle(sel, item) : item);
  };
  plan.onPaintTexture = (name) => {
    ui.paintTexture = name;
    toolOptions();
  };
  panel.onBrowse = () => browseImages();
  plan.onStatus = (text) => {
    $('status').textContent = text;
  };

  let rebuildTimer = 0;
  const rebuildSoon = () => {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => preview.rebuild(), 120);
  };
  plan.onLiveChange = rebuildSoon;

  doc.onChange(() => {
    plan.render();
    panel.render();
    refreshToolbar();
    if (ui.tool === 'paint') {
      toolOptions();
    }
    rebuildSoon();
  });

  // --- toolbar

  for (const button of document.querySelectorAll('#tools button')) {
    button.addEventListener('click', () => setTool(button.dataset.tool));
  }
  function setTool(tool) {
    plan.cancel();
    ui.tool = tool;
    refreshToolbar();
    toolOptions();
    plan.render();
    preview.tintSelection = tool !== 'paint';
    rebuildSoon();
    planCanvas.focus();
  }

  function toolOptions() {
    const box = $('tool-options');
    box.replaceChildren();
    const add = (label, input) => {
      const l = document.createElement('label');
      l.textContent = label + ' ';
      l.append(input);
      box.append(l);
    };
    const number = (key, step) => {
      const input = Object.assign(document.createElement('input'), { type: 'number', step: String(step), value: String(ui[key]) });
      input.addEventListener('change', () => {
        ui[key] = Number(input.value);
      });
      return input;
    };
    if (ui.tool === 'stairs') {
      add('steps', number('steps', 1));
      add('rise', number('rise', 0.05));
    } else if (ui.tool === 'ramp') {
      add('rise', number('rampRise', 0.1));
      box.append('Drag toward the top');
    } else if (ui.tool === 'area') {
      add('block top', number('blockTop', 0.1));
    } else if (ui.tool === 'object') {
      const input = Object.assign(document.createElement('input'), { value: ui.objectType });
      input.setAttribute('list', 'object-types');
      const list = document.createElement('datalist');
      list.id = 'object-types';
      for (const type of ['spawn', 'light', 'ambient', 'exit']) {
        list.append(Object.assign(document.createElement('option'), { value: type }));
      }
      input.addEventListener('change', () => {
        ui.objectType = input.value || 'spawn';
      });
      add('type', input);
      box.append(list);
    } else if (ui.tool === 'paint') {
      const target = document.createElement('select');
      for (const t of ['floor', 'ceiling', 'walls', 'edge']) {
        target.append(Object.assign(document.createElement('option'), { value: t, textContent: t }));
      }
      target.value = ui.paintTarget;
      target.addEventListener('change', () => {
        ui.paintTarget = target.value;
        plan.render();
      });
      target.title = 'What a click on the plan paints; in the preview, the floor, ceiling or wall you click';
      const names = Object.keys(doc.data.textures || {});
      if (ui.paintTexture !== '' && !names.includes(ui.paintTexture)) {
        ui.paintTexture = names[0] ?? null;
      }
      add('paint', target);
      const swatches = Object.assign(document.createElement('div'), { id: 'swatches' });
      for (const name of names.length ? [...names, ''] : []) {
        const swatch = Object.assign(document.createElement('button'), { title: name || 'Back to the default' });
        swatch.classList.toggle('active', name === ui.paintTexture);
        swatch.append(name ? thumbnail(textureUrl(doc.data, name, levelUrl)) : 'default');
        swatch.addEventListener('click', () => {
          ui.paintTexture = name;
          toolOptions();
        });
        swatches.append(swatch);
      }
      const current = document.createElement('span');
      current.textContent = names.length ? ui.paintTexture || '(default)' : 'No textures yet';
      const browse = Object.assign(document.createElement('button'), { textContent: '+', title: 'Add textures from the images near the level' });
      browse.addEventListener('click', browseImages);
      box.append(swatches, browse, current);
    } else if (ui.tool === 'poly') {
      box.append('Click points; Enter, a double-click or the first point closes; Backspace removes the last');
    } else if (ui.tool === 'edge') {
      box.append('Click an edge; Alt-click splits it there, or deletes the corner there');
    }
  }

  function refreshToolbar() {
    for (const button of document.querySelectorAll('#tools button')) {
      button.classList.toggle('active', button.dataset.tool === ui.tool);
    }
    $('undo').disabled = !doc.undoLabel;
    $('undo').title = doc.undoLabel ? `Undo ${doc.undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)';
    $('redo').disabled = !doc.redoLabel;
    $('redo').title = doc.redoLabel ? `Redo ${doc.redoLabel} (Ctrl+Shift+Z)` : 'Redo (Ctrl+Shift+Z)';
    $('save').textContent = doc.dirty ? 'Save *' : 'Save';
    // storeys
    const select = $('storey');
    const storeys = doc.data.editor?.storeys || [];
    const wanted = [['-1', 'All']].concat(storeys.map((s, i) => [String(i), `${s.name} (${s.floor} m)`]));
    if (select.options.length !== wanted.length || wanted.some(([v, t], i) => select.options[i].value !== v || select.options[i].textContent !== t)) {
      select.replaceChildren(...wanted.map(([value, textContent]) => Object.assign(document.createElement('option'), { value, textContent })));
    }
    if (ui.storey >= storeys.length) {
      ui.storey = -1;
    }
    select.value = String(ui.storey);
  }

  $('storey').addEventListener('change', (e) => {
    ui.storey = Number(e.target.value);
    plan.render();
  });
  $('undo').addEventListener('click', () => doc.undo());
  $('redo').addEventListener('click', () => doc.redo());
  const fitBoth = () => {
    plan.fit();
    preview.frame?.();
    preview.requestDraw?.();
  };
  // the selection, on the plan and in the preview
  const fitSelection = () => {
    const rooms = itemsOf(doc.selection).filter((i) => i.room !== undefined).map((i) => doc.data.rooms[i.room]);
    const objects = objectsOf(doc.selection).map((i) => doc.data.objects[i]);
    const points = rooms.flatMap(outlineOf).concat(objects.map((o) => [o.x ?? 0, o.z ?? 0]));
    if (!points.length) {
      fitBoth();
      return;
    }
    plan.fit(points);
    preview.frame?.(points, Math.min(...rooms.map(lowestFloor), ...objects.map((o) => o.y ?? 0)));
    preview.requestDraw?.();
  };
  $('fit').addEventListener('click', fitBoth);
  $('help').addEventListener('click', () => $('help-box').showModal());
  $('help-box').addEventListener('click', () => $('help-box').close());
  $('save').addEventListener('click', save);
  $('play').addEventListener('click', play);

  $('multi').addEventListener('click', () => {
    ui.multi = !ui.multi;
    $('multi').classList.toggle('active', ui.multi);
  });
  const showTextures = $('show-textures');
  showTextures.checked = ui.showTextures;
  showTextures.addEventListener('change', () => {
    ui.showTextures = showTextures.checked;
    localStorage.setItem('room-editor-textures', ui.showTextures ? '1' : '0');
    plan.render();
  });

  // The images near the level, to add as textures: a click adds one (or says it's there)
  async function browseImages() {
    const response = await fetch('/api/images');
    if (!response.ok) {
      showError(`Couldn't list the images: ${await response.text()}`);
      return;
    }
    const { images, more } = await response.json();
    const list = $('image-list');
    const used = () => new Set(Object.values(doc.data.textures || {}));
    list.replaceChildren(...images.map((path) => {
      const button = Object.assign(document.createElement('button'), { title: path });
      button.append(thumbnail(pathUrl(path, levelUrl)), Object.assign(document.createElement('span'), { textContent: path.split('/').pop() }));
      button.classList.toggle('active', used().has(path));
      button.addEventListener('click', () => {
        if (used().has(path)) {
          return;
        }
        doc.apply('add texture', (d) => {
          d.textures = d.textures || {};
          d.textures[textureNameFor(path, Object.keys(d.textures))] = path;
        });
        button.classList.add('active');
      });
      return button;
    }));
    $('image-note').textContent = !images.length ? 'No images in the folders the editor serves.' : more ? 'Only the nearest are shown: type other paths in the level panel.' : 'Click one to add it to the level.';
    $('image-filter').value = '';
    $('image-box').showModal();
  }
  $('image-filter').addEventListener('input', (e) => {
    for (const button of $('image-list').children) {
      button.hidden = !button.title.toLowerCase().includes(e.target.value.toLowerCase());
    }
  });
  $('image-close').addEventListener('click', () => $('image-box').close());

  // true when saved
  async function save() {
    // what's typed in a field but not entered yet counts
    if (panel.el.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    if (doc.errors.length && !confirm(`The level has ${doc.errors.length} problem(s), and the engine won't load it until they're fixed. Save anyway?`)) {
      return false;
    }
    const saved = JSON.stringify(doc.data);
    const response = await fetch('/api/level', { method: 'PUT', body: formatLevel(doc.data) });
    if (!response.ok) {
      showError(`Couldn't save: ${await response.text()}`);
      return false;
    }
    doc.markSaved(saved);
    flash(`Saved ${info.file}`);
    return true;
  }

  async function play() {
    // the Roku would load the last save without these edits
    if (doc.dirty && !(await save())) {
      return;
    }
    if (!info.roku) {
      prompt('Start the editor with --roku <address> to launch from here. Or run the viewer yourself:', `npm run run-example -- roomViewer url=${info.levelUrl}`);
      return;
    }
    const response = await fetch('/api/play', { method: 'POST' });
    flash(response.ok ? 'Launched roomViewer on the Roku' : `Couldn't launch: ${await response.text()}`, !response.ok);
  }

  // --- keys

  window.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
      return;
    }
    // undo works from a panel field with nothing typed in it (the field's own undo has nothing)
    const undoing = mod && ['z', 'y'].includes(e.key.toLowerCase());
    if ((typing && !(undoing && panel.isUnedited(e.target))) || e.target === $('preview') || $('help-box').open || $('image-box').open) {
      return;
    }
    // a drag is a live edit that makes its undo step on release: other edits now would be lost
    if (plan.drag) {
      if (e.key === 'Escape') {
        plan.cancel();
      }
      return;
    }
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        doc.redo();
      } else {
        doc.undo();
      }
      return;
    }
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      doc.select(selectionOf(storeyRooms(doc.data, ui.storey).map((room) => ({ kind: 'room', room }))));
      return;
    }
    if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicate();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      doc.redo();
      return;
    }
    if (mod) {
      return;
    }
    if (e.key === ' ') {
      plan.spaceHeld = true;
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape') {
      plan.cancel();
      doc.select(null);
      return;
    }
    if (e.key === 'Enter') {
      plan.closePoly();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (ui.tool === 'poly' && plan.undoPolyPoint()) {
        return;
      }
      deleteSelection();
      return;
    }
    if (e.key.toLowerCase() === 'f') {
      (e.shiftKey ? fitSelection : fitBoth)();
      return;
    }
    if (e.key === '?') {
      $('help-box').showModal();
      return;
    }
    if (NUDGES[e.key] && doc.selection) {
      e.preventDefault();
      nudge(NUDGES[e.key], e.shiftKey);
      return;
    }
    if (e.key === '.') {
      rotateSelection();
      return;
    }
    if (e.key.toLowerCase() === 'n') {
      addRoomBeyond();
      return;
    }
    const tool = TOOL_KEYS[e.key.toLowerCase()];
    if (tool) {
      setTool(tool);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') {
      plan.spaceHeld = false;
    }
  });

  // --- copy and paste (the system clipboard, as JSON, so it pastes into another level too)

  const typingIn = (target) => /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName);
  document.addEventListener('copy', (e) => {
    if (!typingIn(e.target) && copyToClipboard(e)) {
      flash(`Copied ${describeClip(copySelection(doc.data, doc.selection, info.levelDir))}`);
    }
  });
  document.addEventListener('cut', (e) => {
    if (!typingIn(e.target) && !plan.drag && copyToClipboard(e)) {
      const clip = copySelection(doc.data, doc.selection, info.levelDir);
      doc.apply(`cut ${describeClip(clip)}`, (d) => removeClip(d, clip));
      doc.select(null);
      flash(`Cut ${describeClip(clip)}`);
    }
  });
  document.addEventListener('paste', (e) => {
    if (typingIn(e.target) || plan.drag) {
      return;
    }
    const clip = parseClip(e.clipboardData?.getData('text/plain') || '');
    if (clip) {
      e.preventDefault();
      paste(clip, null);
    }
  });

  function copyToClipboard(e) {
    const clip = copySelection(doc.data, doc.selection, info.levelDir);
    if (!clip || !e.clipboardData) {
      return false;
    }
    e.preventDefault();
    e.clipboardData.setData('text/plain', JSON.stringify(clip));
    return true;
  }

  // what a cut takes away: the rooms (whole groups) or the objects
  function removeClip(d, clip) {
    if (clip.rooms.length) {
      removeRooms(d, clip.rooms.map((r) => r.id));
    } else {
      removeObjects(d, objectsOf(doc.selection));
    }
  }

  function removeRooms(d, ids) {
    for (const id of ids) {
      const index = d.rooms.findIndex((r) => r.id === id);
      if (index >= 0) {
        ops.deleteRoom(d, index);
      }
    }
  }

  function removeObjects(d, indexes) {
    for (const i of [...indexes].sort((a, b) => b - a)) {
      ops.deleteObject(d, i);
    }
  }

  // Pastes under the pointer (moved by whole grid steps, so points on the grid stay on it), or
  // by `offset` when given or the pointer is off the plan
  function paste(clip, offset) {
    const grid = doc.data.editor?.grid || 0.1;
    let move = offset;
    if (!move && plan.pointer) {
      const [cx, cz] = clipCentre(clip);
      move = [snapValue(plan.pointer[0] - cx, grid), snapValue(plan.pointer[1] - cz, grid)];
    }
    move = move || [1, 1];
    const storey = doc.data.editor?.storeys?.[ui.storey];
    const options = storey ? { floor: storey.floor, among: storeyRooms(doc.data, ui.storey) } : {};
    options.levelDir = info.levelDir;
    let selection = null;
    try {
      doc.apply(`paste ${describeClip(clip)}`, (d) => {
        selection = pasteClip(d, clip, move, options);
      });
    } catch (e) {
      showError(`Couldn't paste: ${e.message}`);
      return;
    }
    doc.select(selection);
  }

  function duplicate() {
    const clip = copySelection(doc.data, doc.selection, info.levelDir);
    if (clip) {
      paste(clip, [1, 1]);
    }
  }

  // Runs an edit on the selected rooms and objects, showing what goes wrong
  function editSelection(label, fn, options) {
    const rooms = roomsOf(doc.selection).filter((i) => doc.data.rooms[i]);
    const objects = objectsOf(doc.selection).filter((i) => doc.data.objects?.[i]);
    if (!rooms.length && !objects.length) {
      return;
    }
    try {
      doc.apply(label, (d) => fn(d, rooms, objects), options);
    } catch (e) {
      showError(e.message);
    }
  }

  // Moves the selection [x, y, z] steps: a grid step, or a metre with Shift
  function nudge([x, y, z], big) {
    const step = big ? 1 : plan.grid();
    editSelection(y ? 'raise' : 'nudge', (d, rooms, objects) => {
      if (y) {
        ops.raiseRooms(d, rooms, y * step);
      } else {
        ops.moveRooms(d, rooms, x * step, z * step);
      }
      for (const i of objects) {
        const o = d.objects[i];
        ops.moveObject(d, i, (o.x ?? 0) + x * step, (o.z ?? 0) + z * step);
        if (y) {
          o.y = Math.round(((o.y ?? 0) + y * step) * 1000) / 1000;
        }
      }
    }, { merge: `${y ? 'raise' : 'nudge'} ${JSON.stringify(doc.selection)}` });
  }

  function rotateSelection() {
    editSelection('rotate', (d, rooms, objects) => ops.rotateItems(d, rooms, objects, plan.grid()));
  }

  function addRoomBeyond() {
    const sel = doc.selection;
    if (sel?.kind !== 'edge' || itemsOf(sel).length > 1) {
      showError('Select one edge to add a room beyond it');
      return;
    }
    let added = -1;
    try {
      doc.apply('add room beyond', (d) => {
        added = ops.addRoomBeyond(d, sel.room, sel.edge, ui.beyondDepth);
      });
    } catch (e) {
      showError(e.message);
      return;
    }
    doc.select({ kind: 'room', room: added });
  }

  function deleteSelection() {
    const rooms = roomsOf(doc.selection);
    const objects = objectsOf(doc.selection);
    const plural = (n, word) => (n === 1 ? word : `${n} ${word}s`);
    if (rooms.length) {
      const ids = rooms.map((i) => doc.data.rooms[i]?.id);
      doc.apply(`delete ${plural(rooms.length, 'room')}`, (d) => removeRooms(d, ids));
    } else if (objects.length) {
      doc.apply(`delete ${plural(objects.length, 'object')}`, (d) => removeObjects(d, objects));
    }
    doc.select(null);
  }

  window.addEventListener('beforeunload', (e) => {
    if (doc.dirty) {
      e.preventDefault();
    }
  });

  // for poking at from the browser console, and for scripted checks
  window.roomEditor = { doc, plan, panel, preview, ui, setTool, paste, duplicate };

  refreshToolbar();
  toolOptions();
  panel.render();
  requestAnimationFrame(() => plan.fit());
}

let flashTimer = 0;
function flash(message, bad = false) {
  let box = document.getElementById('flash');
  if (!box) {
    box = Object.assign(document.createElement('div'), { id: 'flash' });
    Object.assign(box.style, { position: 'fixed', top: '48px', left: '50%', transform: 'translateX(-50%)', padding: '6px 14px', borderRadius: '6px', zIndex: 10 });
    document.body.append(box);
  }
  box.textContent = message;
  box.style.background = bad ? '#5a1f1f' : '#1f3d5a';
  box.style.display = 'block';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    box.style.display = 'none';
  }, bad ? 5000 : 2000);
}

boot().catch((e) => {
  document.body.textContent = `The editor couldn't start: ${e.message}`;
});
