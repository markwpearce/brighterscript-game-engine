// The level being edited: its data, undo/redo as JSON snapshots, and its validation. No DOM.

import { validateLevel } from '../../rooms/validate.mjs';

export const MAX_UNDO = 200;
// repeats of one edit (options.merge) closer together than this are one undo step
const MERGE_MS = 1000;

export class Doc {
  constructor(data) {
    this.data = data;
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = [];
    // {kind: 'room'|'edge'|'object'|'level', room, edge, object} or null
    this.selection = null;
    this.dirty = false;
    this.savedText = JSON.stringify(data);
    this.validate();
  }

  // Runs fn(data) as one undoable edit. Returns false (and keeps no undo step) when nothing
  // changed; an edit that throws is rolled back and rethrown. options.merge: a key that joins
  // quick repeats (nudging with the arrow keys) into one undo step; mergeMs: how quick.
  apply(label, fn, options = {}) {
    const before = JSON.stringify(this.data);
    try {
      fn(this.data);
    } catch (e) {
      this.data = JSON.parse(before);
      throw e;
    }
    if (JSON.stringify(this.data) === before) {
      return false;
    }
    const last = this.undoStack[this.undoStack.length - 1];
    const now = Date.now();
    if (options.merge && last?.merge === options.merge && now - last.at < (options.mergeMs ?? MERGE_MS)) {
      last.at = now;
    } else {
      this.undoStack.push({ label, text: before, selection: this.selection, merge: options.merge, at: now });
    }
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.changed();
    return true;
  }

  undo() {
    return this.step(this.undoStack, this.redoStack);
  }

  redo() {
    return this.step(this.redoStack, this.undoStack);
  }

  // The label of the edit undo() would take back, or null
  get undoLabel() {
    return this.undoStack.length ? this.undoStack[this.undoStack.length - 1].label : null;
  }

  get redoLabel() {
    return this.redoStack.length ? this.redoStack[this.redoStack.length - 1].label : null;
  }

  // Replaces the whole level (a load or reload): no undo
  replace(data) {
    this.data = data;
    this.undoStack = [];
    this.redoStack = [];
    this.selection = null;
    this.validate();
    this.dirty = false;
    this.savedText = JSON.stringify(data);
    this.emit();
  }

  select(selection) {
    this.selection = selection;
    this.emit();
  }

  onChange(listener) {
    this.listeners.push(listener);
  }

  // text: the data as saved (JSON), when edits may have come since
  markSaved(text = JSON.stringify(this.data)) {
    this.savedText = text;
    this.dirty = JSON.stringify(this.data) !== text;
    this.emit();
  }

  // errors: every message; warnings: what loads but likely isn't meant; errorRooms /
  // errorObjects: indexes the errors name
  validate() {
    const { errors, warnings } = validateLevel(this.data);
    this.errors = errors;
    this.warnings = warnings || [];
    this.errorRooms = new Set();
    this.errorObjects = new Set();
    const rooms = Array.isArray(this.data?.rooms) ? this.data.rooms : [];
    const objects = Array.isArray(this.data?.objects) ? this.data.objects : [];
    for (const message of this.errors) {
      const named = /^room "([^"]*)"/.exec(message);
      const numbered = /^room (\d+)\b/.exec(message);
      if (named) {
        rooms.forEach((r, i) => {
          if (r && r.name === named[1]) {
            this.errorRooms.add(i);
          }
        });
      } else if (numbered) {
        this.errorRooms.add(Number(numbered[1]));
      }
      const objectNamed = /^object "([^"]*)"/.exec(message);
      const objectNumbered = /^object (\d+)\b/.exec(message);
      if (objectNamed) {
        objects.forEach((o, i) => {
          if (o && o.name === objectNamed[1]) {
            this.errorObjects.add(i);
          }
        });
      } else if (objectNumbered) {
        this.errorObjects.add(Number(objectNumbered[1]));
      }
    }
  }

  changed() {
    // undoing back to what's saved leaves nothing to save
    this.dirty = JSON.stringify(this.data) !== this.savedText;
    this.validate();
    this.emit();
  }

  emit() {
    for (const listener of this.listeners) {
      listener(this);
    }
  }

  step(from, to) {
    const entry = from.pop();
    if (!entry) {
      return false;
    }
    to.push({ label: entry.label, text: JSON.stringify(this.data), selection: this.selection });
    this.data = JSON.parse(entry.text);
    this.selection = entry.selection;
    this.changed();
    return true;
  }
}
