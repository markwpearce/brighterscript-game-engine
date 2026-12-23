// The 2D plan: draws the level from above (x right, z down, so -z, north, is up) and runs the
// editing tools with the mouse.

import * as ops from './ops.mjs';
import { tileSize } from './walls.mjs';
import { textureUrl, textureKey } from './paths.mjs';
import { itemsOf, isMany, contains, selectionOf, toggle, addAll, roomsOf, objectsOf } from './selection.mjs';
import { outlineOf, snapValue, roomAt, edgeAt, vertexAt, storeyRooms, centreOf, boundsOf, toSegment, insideConvex, planesOf, openOutline, edgeLength } from './geometry.mjs';

const SNAP_PX = 8;
const EDGE_PX = 7;
const DRAG_PX = 4;

export class PlanView {
  constructor(canvas, doc, ui, levelUrl) {
    this.levelUrl = levelUrl;
    this.images = new Map();
    this.onPaintTexture = () => {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.doc = doc;
    this.ui = ui;
    this.view = { cx: 2, cz: -2, scale: 40 };
    this.drag = null;
    this.poly = [];
    this.hover = null;
    this.pointer = null;
    this.onStatus = () => {};
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('mousedown', (e) => this.down(e));
    window.addEventListener('mousemove', (e) => this.move(e));
    window.addEventListener('mouseup', (e) => this.up(e));
    canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('dblclick', () => this.closePoly());
    this.resize();
  }

  resize() {
    const ratio = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(rect.width * ratio));
    this.canvas.height = Math.max(1, Math.round(rect.height * ratio));
    this.ratio = ratio;
    this.render();
  }

  get width() {
    return this.canvas.width / this.ratio;
  }

  get height() {
    return this.canvas.height / this.ratio;
  }

  toScreen([x, z]) {
    return [(x - this.view.cx) * this.view.scale + this.width / 2, (z - this.view.cz) * this.view.scale + this.height / 2];
  }

  toWorld(sx, sy) {
    return [(sx - this.width / 2) / this.view.scale + this.view.cx, (sy - this.height / 2) / this.view.scale + this.view.cz];
  }

  eventPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  // Fits these points ([x, z]) in the view, or the whole level
  fit(points = ops.allPoints(this.doc.data)) {
    if (!points.length) {
      return;
    }
    const b = boundsOf(points);
    this.view.cx = (b.minX + b.maxX) / 2;
    this.view.cz = (b.minZ + b.maxZ) / 2;
    const w = Math.max(1, b.maxX - b.minX);
    const h = Math.max(1, b.maxZ - b.minZ);
    this.view.scale = Math.max(2, Math.min(400, 0.85 * Math.min(this.width / w, this.height / h)));
    this.render();
  }

  visible() {
    return storeyRooms(this.doc.data, this.ui.storey);
  }

  storeyFloor() {
    const storey = this.doc.data.editor?.storeys?.[this.ui.storey];
    return storey ? storey.floor : 0;
  }

  grid() {
    const g = this.doc.data.editor?.grid;
    return typeof g === 'number' && g > 0 ? g : 0.1;
  }

  // A world point snapped to a vertex within SNAP_PX, else the grid (Shift: no snapping)
  snap(sx, sy, e) {
    const world = this.toWorld(sx, sy);
    if (e.shiftKey) {
      return world;
    }
    const vertex = vertexAt(this.doc.data, world[0], world[1], this.visible(), SNAP_PX / this.view.scale);
    if (vertex) {
      return [...vertex.point];
    }
    const g = this.grid();
    return [snapValue(world[0], g), snapValue(world[1], g)];
  }

  objectAt(world) {
    const objects = this.doc.data.objects || [];
    const reach = 10 / this.view.scale;
    let best = -1;
    let bestDistance = reach;
    objects.forEach((o, i) => {
      const d = Math.hypot((o.x ?? 0) - world[0], (o.z ?? 0) - world[1]);
      if (d <= bestDistance) {
        best = i;
        bestDistance = d;
      }
    });
    return best;
  }

  // The nearest edge of the visible rooms (the selected room's first) within EDGE_PX
  edgeNear(world) {
    const tolerance = EDGE_PX / this.view.scale;
    const sel = this.doc.selection;
    const rooms = this.visible();
    const order = sel && sel.room !== undefined && rooms.includes(sel.room) ? [sel.room, ...rooms.filter((r) => r !== sel.room)] : rooms;
    for (const r of order) {
      const hit = edgeAt(this.doc.data.rooms[r], world[0], world[1], tolerance);
      if (hit) {
        return { room: r, ...hit };
      }
    }
    return null;
  }

