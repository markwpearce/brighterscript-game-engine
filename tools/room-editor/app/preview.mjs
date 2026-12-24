// The 3D preview: the level's rooms as walls.mjs builds them, in WebGL2. Orbit (drag, wheel,
// right-drag pans) or walk (Tab: WASD / arrows, drag to look). Faces show from inside their room
// only, so an orbit sees into the rooms. A click selects a room, or a selected room's wall.

import { buildPieces, pickPiece } from './walls.mjs';
import { outlineOf, insideConvex, boundsOf, planesOf } from './geometry.mjs';
import { allPoints } from './ops.mjs';
import { textureUrl } from './paths.mjs';
import { itemsOf } from './selection.mjs';

const VERTEX = `#version 300 es
in vec3 position;
in vec2 uv;
in vec3 normal;
uniform mat4 viewProjection;
out vec2 vUv;
uniform vec3 eye;
out float vShade;
out float vFacing;
void main() {
  vUv = uv;
  vFacing = dot(normal, eye - position);
  vec3 light = normalize(vec3(0.35, 0.8, 0.5));
  vShade = 0.55 + 0.45 * abs(dot(normal, light));
  gl_Position = viewProjection * vec4(position, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vUv;
in float vShade;
in float vFacing;
uniform sampler2D image;
uniform float highlight;
out vec4 colour;
void main() {
  if (vFacing <= 0.0) {
    discard;
  }
  if (highlight > 0.0) {
    colour = vec4(0.31, 0.64, 1.0, highlight);
    return;
  }
  vec4 c = texture(image, vUv);
  colour = vec4(c.rgb * vShade, 1.0);
}`;

const EYE = 1.6;
const FOV = 1.0;
const CLICK_PX = 4;

export class Preview {
  constructor(canvas, doc, levelUrl) {
    this.canvas = canvas;
    this.doc = doc;
    this.levelUrl = levelUrl;
    this.gl = canvas.getContext('webgl2', { antialias: true });
    this.textures = new Map();
    this.meshes = [];
    this.keys = new Set();
    this.walking = false;
    this.orbit = { yaw: 0.7, pitch: 0.7, distance: 20, target: [0, 1, 0] };
    this.walker = { x: 0, z: 0, yaw: 0, pitch: 0 };
    this.framed = false;
    // called with ({room, edge, surface, distance} or null, the mouse event) when the preview is clicked
    this.onPick = () => {};
    // off while painting, to show the textures as they are
    this.tintSelection = true;
    if (!this.gl) {
      canvas.replaceWith(Object.assign(document.createElement('div'), { textContent: 'WebGL2 is not available here, so there is no 3D preview.', className: 'note' }));
      return;
    }
    this.setupGl();
    new ResizeObserver(() => this.requestDraw()).observe(canvas);
    this.bindInput();
    this.rebuild();
  }

