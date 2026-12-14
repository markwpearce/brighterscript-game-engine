// The room editor's page: loads the level from the server, wires the plan, panel and preview
// together, and handles the toolbar, keys and saving.

import { Doc } from './doc.mjs';
import { PlanView } from './plan.mjs';
import { Panel } from './panel.mjs';
import { Preview } from './preview.mjs';
import * as ops from './ops.mjs';
import { parseLevel, formatLevel } from '../../rooms/format.mjs';

const TOOL_KEYS = { v: 'select', r: 'room', a: 'area', s: 'stairs', p: 'poly', e: 'edge', o: 'object', t: 'paint' };

const $ = (id) => document.getElementById(id);

async function boot() {
  const info = await (await fetch('/api/level')).json();
  const doc = new Doc(parseLevel(info.text, info.file));
  const ui = { tool: 'select', storey: -1, objectType: 'spawn', paintTarget: 'floor', paintTexture: '', steps: 6, rise: 0.25, blockTop: 1 };
  const levelUrl = new URL(info.levelPath, location.href).href;
  document.title = `${info.file} - room editor`;

  const planCanvas = $('plan');
  planCanvas.tabIndex = 0;
  const plan = new PlanView(planCanvas, doc, ui);
  const panel = new Panel($('panel'), doc, ui);
  const preview = new Preview($('preview'), doc, levelUrl);
  const showError = (message) => flash(message, true);
  plan.onError = showError;
  panel.onError = showError;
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
      });
      const texture = document.createElement('select');
      for (const name of Object.keys(doc.data.textures || {})) {
        texture.append(Object.assign(document.createElement('option'), { value: name, textContent: name }));
      }
      if (!ui.paintTexture || !(ui.paintTexture in (doc.data.textures || {}))) {
        ui.paintTexture = texture.options[0]?.value || '';
      }
      texture.value = ui.paintTexture;
      texture.addEventListener('change', () => {
        ui.paintTexture = texture.value;
      });
      add('paint', target);
      add('with', texture);
    } else if (ui.tool === 'poly') {
      box.append('Click points; Enter, a double-click or the first point closes; Backspace removes the last');
    } else if (ui.tool === 'edge') {
      box.append('Click an edge; Alt-click splits it there');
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
  $('fit').addEventListener('click', fitBoth);
  $('save').addEventListener('click', save);
  $('play').addEventListener('click', play);

  async function save() {
    if (doc.errors.length && !confirm(`The level has ${doc.errors.length} problem(s), and the engine won't load it until they're fixed. Save anyway?`)) {
      return;
    }
    const response = await fetch('/api/level', { method: 'PUT', body: formatLevel(doc.data) });
    if (!response.ok) {
      showError(`Couldn't save: ${await response.text()}`);
      return;
    }
    doc.markSaved();
    flash(`Saved ${info.file}`);
  }

  async function play() {
    if (doc.dirty) {
      await save();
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
    if (typing || e.target === $('preview')) {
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
    if (e.key === 'f') {
      fitBoth();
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

  function deleteSelection() {
    const sel = doc.selection;
    if (sel?.kind === 'room') {
      doc.apply('delete room', (d) => ops.deleteRoom(d, sel.room));
    } else if (sel?.kind === 'object') {
      doc.apply('delete object', (d) => ops.deleteObject(d, sel.object));
    }
    doc.select(null);
  }

  window.addEventListener('beforeunload', (e) => {
    if (doc.dirty) {
      e.preventDefault();
    }
  });

  // for poking at from the browser console, and for scripted checks
  window.roomEditor = { doc, plan, panel, preview, ui, setTool };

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