  down(e) {
    const [sx, sy] = this.eventPoint(e);
    if (e.button === 1 || e.button === 2 || (e.button === 0 && this.spaceHeld)) {
      this.drag = { kind: 'pan', sx, sy, cx: this.view.cx, cz: this.view.cz };
      return;
    }
    if (e.button !== 0) {
      return;
    }
    this.canvas.focus();
    const world = this.toWorld(sx, sy);
    const point = this.snap(sx, sy, e);
    const data = this.doc.data;
    const tool = this.ui.tool;
    if (tool === 'select') {
      this.selectDown(sx, sy, world, point, e);
    } else if (tool === 'room' || tool === 'area' || tool === 'stairs' || tool === 'ramp') {
      this.drag = { kind: 'rect', start: point, end: point, sx, sy };
    } else if (tool === 'poly') {
      if (this.poly.length >= 3) {
        const [fx, fy] = this.toScreen(this.poly[0]);
        if (Math.hypot(fx - sx, fy - sy) <= SNAP_PX) {
          this.closePoly();
          return;
        }
      }
      // a double-click's two clicks land on the same point
      const last = this.poly[this.poly.length - 1];
      if (!last || last[0] !== point[0] || last[1] !== point[1]) {
        this.poly.push(point);
      }
    } else if (tool === 'edge') {
      const hit = this.edgeNear(world);
      if (hit && e.altKey) {
        this.editCorner(hit.room, world, point);
        return;
      }
      if (e.shiftKey || this.ui.multi) {
        if (hit) {
          this.doc.select(toggle(this.doc.selection, { kind: 'edge', room: hit.room, edge: hit.edge }));
        }
        return;
      }
      this.doc.select(hit ? { kind: 'edge', room: hit.room, edge: hit.edge } : null);
    } else if (tool === 'object') {
      const room = roomAt(data, world[0], world[1], this.visible());
      const planes = room >= 0 ? planesOf(data.rooms[room]) : null;
      const floor = planes ? planes.floorAt(...point) : this.storeyFloor();
      const type = this.ui.objectType || 'spawn';
      let y = floor;
      if (type === 'light' || type === 'ambient') {
        const ceiling = planes ? planes.ceilingAt(...point) : floor + 3;
        y = Math.min(floor + 2.5, ceiling - 0.2);
      }
      let index = -1;
      this.apply(`add ${type}`, (d) => {
        index = ops.addObject(d, type, point[0], y, point[1]);
      });
      this.doc.select({ kind: 'object', object: index });
    } else if (tool === 'paint') {
      if (e.altKey) {
        this.sampleAt(world);
        return;
      }
      this.stroke = (this.stroke || 0) + 1;
      this.drag = { kind: 'paint', sx, sy, painted: new Set() };
      this.paintAt(world);
    }
    this.render();
  }

  // Alt-click near room `room`'s outline: takes out the corner there, or adds one to the edge
  editCorner(room, world, point) {
    const data = this.doc.data;
    const corner = vertexAt(data, world[0], world[1], [room], SNAP_PX / this.view.scale);
    const outline = openOutline(data.rooms[room]);
    let edge = -1;
    if (corner) {
      this.apply('delete corner', (d) => {
        edge = ops.deleteVertex(d, room, corner.index % outline.length);
      });
    } else {
      const hit = edgeAt(data.rooms[room], world[0], world[1], EDGE_PX / this.view.scale);
      const split = hit && toSegment(point[0], point[1], outline[hit.edge], outline[(hit.edge + 1) % outline.length]);
      if (split && split.t > 0.001 && split.t < 0.999) {
        this.apply('split edge', (d) => ops.splitEdge(d, room, hit.edge, split.point));
        edge = hit.edge;
      }
    }
    if (edge >= 0 && this.ui.tool === 'edge') {
      this.doc.select({ kind: 'edge', room, edge });
    }
    this.render();
  }

  // What a select click at a world point picks: an object, an edge of a selected room (with
  // edges selected, of any room, so Shift-click can add them), else a room; or null
  pickAt(world) {
    const data = this.doc.data;
    const sel = this.doc.selection;
    const object = this.objectAt(world);
    if (object >= 0) {
      return { kind: 'object', object };
    }
    if (sel?.kind === 'edge') {
      const hit = this.edgeNear(world);
      if (hit) {
        return { kind: 'edge', room: hit.room, edge: hit.edge };
      }
    } else if (sel?.kind === 'room') {
      for (const r of roomsOf(sel)) {
        const hit = data.rooms[r] && edgeAt(data.rooms[r], world[0], world[1], EDGE_PX / this.view.scale);
        if (hit) {
          return { kind: 'edge', room: r, edge: hit.edge };
        }
      }
    }
    const room = roomAt(data, world[0], world[1], this.visible());
    return room >= 0 ? { kind: 'room', room } : null;
  }

