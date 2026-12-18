// Level 7: Central Processing, the Meridian's data-centre section, jettisoned by ARCHON and drifting
// free. You start on its docking pad beside your starfighter, open to space behind a railing. The
// bay door leads down a corridor to the server hall (rows of racks either side of an aisle), the
// cooling plant west of it (a regen station) and the data vault east (the red keycard). The red
// door south opens on the processing core, a tall chamber with ARCHON on its far wall, its eye in
// a web of cables, building drones from the fabricators either side. Destroy it, then get back to
// the pad before the section blows.
const { shipLevel } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area } = lib;
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceil' };

  // outside: the pad, behind a railing (a sill 1 m up) onto the space rooms
  room('docking pad', [-10, -14, 10, 0], {
    floor: 0, ceiling: 10, sky: true, wall: 'hull', floorTex: 'pad', tile: [2.5, 2.5],
    sides: { e: { openingBottom: 1 }, n: { openingBottom: 1 }, w: { openingBottom: 1 } },
    deco: [
      { side: 's', from: -5.5, to: -5, tex: 'strip', h: 10 },
      { side: 's', from: 5, to: 5.5, tex: 'strip', h: 10 }
    ]
  });
  room('space north', [-10, -60, 10, -14], { floor: -20, ceiling: 20, sky: true, space: true });
  room('space east', [10, -14, 46, 0], { floor: -20, ceiling: 20, sky: true, space: true });
  room('space west', [-46, -14, -10, 0], { floor: -20, ceiling: 20, sky: true, space: true });

  room('bay door', [-2, 0, 2, 0.5], { floor: 0, ceiling: 3.5, ...door });
  room('access corridor', [-2, 0.5, 2, 7.6], {
    floor: 0, ceiling: 3.2, wall: 'trim', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [2, 3.2],
    deco: [
      { side: 'w', from: 3, to: 3.6, tex: 'blue', h: 3.2 },
      { side: 'e', from: 3, to: 3.6, tex: 'blue', h: 3.2 }
    ]
  });
  room('hall door', [-1.2, 7.6, 1.2, 8], { floor: 0, ceiling: 2.6, ...door });

  // the server hall: racks in rows either side of the middle aisle
  area('server hall', [-10, 8, 10, 22], {
    floor: 0, ceiling: 4, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 4],
    blocks: [
      { name: 'racks nw', rect: [-8.5, 11, -3, 11.8], top: 2.4, wall: 'rack', w: 1.2, topTex: 'consoleTop' },
      { name: 'racks ne', rect: [3, 11, 8.5, 11.8], top: 2.4, wall: 'rack', w: 1.2, topTex: 'consoleTop' },
      { name: 'racks w', rect: [-8.5, 14.8, -3, 15.6], top: 2.4, wall: 'rack', w: 1.2, topTex: 'consoleTop' },
      { name: 'racks e', rect: [3, 14.8, 8.5, 15.6], top: 2.4, wall: 'rack', w: 1.2, topTex: 'consoleTop' },
      { name: 'racks sw', rect: [-8.5, 18.6, -3, 19.4], top: 2.4, wall: 'rack', w: 1.2, topTex: 'consoleTop' },
      { name: 'racks se', rect: [3, 18.6, 8.5, 19.4], top: 2.4, wall: 'rack', w: 1.2, topTex: 'consoleTop' }
    ],
    deco: [
      { side: 'n', from: -8, to: -4, tex: 'screen', h: 4 },
      { side: 'n', from: 4, to: 8, tex: 'screen', h: 4 },
      { side: 's', from: -6, to: -3, tex: 'targ', h: 4 },
      { side: 's', from: 3, to: 6, tex: 'targ', h: 4 }
    ]
  });

  // the cooling plant, west: pipes and the regen station
  room('cooling door', [-10.4, 14.2, -10, 15.8], { floor: 0, ceiling: 2.6, ...door });
  area('cooling plant', [-18, 10, -10.4, 20], {
    floor: 0, ceiling: 5, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [2, 2.5],
    blocks: [
      { name: 'chiller', rect: [-16, 10, -12.4, 11.4], top: 2.2, wall: 'pump', w: 1.4, topTex: 'grate' }
    ],
    deco: [{ side: 'w', from: 13, to: 17, tex: 'blue', h: 5 }]
  });

  // the data vault, east: the red keycard
  room('vault door', [10, 14.2, 10.4, 15.8], { floor: 0, ceiling: 2.6, ...door });
  area('data vault', [10.4, 10, 18, 20], {
    floor: 0, ceiling: 3.5, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3.5],
    blocks: [
      { name: 'archive', rect: [16.8, 11, 18, 17], top: 2.6, wall: 'rack', w: 1.2, topTex: 'consoleTop' }
    ],
    deco: [{ side: 's', from: 12, to: 15, tex: 'screen', h: 3.5 }]
  });

  // the red door south, and the passage to the core
  room('core door', [-1.5, 22, 1.5, 22.4], { floor: 0, ceiling: 3, ...door });
  room('core passage', [-1.5, 22.4, 1.5, 27], {
    floor: 0, ceiling: 3.2, wall: 'trim', floorTex: 'grate', ceilingTex: 'ceil', tile: [2, 3.2],
    deco: [{ side: 'w', from: 24, to: 25, tex: 'red', h: 3.2 }, { side: 'e', from: 24, to: 25, tex: 'red', h: 3.2 }]
  });

  // the processing core: ARCHON on the south wall, low consoles for cover
  area('processing core', [-10, 27, 10, 45], {
    floor: 0, ceiling: 10, wall: 'core', floorTex: 'grate', ceilingTex: 'ceil', tile: [2.5, 2.5],
    blocks: [
      { name: 'console nw', rect: [-6.5, 32, -4, 33], top: 1.2, wall: 'console', w: 1.25, topTex: 'consoleTop' },
      { name: 'console ne', rect: [4, 32, 6.5, 33], top: 1.2, wall: 'console', w: 1.25, topTex: 'consoleTop' },
      { name: 'console sw', rect: [-8, 37.5, -5.5, 38.5], top: 1.2, wall: 'console', w: 1.25, topTex: 'consoleTop' },
      { name: 'console se', rect: [5.5, 37.5, 8, 38.5], top: 1.2, wall: 'console', w: 1.25, topTex: 'consoleTop' }
    ],
    deco: [
      { side: 'n', from: -9, to: -3, tex: 'screen', h: 4 },
      { side: 'n', from: 3, to: 9, tex: 'screen', h: 4 },
      // the fabricators either side of ARCHON
      { side: 's', from: -6, to: -3, tex: 'fab', h: 6 },
      { side: 's', from: 3, to: 6, tex: 'fab', h: 6 }
    ]
  });

  return shipLevel(lib, {
    title: 'CENTRAL PROCESSING',
    objective: 'Find ARCHON and destroy it, then get back to your ship',
    defaults: { wallTileWidth: 2.5, wallTileHeight: 2.5, floorTileSize: 2, ceilingTileSize: 2 },
    textures: {
      hull: 'tile319', wall: 'tile328', trim: 'tile114', hazard: 'tile30', strip: 'lightstripe2',
      blue: 'light5', red: 'light7', rack: 'comp101', screen: 'comp100', targ: 'targcomp',
      console: 'targcomp', pipes: 'tile505', pump: 'tile504', core: 'tile210', fab: 'bigdoor22',
      floor: 'tile356', grate: 'tile105', pad: 'tile138', ceil: 'tile167', lightCeil: 'lightile13',
      consoleTop: 'tile1510'
    },
    // your starfighter on the pad, nose out to space: back on the pad once ARCHON is down wins
    props: [{ model: 'starfighter', x: 0, z: -8, yaw: 0, lift: 0.4 }],
    player: { x: 4, z: -2.5, heading: 20 },
    exit: 'docking pad',
    boss: { x: 0, y: 4.5, z: 44.3, spawns: [[-4.5, 4, 43], [4.5, 4, 43]] },
    ambient: { color: '7080B0', intensity: 0.4 },
    lights: [
      { x: 0, y: 6, z: -7, radius: 14, color: 'C0D0FF', intensity: 0.8 },
      { x: 0, y: 2.6, z: 4, radius: 6, color: '90A8FF', intensity: 1.1 },
      { x: -5, y: 3.4, z: 15, radius: 9, color: '90A8FF', intensity: 1.2 },
      { x: 5, y: 3.4, z: 15, radius: 9, color: '90A8FF', intensity: 1.2 },
      { x: -14, y: 4, z: 15, radius: 8, color: '80FFD0', intensity: 1.1 },
      { x: 14, y: 3, z: 15, radius: 8, color: 'FFD8A0', intensity: 1.1 },
      { x: 0, y: 2.8, z: 25, radius: 5, color: 'FF3828', intensity: 1.2 },
      { x: 0, y: 6, z: 41, radius: 14, color: 'FF2818', intensity: 1.6 },
      { x: 0, y: 6, z: 31, radius: 10, color: 'FF6050', intensity: 0.9 }
    ],
    pickups: [
      { type: 'log', x: 13, z: 18.5 },
      { type: 'key', color: 'red', x: 15.5, z: 11.5 },
      { type: 'regen', x: -17.4, z: 15 },
      { type: 'health', x: -12, z: 18.5 },
      { type: 'ammo', x: 0, z: 6.5 },
      { type: 'ammo', weapon: 'shotgun', x: -5.5, z: 13.3 },
      { type: 'ammo', weapon: 'rifle', x: 5.5, z: 17.2 },
      { type: 'ammo', weapon: 'machinegun', x: 12, z: 11.5 },
      // the core: supplies in its corners for the fight
      { type: 'health', x: -9, z: 28.2 },
      { type: 'health', x: 9, z: 28.2 },
      { type: 'ammo', x: -9, z: 35 },
      { type: 'ammo', x: 9, z: 35 },
      { type: 'ammo', weapon: 'machinegun', x: -7, z: 41 },
      { type: 'ammo', weapon: 'rifle', x: 7, z: 41 },
      { type: 'ammo', weapon: 'shotgun', x: 0, z: 29 }
    ],
    doors: [{ room: 'core door', key: 'red' }],
    drones: [
      { x: 0, y: 2, z: 5 },
      { x: -6, y: 3, z: 13 },
      { x: 6, y: 3, z: 13 },
      { x: 0, y: 2.6, z: 17, type: 'rammer' },
      { x: -6, y: 3, z: 21 },
      { x: 6, y: 3, z: 21 },
      { x: 0, y: 0.75, z: 20, type: 'heavy' },
      { x: -14, y: 2.6, z: 17 },
      { x: -14, y: 1.6, z: 13, type: 'rammer' },
      { x: 13, y: 2.2, z: 13 },
      { x: 14, y: 2.2, z: 18 }
    ],
    tour: [
      [4, -2.5, 20, 0], [0, -2, 180, 2], [0, 6, 180, 2.5], [0, 13.4, 180, 2], [0, 13.4, 90, 1.5],
      [-14, 15, 90, 3], [-14, 15, -90, 1.5], [14, 15, -90, 5], [14, 15, 90, 1.5], [0, 17, 90, 3],
      [0, 17, 180, 1.5], [0, 30, 180, 3.5], [0, 30, 0, 2], [0, 6, 0, 5], [0, -2, 0, 2]
    ]
  });
};
