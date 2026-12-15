// Level 6: the command deck. Off the transit lift into the command corridor, the armory and the
// briefing room either side. Past the briefing room, a round observation lounge looks out on
// space; south of the armory, an octagonal war room, and from it a curved officers' corridor
// round and north to the captain's ready room. The bridge opens off both the corridor and the
// ready room: consoles down both sides, windows across its front onto open space, and the helm, a
// low platform in the middle. Clear the deck and take the helm to win.
const { shipLevel, octagon, roundRoom, curvedHall } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area } = lib;
  const lift = { wall: 'liftWall', floorTex: 'pad', ceilingTex: 'lightCeil', tile: [1.3, 2.8] };
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceil' };

  room('transit lift', [0, 0, 2, 2.6], { floor: 0, ceiling: 2.8, ...lift });
  room('lift door', [0.2, -0.4, 1.8, 0], { floor: 0, ceiling: 2.5, ...door });
  room('command corridor', [-0.6, -8, 2.6, -0.4], {
    floor: 0, ceiling: 3.2, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3.2],
    deco: [
      { side: 'w', from: -7.4, to: -6.8, tex: 'blue', h: 3.2 },
      { side: 'e', from: -7.4, to: -6.8, tex: 'blue', h: 3.2 }
    ]
  });

  // the armory, west
  room('armory door', [-1, -5, -0.6, -3.4], { floor: 0, ceiling: 2.6, ...door });
  area('armory', [-7, -7, -1, -1.4], {
    floor: 0, ceiling: 3, wall: 'trim', floorTex: 'grate', ceilingTex: 'ceil', tile: [2, 3],
    blocks: [
      { name: 'weapon rack', rect: [-7, -6.6, -6.2, -1.8], top: 2.2, wall: 'rack', w: 1.2, topTex: 'consoleTop' },
      { name: 'ammo crates', rect: [-2.6, -7, -1, -5.8], top: 1.2, wall: 'crate', topTex: 'consoleTop' }
    ],
    deco: [{ side: 'n', from: -6.2, to: -4.2, tex: 'locker', h: 3 }]
  });

  // the briefing room, east
  room('briefing door', [2.6, -5, 3, -3.4], { floor: 0, ceiling: 2.6, ...door });
  area('briefing room', [3, -7, 8.5, -1.4], {
    floor: 0, ceiling: 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3],
    blocks: [
      { name: 'briefing desk', rect: [7.3, -5.4, 8.5, -3], top: 0.9, wall: 'trim', w: 1.2, topTex: 'consoleTop' }
    ],
    deco: [
      { side: 'n', from: 4, to: 6, tex: 'screen', h: 3 },
      { side: 'e', from: -7, to: -5.4, tex: 'targ', h: 3 }
    ]
  });

  // the observation lounge, twelve-sided, east of the briefing room: a window onto space
  room('lounge door', [8.5, -3, 8.9, -1.4], { floor: 0, ceiling: 2.6, ...door });
  roundRoom(lib, 'observation lounge', 13.3, -2.2, 4.4, 12, {
    floor: 0, ceiling: 4, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 4],
    sides: { e: { openingBottom: 0.8, openingTop: 3.4, glassTexture: 'glass' }, n: { tex: 'screen' }, s: { tex: 'blue' } }
  });
  room('space east', [17.7, -18, 40, 20], { floor: -20, ceiling: 20, sky: true, space: true });

  // the war room, an octagon south of the armory
  room('war room door', [-4.8, -1.4, -3.2, -1], { floor: 0, ceiling: 2.6, ...door });
  octagon(lib, 'war room', [-8.4, -1, -0.4, 7], 2.4, {
    floor: 0, ceiling: 3.5, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3.5],
    sides: { ne: { tex: 'screen' }, nw: { tex: 'screen' }, e: { tex: 'targ' }, s: { tex: 'console' }, se: { tex: 'blue' }, sw: { tex: 'blue' } }
  });
  // the officers' corridor: west out of the war room, round a curve and north to the ready room
  room('officers door', [-8.8, 2.2, -8.4, 3.8], { floor: 0, ceiling: 2.6, ...door });
  const officers = { floor: 0, ceiling: 2.8, wall: 'trim', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [2, 2.8] };
  curvedHall(lib, 'officers bend', -8.8, -2, 4, 6, 90, 180, 4, officers);
  room('officers corridor', [-14.8, -8.2, -12.8, -2], {
    ...officers,
    deco: [{ side: 'e', from: -6, to: -5.4, tex: 'blue', h: 2.8 }]
  });
  // the captain's ready room, its door onto the bridge's west side
  area('ready room', [-14.8, -12.6, -6.4, -8.2], {
    floor: 0, ceiling: 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'ceil', tile: [2, 3],
    blocks: [
      { name: 'chart table', rect: [-9, -12.6, -6.4, -11.8], top: 0.9, wall: 'trim', w: 1.2, topTex: 'consoleTop' }
    ],
    deco: [
      { side: 'n', from: -14, to: -12, tex: 'locker', h: 3 },
      { side: 'w', from: -12.6, to: -11, tex: 'targ', h: 3 }
    ]
  });
  room('ready room door', [-6.4, -11.2, -6, -9.6], { floor: 0, ceiling: 2.6, ...door });

  // the bridge, windows across its front onto space
  room('bridge door', [0, -8.4, 2, -8], { floor: 0, ceiling: 2.8, ...door });
  area('bridge', [-6, -19, 8, -8.4], {
    floor: 0, ceiling: 4.5, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2.25, 2.25],
    blocks: [
      { name: 'consoles west', rect: [-6, -16.4, -5.2, -11.4], top: 1, wall: 'console', w: 1.25, topTex: 'consoleTop' },
      { name: 'consoles east', rect: [7.2, -16.4, 8, -11.4], top: 1, wall: 'console', w: 1.25, topTex: 'consoleTop' },
      { name: 'helm', rect: [0, -14.4, 2, -12.4], top: 0.5, wall: 'trim', w: 1, topTex: 'grate' }
    ],
    deco: [
      { side: 'n', from: -4, to: 6, openingBottom: 1, openingTop: 3.8, glassTexture: 'glass' },
      // the wall either side of the windows
      { side: 'n', from: -6, to: -4, solid: true },
      { side: 'n', from: 6, to: 8, solid: true },
      { side: 's', from: -4, to: -3.4, tex: 'blue', h: 4.5 },
      { side: 's', from: 5.4, to: 6, tex: 'blue', h: 4.5 }
    ]
  });
  // open space past the windows (untextured, so the skybox shows)
  room('space north', [-30, -60, 32, -19], { floor: -20, ceiling: 20, sky: true, space: true });

  return shipLevel(lib, {
    title: 'COMMAND DECK',
    objective: 'Clear the command deck, then take the helm on the bridge',
    defaults: { wallTileWidth: 2.5, wallTileHeight: 2.5, floorTileSize: 2, ceilingTileSize: 2 },
    textures: {
      glass: 'glass',
      wall: 'tile328', trim: 'tile114', hazard: 'tile30', blue: 'light5', locker: 'tile151', rack: 'tile217',
      crate: 'bigdoor6', console: 'comp101', screen: 'comp100', targ: 'targcomp',
      floor: 'tile356', grate: 'tile105', ceil: 'tile167', lightCeil: 'lightile13', consoleTop: 'tile1510',
      liftWall: 'tile339', pad: 'teleport_light'
    },
    player: { x: 1, z: 1.6, heading: 0 },
    exit: 'helm',
    ambient: { color: '7080C0', intensity: 0.43 },
    lights: [
      { x: 13.3, y: 3.5, z: -2.2, radius: 8, color: '90A8FF', intensity: 1.2 },
      { x: -4.4, y: 3, z: 3, radius: 8, color: 'FF9050', intensity: 1.2 },
      { x: -12.4, y: 2.4, z: 1, radius: 6, color: '8CA8E0', intensity: 1.0 },
      { x: -10.6, y: 2.6, z: -10.4, radius: 7, color: 'FFD8A0', intensity: 1.2 },
      { x: 1, y: 2.8, z: -4, radius: 9, color: '90A8FF', intensity: 1.1 },
      { x: -4, y: 2.6, z: -4.2, radius: 8, color: 'FF9050', intensity: 1.1 },
      { x: 5.8, y: 2.6, z: -4.2, radius: 8, color: 'FFD8A0', intensity: 1.25 },
      { x: 1, y: 4, z: -13.4, radius: 13, color: '6080FF', intensity: 1.4 },
      { x: -4, y: 3.5, z: -18, radius: 7, color: 'FF3828', intensity: 1.25 },
      { x: 6, y: 3.5, z: -18, radius: 7, color: 'FF3828', intensity: 1.25 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: 6.5, z: -6.2 },
      { type: 'regen', x: -0.2, z: -6.5 },
      { type: 'key', color: 'yellow', x: -4, z: -2 },
      { type: 'ammo', x: -1.8, z: -5.2 },
      { type: 'health', x: 6, z: -2 },
      { type: 'health', x: -4.5, z: -17.5 },
      { type: 'ammo', x: 6.5, z: -17.5 },
      // boxes of one gun's ammo
      { type: 'ammo', weapon: 'machinegun', x: 1, z: -5 },
      { type: 'ammo', weapon: 'rifle', x: -4.5, z: -3 },
      { type: 'ammo', weapon: 'shotgun', x: 5, z: -2.5 },
      { type: 'health', x: 16, z: -5 },
      { type: 'ammo', weapon: 'machinegun', x: 11, z: 1.2 },
      { type: 'health', x: -1.6, z: 4.4 },
      { type: 'ammo', weapon: 'rifle', x: -6.8, z: 5.4 },
      { type: 'ammo', x: -13.8, z: -6 },
      { type: 'health', x: -13.8, z: -11.8 },
      { type: 'ammo', weapon: 'shotgun', x: -8, z: -9 }
    ],
    // the bridge's doors, from the corridor and the ready room, need the yellow keycard, from the armory
    doors: [{ room: 'bridge door', key: 'yellow' }, { room: 'ready room door', key: 'yellow' }],
    drones: [
      { x: 1, y: 2, z: -5, type: 'rammer' },
      { x: -4.5, y: 2.2, z: -3 },
      { x: -3, y: 2.2, z: -5.5, type: 'rammer' },
      { x: 5, y: 2.2, z: -2.5 },
      { x: 6, y: 2.2, z: -6 },
      { x: -3.5, y: 2.8, z: -10 },
      { x: 5.5, y: 2.8, z: -10 },
      { x: -3, y: 0.75, z: -14, type: 'heavy' },
      { x: 5, y: 0.75, z: -14, type: 'heavy' },
      { x: -2, y: 2.4, z: -17.8 },
      { x: 4, y: 2.4, z: -17.8 },
      { x: 12, y: 2.6, z: -4.6 },
      { x: 15, y: 2.6, z: 0.4 },
      { x: 13.3, y: 1.6, z: -2.2, type: 'rammer' },
      { x: -5.6, y: 2.4, z: 4.6 },
      { x: -2.6, y: 0.75, z: 2.4, type: 'heavy' },
      { x: -12.6, y: 1.6, z: 1.8, type: 'rammer' },
      { x: -13.8, y: 2, z: -6.6 },
      { x: -9, y: 0.75, z: -9.6, type: 'heavy' }
    ],
    tour: [
      [1, 1.6, 0, 0], [1, -4.2, 0, 3], [1, -4.2, -90, 1.5], [5.5, -4.2, -90, 2], [5.5, -4.2, 0, 1.5],
      [7, -2.2, -90, 1.5], [13.3, -2.2, -90, 3], [13.3, -2.2, 0, 1.5], [13.3, -2.2, 180, 1.5], [13.3, -2.2, 90, 1.5],
      [7, -2.2, 90, 3], [5.5, -4.2, 90, 1.5], [1, -4.2, 90, 2], [-4, -4.2, 90, 2], [-4, -4.2, 180, 1.5],
      [-4, 3, 180, 3], [-4, 3, 90, 1.5], [-9.6, 3, 90, 2.5], [-12.3, 1.5, 45, 1.5], [-13.8, -2, 0, 1.5],
      [-13.8, -10.4, 0, 3], [-13.8, -10.4, -90, 1.5], [-3.5, -10.4, -90, 4], [-3.5, -10.4, 0, 1],
      [-3.5, -17.5, 0, 2.5], [-3.5, -17.5, -60, 1.5],
      [5.5, -17.5, -90, 3.5], [5.5, -11, 180, 2.5], [1, -10.5, 90, 2], [1, -13.4, 0, 1.5], [1, -13.4, 180, 2]
    ]
  });
};