  selectDown(sx, sy, world, point, e) {
    const data = this.doc.data;
    const sel = this.doc.selection;
    if (e.shiftKey || this.ui.multi) {
      // a click adds or removes what's under it, a drag draws a box to add
      this.drag = { kind: 'box', start: world, end: world, sx, sy, add: true, toggle: this.pickAt(world) };
      return;
    }
    // a vertex handle of the selected room (one room only)
    if (sel && sel.kind === 'room' && !isMany(sel) && data.rooms[sel.room]) {
      if (e.altKey && edgeAt(data.rooms[sel.room], world[0], world[1], SNAP_PX / this.view.scale)) {
        this.editCorner(sel.room, world, point);
        return;
      }
      const vertex = vertexAt(data, world[0], world[1], [sel.room], SNAP_PX / this.view.scale);
      if (vertex) {
        this.startLiveDrag({ kind: 'vertex', joined: ops.verticesAt(data, vertex.point), sx, sy });
        return;
      }
    }
    const hit = this.pickAt(world);
    if (hit?.kind === 'edge') {
      this.doc.select(hit);
      return;
    }
    if (hit) {
      // grabbing a selected one moves them all; a click without a move picks it alone
      if (!contains(sel, hit)) {
        this.doc.select(hit);
      }
      const now = this.doc.selection;
      const drag = hit.kind === 'room' ? { kind: 'rooms', rooms: roomsOf(now) } : { kind: 'objects', objects: objectsOf(now) };
      this.startLiveDrag({ ...drag, clicked: hit, start: point, last: point, sx, sy });
      return;
    }
    this.drag = { kind: 'box', start: world, end: world, sx, sy, add: false, toggle: null };
  }

  // The visible rooms wholly inside a box, else the objects inside it
  boxItems([x0, z0], [x1, z1]) {
    const data = this.doc.data;
    const inBox = ([x, z]) => x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && z >= Math.min(z0, z1) && z <= Math.max(z0, z1);
    const rooms = this.visible().filter((r) => outlineOf(data.rooms[r]).length && outlineOf(data.rooms[r]).every(inBox));
    if (rooms.length) {
      return rooms.map((room) => ({ kind: 'room', room }));
    }
    return (data.objects || []).map((o, object) => (inBox([o.x ?? 0, o.z ?? 0]) ? { kind: 'object', object } : null)).filter(Boolean);
  }

  // A drag that changes the level as it goes, without undo steps; the end makes one
  startLiveDrag(drag) {
    drag.snapshot = JSON.stringify(this.doc.data);
    drag.moved = false;
    this.drag = drag;
  }

  move(e) {
    const [sx, sy] = this.eventPoint(e);
    const world = this.toWorld(sx, sy);
    // where a paste goes: the pointer, while it's over the plan
    this.pointer = sx >= 0 && sy >= 0 && sx < this.width && sy < this.height ? world : null;
    const drag = this.drag;
    if (!drag) {
      this.hover = this.snap(sx, sy, e);
      this.status(world);
      if (this.ui.tool === 'poly' && this.poly.length) {
        this.render();
      }
      return;
    }
    if (drag.kind === 'pan') {
      this.view.cx = drag.cx - (sx - drag.sx) / this.view.scale;
      this.view.cz = drag.cz - (sy - drag.sy) / this.view.scale;
      this.render();
      return;
    }
    if (!drag.moved && Math.hypot(sx - drag.sx, sy - drag.sy) < DRAG_PX) {
      return;
    }
    drag.moved = true;
    if (drag.kind === 'paint') {
      this.paintAt(world);
      return;
    }
    if (drag.kind === 'box') {
      drag.end = world;
      this.render();
      return;
    }
    const point = this.snap(sx, sy, e);
    const data = this.doc.data;
    if (drag.kind === 'rect') {
      drag.end = point;
    } else if (drag.kind === 'vertex') {
      ops.placeVertices(data, drag.joined, point);
    } else if (drag.kind === 'rooms') {
      ops.moveRooms(data, drag.rooms, point[0] - drag.last[0], point[1] - drag.last[1]);
      drag.last = point;
    } else if (drag.kind === 'objects' && drag.objects.length === 1) {
      ops.moveObject(data, drag.objects[0], point[0], point[1]);
    } else if (drag.kind === 'objects') {
      for (const i of drag.objects) {
        const o = data.objects[i];
        ops.moveObject(data, i, (o.x ?? 0) + point[0] - drag.last[0], (o.z ?? 0) + point[1] - drag.last[1]);
      }
      drag.last = point;
    }
    this.status(world);
    this.render();
    this.onLiveChange?.();
  }

