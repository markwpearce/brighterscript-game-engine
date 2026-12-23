// Tiled maps (.tmj, orthogonal) to the shapes buildFromShapes() takes. Each object layer is a
// storey: its properties that are room fields are defaults for its rooms, and the rest go into
// each room's properties; a group layer's offset and properties pass to the layers in it.
// Rectangles (rotated too) and polygons are rooms, named by the object's name, their custom
// properties room fields or room properties. A polyline lying along rooms' edges in its layer
// sets those edges' options. Points are objects: Class as type, y (metres) and room from custom
// properties, heading from the rotation. Map properties: unitsPerMetre, pixelsPerMetre (default
// the tile width), texture:<name> (the texture's image file), the level's defaults, and the rest
// as level properties. Metres are pixels / pixelsPerMetre; Tiled's y down the map is z.
// No Node APIs.

import { isObject, isNumber } from './validate.mjs';
import { liesAlong, TOLERANCE } from './shapes.mjs';

const ROOM_FIELDS = ['floor', 'ceiling', 'wallTexture', 'floorTexture', 'ceilingTexture', 'sky', 'slopeEdge', 'floorTo', 'ceilingTo', 'wallTileWidth', 'wallTileHeight', 'wallTextureFit'];
const DEFAULT_FIELDS = ['wallTexture', 'floorTexture', 'ceilingTexture', 'wallTileWidth', 'wallTileHeight'];
const EDGE_FIELDS = ['openingBottom', 'openingTop', 'wallTop', 'solid', 'wallTexture', 'glassTexture', 'wallTileWidth', 'wallTileHeight', 'wallTextureFit'];
const HEADROOM = 3;
const TEXTURE_PREFIX = 'texture:';

const propertyMap = (list) => Object.fromEntries((Array.isArray(list) ? list : []).map((p) => [p.name, p.value]));

// The properties named in `fields`, and the rest.
function divide(properties, fields) {
  const named = {};
  const rest = {};
  for (const [key, value] of Object.entries(properties)) {
    (fields.includes(key) ? named : rest)[key] = value;
  }
  return [named, rest];
}

// The object layers, depth first, each with its offset and its properties over its groups'.
function* objectLayers(layers, ox, oy, inherited) {
  for (const layer of layers) {
    const x = ox + (layer.offsetx || 0);
    const y = oy + (layer.offsety || 0);
    const properties = { ...inherited, ...propertyMap(layer.properties) };
    if (layer.type === 'group') {
      yield* objectLayers(layer.layers || [], x, y, properties);
    } else if (layer.type === 'objectgroup') {
      yield { name: layer.name, objects: layer.objects || [], ox: x, oy: y, properties };
    }
  }
}

function checkHeights(fields, label) {
  for (const name of ['floor', 'ceiling']) {
    if (fields[name] !== undefined && !isNumber(fields[name])) {
      throw new Error(`${label}: ${name} must be a number`);
    }
  }
}

function pointObject(obj, properties, [x, z], floor, angle, label) {
  const type = obj.type || obj.class;
  if (!type) {
    throw new Error(`${label}: a point needs a Class (its object type)`);
  }
  const { y, heading, room, ...rest } = properties;
  const out = { type };
  if (obj.name) {
    out.name = obj.name;
  }
  out.x = x;
  out.y = y ?? floor;
  out.z = z;
  if (heading !== undefined) {
    out.heading = heading;
  } else if (angle !== 0) {
    out.heading = ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  }
  if (room !== undefined) {
    out.room = room;
  }
  if (Object.keys(rest).length) {
    out.properties = rest;
  }
  return out;
}