  setupGl() {
    const gl = this.gl;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
      }
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    this.program = program;
    this.locations = {
      position: gl.getAttribLocation(program, 'position'),
      uv: gl.getAttribLocation(program, 'uv'),
      normal: gl.getAttribLocation(program, 'normal'),
      viewProjection: gl.getUniformLocation(program, 'viewProjection'),
      eye: gl.getUniformLocation(program, 'eye'),
      highlight: gl.getUniformLocation(program, 'highlight')
    };
    gl.enable(gl.DEPTH_TEST);
    // the highlight redraws faces at their own depth
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.checker = this.makeChecker();
  }

  makeChecker() {
    const gl = this.gl;
    const size = 8;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = (x < size / 2) !== (y < size / 2) ? 150 : 110;
        pixels.set([v, v, v, 255], (y * size + x) * 4);
      }
    }
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return texture;
  }

  // The texture for a level texture name (a checker until, or unless, its image loads)
  textureFor(name) {
    const url = textureUrl(this.doc.data, name, this.levelUrl);
    if (!url) {
      return this.checker;
    }
    if (!this.textures.has(url)) {
      const entry = { texture: this.checker };
      this.textures.set(url, entry);
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        const gl = this.gl;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        entry.texture = texture;
        this.requestDraw();
      };
      image.src = url;
    }
    return this.textures.get(url).texture;
  }

  // Rebuilds the meshes from the level (call after edits; cheap for editor-sized levels)
  rebuild() {
    if (!this.gl) {
      return;
    }
    const gl = this.gl;
    for (const mesh of this.meshes) {
      gl.deleteVertexArray(mesh.vao);
      mesh.buffers.forEach((b) => gl.deleteBuffer(b));
    }
    const { meshes } = buildPieces(this.doc.data);
    this.pieces = meshes;
    this.meshes = [...meshes, this.selectedPieces(meshes)].filter((m) => m.positions.length).map((m) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buffers = [
        [this.locations.position, m.positions, 3],
        [this.locations.uv, m.uvs, 2],
        [this.locations.normal, m.normals, 3]
      ].map(([location, values, size]) => {
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
        return buffer;
      });
      gl.bindVertexArray(null);
      return { vao, buffers, count: m.positions.length / 3, texture: m.texture, highlight: !!m.highlight };
    });
    if (!this.framed) {
      this.frame();
    }
    this.requestDraw();
  }

  // The faces of the selected rooms and edges, to draw tinted over the rest
  selectedPieces(meshes) {
    const items = this.tintSelection ? itemsOf(this.doc.selection).filter((i) => i.kind !== 'object') : [];
    const out = { highlight: true, positions: [], uvs: [], normals: [] };
    for (const m of items.length ? meshes : []) {
      m.owners.forEach((owner, k) => {
        if (items.some((i) => i.room === owner.room && (i.kind === 'room' || i.edge === owner.edge))) {
          out.positions.push(...m.positions.slice(k * 9, k * 9 + 9));
          out.uvs.push(...m.uvs.slice(k * 6, k * 6 + 6));
          out.normals.push(...m.normals.slice(k * 9, k * 9 + 9));
        }
      });
    }
    return out;
  }

  // Points the orbit at these points ([x, z], at height y), or the whole level
  frame(points = allPoints(this.doc.data), y = 0) {
    if (!points.length) {
      return;
    }
    const b = boundsOf(points);
    this.orbit.target = [(b.minX + b.maxX) / 2, y + 1, (b.minZ + b.maxZ) / 2];
    this.orbit.distance = Math.max(6, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) * 0.9);
    this.walker.x = this.orbit.target[0];
    this.walker.z = this.orbit.target[2];
    this.framed = true;
  }

  // The floor under (x, z) at or below `y`, else the lowest floor there, else 0
  floorAt(x, z, y = Infinity) {
    let best = -Infinity;
    let lowest = Infinity;
    for (const room of this.doc.data.rooms || []) {
      if (insideConvex(outlineOf(room), x, z)) {
        const floor = planesOf(room).floorAt(x, z);
        lowest = Math.min(lowest, floor);
        if (floor <= y + 0.6 && floor > best) {
          best = floor;
        }
      }
    }
    return best > -Infinity ? best : lowest < Infinity ? lowest : 0;
  }

  bindInput() {
    const canvas = this.canvas;
    let drag = null;
    canvas.addEventListener('mousedown', (e) => {
      canvas.focus();
      drag = { x: e.clientX, y: e.clientY, button: e.button, startX: e.clientX, startY: e.clientY, moved: false };
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (drag && !drag.moved && drag.button === 0) {
        this.onPick(this.pick(e.clientX, e.clientY), e);
      }
      drag = null;
    });
    window.addEventListener('mousemove', (e) => {
      if (!drag) {
        return;
      }
      if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < CLICK_PX) {
        return;
      }
      drag.moved = true;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (this.walking) {
        this.walker.yaw -= dx * 0.006;
        this.walker.pitch = Math.max(-1.3, Math.min(1.3, this.walker.pitch - dy * 0.006));
      } else if (drag.button === 2 || e.shiftKey) {
        const scale = this.orbit.distance * 0.0025;
        const cos = Math.cos(this.orbit.yaw);
        const sin = Math.sin(this.orbit.yaw);
        this.orbit.target[0] -= (dx * cos + dy * sin) * scale;
        this.orbit.target[2] -= (-dx * sin + dy * cos) * scale;
      } else {
        this.orbit.yaw -= dx * 0.008;
        this.orbit.pitch = Math.max(0.05, Math.min(1.5, this.orbit.pitch + dy * 0.008));
      }
      this.requestDraw();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.walking) {
        this.orbit.distance = Math.max(1, Math.min(500, this.orbit.distance * Math.exp(e.deltaY * 0.0015)));
        this.requestDraw();
      }
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        this.walking = !this.walking;
        if (this.walking) {
          this.walker.x = this.orbit.target[0];
          this.walker.z = this.orbit.target[2];
          this.walker.yaw = this.orbit.yaw + Math.PI;
          this.walker.pitch = 0;
        }
        this.requestDraw();
        return;
      }
      this.keys.add(e.key.toLowerCase());
      e.stopPropagation();
      this.requestDraw();
    });
    canvas.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('blur', () => this.keys.clear());
  }

  requestDraw() {
    if (!this.gl || this.pending) {
      return;
    }
    this.pending = true;
    requestAnimationFrame((time) => {
      this.pending = false;
      this.draw(time);
    });
  }

  draw(time) {
    const gl = this.gl;
    const dt = this.lastTime ? Math.min(0.1, (time - this.lastTime) / 1000) : 0;
    this.lastTime = time;
    if (this.walking && this.keys.size) {
      this.walk(dt);
    }
    const ratio = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.42, 0.55, 0.68, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program);
    const projection = perspective(FOV, width / height, 0.05, 2000);
    if (this.walking) {
      this.walkY = this.floorAt(this.walker.x, this.walker.z, this.walkY ?? Infinity);
    }
    const { eye, target } = this.camera();
    gl.uniformMatrix4fv(this.locations.viewProjection, false, multiply(projection, lookAt(eye, target, [0, 1, 0])));
    gl.uniform3fv(this.locations.eye, eye);
    gl.activeTexture(gl.TEXTURE0);
    for (const mesh of this.meshes) {
      if (mesh.highlight) {
        gl.enable(gl.BLEND);
      }
      gl.uniform1f(this.locations.highlight, mesh.highlight ? 0.3 : 0);
      gl.bindTexture(gl.TEXTURE_2D, mesh.highlight ? this.checker : this.textureFor(mesh.texture));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    if (this.walking && this.keys.size) {
      this.requestDraw();
    } else {
      this.lastTime = 0;
    }
  }

  // Where the view is from and looks to
  camera() {
    if (this.walking) {
      const w = this.walker;
      const y = (this.walkY ?? this.floorAt(w.x, w.z)) + EYE;
      return {
        eye: [w.x, y, w.z],
        target: [w.x - Math.sin(w.yaw) * Math.cos(w.pitch), y + Math.sin(w.pitch), w.z - Math.cos(w.yaw) * Math.cos(w.pitch)]
      };
    }
    const o = this.orbit;
    const target = o.target;
    return {
      eye: [target[0] + Math.sin(o.yaw) * Math.cos(o.pitch) * o.distance, target[1] + Math.sin(o.pitch) * o.distance, target[2] + Math.cos(o.yaw) * Math.cos(o.pitch) * o.distance],
      target
    };
  }

  // The room and edge drawn at a point of the page (see pickPiece()), or null
  pick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const { eye, target } = this.camera();
    const unit = (v) => v.map((c) => c / (Math.hypot(...v) || 1));
    const forward = unit([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
    const right = unit([-forward[2], 0, forward[0]]);
    const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
    const tan = Math.tan(FOV / 2);
    const sx = (((clientX - rect.left) / rect.width) * 2 - 1) * tan * (rect.width / rect.height);
    const sy = (1 - ((clientY - rect.top) / rect.height) * 2) * tan;
    return pickPiece(this.pieces || [], eye, forward.map((f, i) => f + right[i] * sx + up[i] * sy));
  }

  walk(dt) {
    const w = this.walker;
    const speed = (this.keys.has('shift') ? 8 : 4) * dt;
    const forward = (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0) - (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0);
    const strafe = (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0);
    const turn = (this.keys.has('arrowleft') ? 1 : 0) - (this.keys.has('arrowright') ? 1 : 0);
    w.yaw += turn * 2 * dt;
    w.x += (-Math.sin(w.yaw) * forward + Math.cos(w.yaw) * strafe) * speed;
    w.z += (-Math.cos(w.yaw) * forward - Math.sin(w.yaw) * strafe) * speed;
  }
}

function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}

function lookAt(eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return [
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1
  ];
}

// a * b, column-major 4x4
function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += a[k * 4 + row] * b[col * 4 + k];
      }
      out[col * 4 + row] = sum;
    }
  }
  return out;
}