  up(e) {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    this.drag = null;
    if (drag.kind === 'pan' || drag.kind === 'paint') {
      return;
    }
    if (drag.kind === 'box') {
      const sel = this.doc.selection;
      if (drag.moved) {
        const items = this.boxItems(drag.start, drag.end);
        this.doc.select(drag.add ? addAll(sel, items) : selectionOf(items));
      } else if (drag.add && drag.toggle) {
        this.doc.select(toggle(sel, drag.toggle));
      } else if (!drag.add) {
        this.doc.select(null);
      }
      this.render();
      return;
    }
    if (drag.snapshot !== undefined && !drag.moved && drag.clicked && isMany(this.doc.selection)) {
      this.doc.select(drag.clicked);
    }
    if (drag.snapshot !== undefined) {
      const after = JSON.parse(JSON.stringify(this.doc.data));
      this.doc.data = JSON.parse(drag.snapshot);
      if (drag.moved) {
        const count = (drag.rooms || drag.objects || [0]).length;
        const label = drag.kind === 'vertex' ? 'move vertex' : `move ${count > 1 ? count + ' ' : ''}${drag.kind === 'rooms' ? 'room' : 'object'}${count > 1 ? 's' : ''}`;
        this.apply(label, (d) => {
          Object.keys(d).forEach((k) => delete d[k]);
          Object.assign(d, after);
        });
      }
      this.render();
      return;
    }
    if (drag.kind === 'rect' && drag.moved) {
      const [x0, z0] = drag.start;
      const [x1, z1] = drag.end;
      if (Math.abs(x1 - x0) > 0.05 && Math.abs(z1 - z0) > 0.05) {
        this.finishRect([x0, z0, x1, z1], e);
      }
    }
    this.render();
  }

  finishRect(rect, e) {
    const tool = this.ui.tool;
    const floor = this.storeyFloor();
    const data = this.doc.data;
    let added = [];
    if (tool === 'room') {
      this.apply('add room', (d) => {
        added = ops.addRoom(d, rect, { floor, ceiling: floor + 3 });
      });
    } else if (tool === 'area') {
      const group = this.selectedGroup('area');
      const inside = group >= 0 && this.groupContains(group, rect);
      if (inside && !ops.areaIntact(this.doc.data, group)) {
        this.onError?.('This area\'s rooms were changed one by one, so it can\'t take blocks any more');
        return;
      }
      if (inside) {
        const block = e.shiftKey ? { rect: normRect(rect) } : { rect: normRect(rect), top: this.ui.blockTop ?? 1 };
        this.apply('add block', (d) => ops.addAreaBlock(d, group, block));
        const first = this.doc.data.editor.groups[group].rooms[0];
        this.doc.select({ kind: 'room', room: this.doc.data.rooms.findIndex((r) => r.id === first) });
        return;
      }
      this.apply('add area', (d) => {
        added = ops.addArea(d, rect, { floor, ceiling: floor + 3 });
      });
    } else if (tool === 'stairs') {
      const dir = dragDirection(rect);
      this.apply('add stairs', (d) => {
        added = ops.addStairs(d, rect, dir, { floor, steps: this.ui.steps ?? 6, rise: this.ui.rise ?? 0.25 });
      });
    } else if (tool === 'ramp') {
      this.apply('add ramp', (d) => {
        added = ops.addRamp(d, rect, dragDirection(rect), { floor, rise: this.ui.rampRise ?? 1 });
      });
    }
    if (added.length && data) {
      this.doc.select({ kind: 'room', room: added[0] });
    }
  }

  selectedGroup(kind) {
    const sel = this.doc.selection;
    const data = this.doc.data;
    if (!sel || sel.room === undefined || !data.rooms[sel.room]) {
      return -1;
    }
    const group = ops.groupOf(data, data.rooms[sel.room].id);
    return group >= 0 && data.editor.groups[group].kind === kind ? group : -1;
  }

  groupContains(groupIndex, rect) {
    const data = this.doc.data;
    const group = data.editor.groups[groupIndex];
    const r = group.rect || null;
    const [x0, z0, x1, z1] = normRect(rect);
    if (r) {
      return x0 >= r[0] - 1e-6 && z0 >= r[1] - 1e-6 && x1 <= r[2] + 1e-6 && z1 <= r[3] + 1e-6;
    }
    const rooms = data.rooms.filter((room) => group.rooms.includes(room.id));
    return rooms.some((room) => insideConvex(outlineOf(room), (x0 + x1) / 2, (z0 + z1) / 2));
  }

  closePoly() {
    if (this.ui.tool !== 'poly' || this.poly.length < 3) {
      return;
    }
    const points = this.poly;
    this.poly = [];
    const floor = this.storeyFloor();
    let added = [];
    this.apply('add poly', (d) => {
      added = ops.addPoly(d, points, { floor, ceiling: floor + 3 });
    });
    if (added.length) {
      this.doc.select({ kind: 'room', room: added[0] });
    }
    this.render();
  }