export function importTiled(map, options = {}) {
  const texturePath = options.texturePath || ((p) => p);
  if (!isObject(map) || map.type !== 'map') {
    throw new Error("isn't a Tiled map (.tmj)");
  }
  if ((map.orientation || 'orthogonal') !== 'orthogonal') {
    throw new Error(`is ${map.orientation}: only orthogonal maps are imported`);
  }
  const mapProperties = propertyMap(map.properties);
  const ppm = mapProperties.pixelsPerMetre ?? map.tilewidth;
  if (!(isNumber(ppm) && ppm > 0)) {
    throw new Error('pixelsPerMetre (or the tile width) must be a number above 0');
  }
  const warnings = [];
  const level = { textures: {}, defaults: {}, properties: {}, shapes: [], objects: [], editor: { storeys: [] } };
  for (const [name, value] of Object.entries(mapProperties)) {
    if (name === 'unitsPerMetre') {
      level.unitsPerMetre = value;
    } else if (name.startsWith(TEXTURE_PREFIX)) {
      if (typeof value !== 'string') {
        throw new Error(`map property ${name} must be a file path`);
      }
      level.textures[name.slice(TEXTURE_PREFIX.length)] = texturePath(value);
    } else if (DEFAULT_FIELDS.includes(name)) {
      level.defaults[name] = value;
    } else if (name !== 'pixelsPerMetre') {
      level.properties[name] = value;
    }
  }
  const lines = [];
  for (const layer of objectLayers(map.layers || [], 0, 0, {})) {
    const [layerFields, layerProperties] = divide(layer.properties, ROOM_FIELDS);
    checkHeights(layerFields, `layer ${layer.name}`);
    const layerFloor = layerFields.floor ?? 0;
    const layerShapes = [];
    for (const obj of layer.objects) {
      const label = `object ${obj.id}${obj.name ? ` (${obj.name})` : ''}`;
      const kind = obj.template !== undefined ? 'template objects' : obj.ellipse ? 'ellipses' : obj.text ? 'text objects' : obj.gid !== undefined ? 'tile objects' : null;
      if (kind) {
        warnings.push(`${label}: ${kind} aren't imported`);
        continue;
      }
      const angle = ((obj.rotation || 0) * Math.PI) / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Tiled turns an object clockwise (y down) about its x, y
      const toMetres = (dx, dy) => [(layer.ox + obj.x + dx * cos - dy * sin) / ppm, (layer.oy + obj.y + dx * sin + dy * cos) / ppm];
      const properties = propertyMap(obj.properties);
      if (obj.point) {
        level.objects.push(pointObject(obj, properties, toMetres(0, 0), layerFloor, angle, label));
        continue;
      }
      if (obj.polyline) {
        lines.push({ label, layerShapes, points: obj.polyline.map((p) => toMetres(p.x, p.y)), properties });
        continue;
      }
      const points = obj.polygon
        ? obj.polygon.map((p) => toMetres(p.x, p.y))
        : [[0, 0], [obj.width, 0], [obj.width, obj.height], [0, obj.height]].map(([dx, dy]) => toMetres(dx, dy));
      const [fields, roomProperties] = divide(properties, ROOM_FIELDS);
      checkHeights(fields, label);
      const { floor: ownFloor, ceiling, ...rest } = { ...layerFields, ...fields };
      const floor = ownFloor ?? 0;
      const room = { floor, ceiling: ceiling ?? floor + HEADROOM, ...rest };
      const allProperties = { ...layerProperties, ...roomProperties };
      if (Object.keys(allProperties).length) {
        room.properties = allProperties;
      }
      const shape = { name: obj.name || `room ${obj.id}`, outline: points, room, edges: [] };
      level.shapes.push(shape);
      layerShapes.push(shape);
    }
    // a layer of only points or polylines isn't a storey
    if (layerShapes.length) {
      level.editor.storeys.push({ name: layer.name, floor: layerFloor });
    }
  }
  for (const line of lines) {
    const [edgeOptions, others] = divide(line.properties, EDGE_FIELDS);
    for (const name of Object.keys(others)) {
      warnings.push(`${line.label}: ${name} isn't an edge option`);
    }
    for (let i = 0; i < line.points.length - 1; i++) {
      const a = line.points[i];
      const b = line.points[i + 1];
      // a repeated point overlaps no edge
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= TOLERANCE) {
        continue;
      }
      const along = line.layerShapes.filter((s) => liesAlong(a, b, s.outline));
      if (along.length === 0) {
        throw new Error(`${line.label}: segment ${i} doesn't lie along a room's edge in its layer`);
      }
      for (const s of along) {
        s.edges.push({ a, b, options: edgeOptions });
      }
    }
  }
  return { level, warnings };
}