  cancel() {
    this.poly = [];
    if (this.drag && this.drag.snapshot !== undefined) {
      this.doc.data = JSON.parse(this.drag.snapshot);
    }
    this.drag = null;
    this.render();
  }

  undoPolyPoint() {
    if (this.poly.length) {
      this.poly.pop();
      this.render();
      return true;
    }
    return false;
  }

  // Paints what's under a point of the plan, as the Paint tool is set
  paintAt(world) {
    const target = this.ui.paintTarget || 'floor';
    if (target === 'edge') {
      const hit = this.edgeNear(world);
      if (hit) {
        this.paint({ room: hit.room, edge: hit.edge, surface: 'edge' });
      }
      return;
    }
    const room = roomAt(this.doc.data, world[0], world[1], this.visible());
    if (room >= 0) {
      this.paint({ room, edge: -1, surface: target });
    }
  }

  // Paints a surface ('floor', 'ceiling', 'walls' or 'edge') of a room; of every selected room or
  // edge when it's one of several selected. One stroke is one undo step.
  paint({ room, edge, surface }) {
    const texture = this.ui.paintTexture;
    if (texture === null) {
      this.onError?.('Pick a texture to paint with (add some in the level\'s panel: Escape shows it)');
      return;
    }
    const item = surface === 'edge' ? { kind: 'edge', room, edge } : { kind: 'room', room };
    const key = `${room} ${edge} ${surface}`;
    if (this.drag?.painted?.has(key)) {
      return;
    }
    this.drag?.painted?.add(key);
    const sel = this.doc.selection;
    const items = contains(sel, item) ? itemsOf(sel) : [item];
    this.apply(`paint ${surface}`, (d) => {
      if (surface === 'edge') {
        for (const i of items) {
          ops.setEdge(d, i.room, i.edge, { wallTexture: texture });
        }
      } else {
        ops.paintRooms(d, items.map((i) => i.room), surface, texture);
      }
    }, { merge: this.drag?.painted ? `stroke ${this.stroke}` : undefined, mergeMs: Infinity });
    if (!contains(sel, item)) {
      this.doc.select(item);
    }
  }

  // Picks up the texture under a point, to paint with
  sampleAt(world) {
    const target = this.ui.paintTarget || 'floor';
    const hit = target === 'edge' ? this.edgeNear(world) : { room: roomAt(this.doc.data, world[0], world[1], this.visible()), edge: -1 };
    if (hit && hit.room >= 0) {
      this.sample({ ...hit, surface: target });
    }
  }

  sample({ room, edge, surface }) {
    const source = this.doc.data.rooms[room];
    const field = { floor: 'floorTexture', ceiling: 'ceilingTexture' }[surface] || 'wallTexture';
    const own = surface === 'edge' ? (source.edges || []).find((e) => e?.index === edge)?.wallTexture : undefined;
    const name = own ?? source[field] ?? this.doc.data.defaults?.[field] ?? '';
    if (!name) {
      this.onPaintTexture('');
      return;
    }
    // the level's own key: the swatches match names exactly, but rooms may name it in any case
    const key = textureKey(this.doc.data, name);
    if (key === undefined) {
      this.onError?.(`"${name}" isn't one of the level's textures`);
      return;
    }
    this.onPaintTexture(key);
  }

  // Fills the current path with the room's floor texture (its ceiling's, while painting those),
  // at its size
  fillTexture(room) {
    const which = this.ui.tool === 'paint' && this.ui.paintTarget === 'ceiling' ? 'ceiling' : 'floor';
    if (which === 'ceiling' && room.sky) {
      return;
    }
    const image = this.imageFor(room[`${which}Texture`] ?? this.doc.data.defaults?.[`${which}Texture`]);
    if (!image) {
      return;
    }
    const pattern = this.ctx.createPattern(image, 'repeat');
    const size = tileSize(this.doc.data, room, `${which}TileSize`) * this.view.scale;
    pattern.setTransform(new DOMMatrix().translate(...this.toScreen([0, 0])).scale(size / image.naturalWidth, size / image.naturalHeight));
    this.ctx.fillStyle = pattern;
    this.ctx.fill();
  }

  // A texture's image once it has loaded (the plan redraws then), else null
  imageFor(name) {
    const url = textureUrl(this.doc.data, name, this.levelUrl);
    if (!url) {
      return null;
    }
    if (!this.images.has(url)) {
      const image = new Image();
      this.images.set(url, image);
      image.onload = () => this.render();
      image.src = url;
    }
    const image = this.images.get(url);
    return image.complete && image.naturalWidth ? image : null;
  }

  apply(label, fn, options) {
    try {
      return this.doc.apply(label, fn, options);
    } catch (err) {
      this.onError?.(err.message);
      return false;
    }
  }

  wheel(e) {
    e.preventDefault();
    const [sx, sy] = this.eventPoint(e);
    const before = this.toWorld(sx, sy);
    const factor = Math.exp(-e.deltaY * 0.0015);
    this.view.scale = Math.max(2, Math.min(600, this.view.scale * factor));
    const after = this.toWorld(sx, sy);
    this.view.cx += before[0] - after[0];
    this.view.cz += before[1] - after[1];
    this.render();
  }

  status(world) {
    const room = roomAt(this.doc.data, world[0], world[1], this.visible());
    let name = '';
    if (room >= 0) {
      const planes = planesOf(this.doc.data.rooms[room]);
      const height = (v) => String(Math.round(v * 100) / 100);
      name = `  ${this.doc.data.rooms[room].name ?? 'room ' + room} (floor ${height(planes.floorAt(...world))}, ceiling ${height(planes.ceilingAt(...world))}${planes.slope ? ' here' : ''})`;
    }
    this.onStatus(`x ${world[0].toFixed(2)}  z ${world[1].toFixed(2)}${name}`);
  }

  render() {
    const ctx = this.ctx;
    const data = this.doc.data;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.fillStyle = '#1b1e22';
    ctx.fillRect(0, 0, this.width, this.height);
    this.drawGrid();
    const rooms = Array.isArray(data.rooms) ? data.rooms : [];
    const visible = new Set(this.visible());
    const sel = this.doc.selection;
    const floors = rooms.map((r) => (typeof r.floor === 'number' ? r.floor : 0));
    const planes = rooms.map(planesOf);
    const tops = floors.map((f, i) => f + (planes[i].slope?.floorRise ?? 0));
    const lo = Math.min(0, ...floors, ...tops);
    const hi = Math.max(1, ...floors, ...tops);
    const shade = (room, floor) => {
      const t = (floor - lo) / (hi - lo || 1);
      return room.sky ? `hsl(200 30% ${22 + t * 25}%)` : `hsl(${30 + t * 160} 25% ${24 + t * 22}%)`;
    };
    // faint first, then the visible rooms, lowest floor first
    const order = rooms.map((_, i) => i).sort((a, b) => (visible.has(a) - visible.has(b)) || floors[a] - floors[b]);
    for (const i of order) {
      const room = rooms[i];
      const outline = outlineOf(room);
      if (outline.length < 2) {
        continue;
      }
      const shown = visible.has(i);
      ctx.beginPath();
      outline.forEach((p, k) => {
        const [x, y] = this.toScreen(p);
        if (k === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.closePath();
      ctx.globalAlpha = shown ? 1 : 0.18;
      ctx.fillStyle = shade(room, floors[i]);
      const slope = planes[i].slope;
      if (slope?.floorRise) {
        const [from, to] = this.slopeLine(outline, slope);
        const gradient = ctx.createLinearGradient(...from, ...to);
        gradient.addColorStop(0, shade(room, floors[i]));
        gradient.addColorStop(1, shade(room, tops[i]));
        ctx.fillStyle = gradient;
      }
      ctx.fill();
      if (shown && (this.ui.showTextures || this.ui.tool === 'paint')) {
        this.fillTexture(room);
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = this.doc.errorRooms.has(i) ? '#ff5f56' : '#6b7480';
      ctx.stroke();
      if (shown) {
        this.drawEdgeMarks(room, outline);
        this.drawSlope(outline, slope);
      }
      ctx.globalAlpha = 1;
    }
    // names, on top
    if (this.view.scale > 18) {
      ctx.fillStyle = '#c8ced6';
      ctx.font = '11px system-ui';
      ctx.textAlign = 'center';
      for (const i of visible) {
        const outline = outlineOf(rooms[i]);
        if (outline.length >= 3) {
          const [x, y] = this.toScreen(centreOf(outline));
          // clear of a slope's arrow
          ctx.fillText(rooms[i].name ?? `room ${i}`, x, planes[i].slope ? y - 14 : y);
        }
      }
    }
    // the selection
    const many = isMany(sel);
    for (const item of itemsOf(sel)) {
      if (item.room === undefined || !rooms[item.room]) {
        continue;
      }
      const outline = outlineOf(rooms[item.room]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#4fa3ff';
      this.strokeOutline(outline);
      if (item.kind === 'room') {
        this.drawSlope(outline, planes[item.room].slope);
      }
      if (item.kind === 'room' && !many) {
        ctx.fillStyle = '#4fa3ff';
        for (const p of outline) {
          const [x, y] = this.toScreen(p);
          ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
        }
        this.drawEdgeLengths(outline);
      }
      if (item.kind === 'edge' && outline.length) {
        const a = this.toScreen(outline[item.edge % outline.length]);
        const b = this.toScreen(outline[(item.edge + 1) % outline.length]);
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#ffd34f';
        ctx.beginPath();
        ctx.moveTo(...a);
        ctx.lineTo(...b);
        ctx.stroke();
      }
    }
    this.drawObjects();
    this.drawToolPreview();
    if (this.drag?.kind === 'box' && this.drag.moved) {
      const [ax, ay] = this.toScreen(this.drag.start);
      const [bx, by] = this.toScreen(this.drag.end);
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#4fa3ff';
      ctx.strokeRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
      ctx.setLineDash([]);
    }
  }

  // Where a room's slope runs on the screen: from the middle of its low edge, square to it, to
  // level with its farthest point
  slopeLine(outline, { edge, direction, run }) {
    const a = outline[edge];
    const b = outline[(edge + 1) % outline.length];
    const start = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return [this.toScreen(start), this.toScreen([start[0] + direction[0] * run, start[1] + direction[1] * run])];
  }

  // A sloped room's low edge (green) and an arrow pointing uphill with the rise; dashed when
  // only the ceiling slopes
  drawSlope(outline, slope) {
    if (!slope) {
      return;
    }
    const ctx = this.ctx;
    ctx.strokeStyle = '#7ee787';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(...this.toScreen(outline[slope.edge]));
    ctx.lineTo(...this.toScreen(outline[(slope.edge + 1) % outline.length]));
    ctx.stroke();
    const rise = slope.floorRise || slope.ceilingRise;
    if (!rise) {
      return;
    }
    // through the room's centre, which the low edge's middle may not be in line with
    const [cx, cy] = this.toScreen(centreOf(outline));
    const reach = slope.run * this.view.scale * 0.3 * Math.sign(rise);
    const [dx, dy] = slope.direction;
    ctx.setLineDash(slope.floorRise ? [] : [4, 3]);
    this.drawArrow([cx - dx * reach, cy - dy * reach], [cx + dx * reach, cy + dy * reach], '#7ee787');
    if (this.view.scale > 18) {
      ctx.fillStyle = '#7ee787';
      ctx.font = '10px system-ui';
      ctx.textAlign = 'left';
      ctx.fillText(`${slope.floorRise ? '' : 'ceiling '}+${Math.round(Math.abs(rise) * 100) / 100} m`, cx + 8, cy + 14);
    }
  }

  drawArrow([x0, y0], [x1, y1], colour) {
    const ctx = this.ctx;
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (length < 6) {
      ctx.setLineDash([]);
      return;
    }
    const [ux, uy] = [(x1 - x0) / length, (y1 - y0) / length];
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x1 - ux * 8 - uy * 5, y1 - uy * 8 + ux * 5);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 - ux * 8 + uy * 5, y1 - uy * 8 - ux * 5);
    ctx.stroke();
  }

  // Each edge's number and length, just inside the outline, where there's room
  drawEdgeLengths(outline) {
    const ctx = this.ctx;
    const [cx, cy] = this.toScreen(centreOf(outline));
    ctx.fillStyle = '#9cc9ff';
    ctx.font = '10px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    outline.forEach((p, i) => {
      const length = edgeLength(outline, i);
      if (length * this.view.scale < 55) {
        return;
      }
      const [ax, ay] = this.toScreen(p);
      const [bx, by] = this.toScreen(outline[(i + 1) % outline.length]);
      const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
      const inward = Math.hypot(cx - mx, cy - my) || 1;
      ctx.fillText(`${i}: ${Math.round(length * 100) / 100} m`, mx + ((cx - mx) / inward) * 24, my + ((cy - my) / inward) * 12);
    });
    ctx.textBaseline = 'alphabetic';
  }

  strokeOutline(outline) {
    const ctx = this.ctx;
    ctx.beginPath();
    outline.forEach((p, k) => {
      const [x, y] = this.toScreen(p);
      if (k === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    ctx.stroke();
  }

  // Windows dashed cyan, solid edges thick, textured edges dotted
  drawEdgeMarks(room, outline) {
    const ctx = this.ctx;
    for (const edge of Array.isArray(room.edges) ? room.edges : []) {
      if (!edge || typeof edge.index !== 'number' || edge.index >= outline.length) {
        continue;
      }
      const a = this.toScreen(outline[edge.index]);
      const b = this.toScreen(outline[(edge.index + 1) % outline.length]);
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      if (edge.solid) {
        ctx.setLineDash([]);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#d0d4da';
      } else if (typeof edge.openingBottom === 'number' || typeof edge.openingTop === 'number') {
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#5fd7e8';
      } else {
        ctx.setLineDash([2, 3]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#c9a86b';
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  drawGrid() {
    const ctx = this.ctx;
    const [x0, z0] = this.toWorld(0, 0);
    const [x1, z1] = this.toWorld(this.width, this.height);
    const steps = [0.1, 0.5, 1, 5, 10, 50, 100];
    const step = steps.find((s) => s * this.view.scale >= 12) || 100;
    ctx.lineWidth = 1;
    for (const [every, colour] of [[step, '#262a30'], [step * 10, '#30353c']]) {
      ctx.strokeStyle = colour;
      ctx.beginPath();
      for (let x = Math.floor(x0 / every) * every; x <= x1; x += every) {
        const [sx] = this.toScreen([x, 0]);
        ctx.moveTo(Math.round(sx) + 0.5, 0);
        ctx.lineTo(Math.round(sx) + 0.5, this.height);
      }
      for (let z = Math.floor(z0 / every) * every; z <= z1; z += every) {
        const [, sy] = this.toScreen([0, z]);
        ctx.moveTo(0, Math.round(sy) + 0.5);
        ctx.lineTo(this.width, Math.round(sy) + 0.5);
      }
      ctx.stroke();
    }
    // the origin
    const [ox, oy] = this.toScreen([0, 0]);
    ctx.strokeStyle = '#4a5260';
    ctx.beginPath();
    ctx.moveTo(ox - 8, oy);
    ctx.lineTo(ox + 8, oy);
    ctx.moveTo(ox, oy - 8);
    ctx.lineTo(ox, oy + 8);
    ctx.stroke();
  }

  drawObjects() {
    const ctx = this.ctx;
    const objects = Array.isArray(this.doc.data.objects) ? this.doc.data.objects : [];
    const selected = new Set(objectsOf(this.doc.selection));
    const colours = { spawn: '#7ee787', light: '#ffd34f', ambient: '#d2a8ff', exit: '#ff9b5f' };
    objects.forEach((o, i) => {
      const [x, y] = this.toScreen([o.x ?? 0, o.z ?? 0]);
      ctx.fillStyle = colours[o.type] || '#e0e0e0';
      ctx.strokeStyle = this.doc.errorObjects.has(i) ? '#ff5f56' : selected.has(i) ? '#4fa3ff' : '#111';
      ctx.lineWidth = selected.has(i) ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (typeof o.heading === 'number' || o.type === 'spawn') {
        // heading 0 faces -z (up on the plan); positive turns toward -x
        const h = o.heading || 0;
        ctx.strokeStyle = colours[o.type] || '#e0e0e0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - Math.sin(h) * 14, y - Math.cos(h) * 14);
        ctx.stroke();
      }
      if (this.view.scale > 25) {
        ctx.fillStyle = '#c8ced6';
        ctx.font = '10px system-ui';
        ctx.textAlign = 'left';
        ctx.fillText(o.name || o.type, x + 8, y - 6);
      }
    });
  }

  drawToolPreview() {
    const ctx = this.ctx;
    const drag = this.drag;
    if (drag && drag.kind === 'rect' && drag.moved) {
      const [ax, ay] = this.toScreen(drag.start);
      const [bx, by] = this.toScreen(drag.end);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#4fa3ff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
      ctx.setLineDash([]);
      const w = Math.abs(drag.end[0] - drag.start[0]).toFixed(2);
      const h = Math.abs(drag.end[1] - drag.start[1]).toFixed(2);
      ctx.fillStyle = '#4fa3ff';
      ctx.font = '11px system-ui';
      if (this.ui.tool === 'stairs' || this.ui.tool === 'ramp') {
        const [dx, dy] = { e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1] }[dragDirection([...drag.start, ...drag.end])];
        const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
        const reach = 0.35 * Math.abs(dx ? bx - ax : by - ay);
        this.drawArrow([mx - dx * reach, my - dy * reach], [mx + dx * reach, my + dy * reach], '#4fa3ff');
      }
      ctx.fillText(`${w} x ${h} m`, Math.max(ax, bx) + 6, Math.max(ay, by) + 12);
    }
    if (this.ui.tool === 'poly' && this.poly.length) {
      ctx.strokeStyle = '#4fa3ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      this.poly.forEach((p, k) => {
        const [x, y] = this.toScreen(p);
        if (k === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      if (this.hover) {
        ctx.lineTo(...this.toScreen(this.hover));
      }
      ctx.stroke();
      ctx.fillStyle = '#4fa3ff';
      for (const p of this.poly) {
        const [x, y] = this.toScreen(p);
        ctx.fillRect(x - 3, y - 3, 6, 6);
      }
    }
  }
}

// The way a drag ran along its longer axis: 'n' (-z), 's', 'e' or 'w'
function dragDirection([x0, z0, x1, z1]) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'e' : 'w') : dz < 0 ? 'n' : 's';
}

const normRect = ([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
