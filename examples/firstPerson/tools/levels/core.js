// Level 7: Central Processing, the Meridian's data-centre section, jettisoned by ARCHON and drifting
// free. You start on its docking pad beside your starfighter, open to space behind a railing. The
// bay door leads down a corridor to the server hall (rows of racks either side of an aisle), the
// hub. Three wings off it, each harder than the last: east down a corridor to the data vault (the
// red keycard); west through the red door to the cooling plant (a regen station), the pump room
// and down a ramp to the backup array (blue); east again through the blue door to the relay room, the switching
// room and up a ramp to the fabrication floor (yellow). The yellow door south opens on the processing core, a
// tall chamber with ARCHON on its far wall, its eye in a web of cables, building drones from the
// fabricators either side. Destroy it, then get back to the pad before the section blows: the
// way back from the core is the hall and the bay corridor, as short as ever.
const { shipLevel, roundRoom, curvedHall } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, ramp } = lib;
  const arrayFloor = -1.5;
  const fabFloor = 1.5;
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceil' };
  const hall = { floor: 0, ceiling: 3, wall: 'trim', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [2, 3] };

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

  // east: a corridor bending north to the data vault (the red keycard)
  room('vault door', [10, 14.2, 10.4, 15.8], { floor: 0, ceiling: 2.6, ...door });
  room('vault corridor', [10.4, 13.8, 18, 16.2], hall);
  room('vault bend', [18, 5.8, 20.4, 16.2], {
    ...hall,
    deco: [{ side: 'e', from: 11, to: 11.6, tex: 'blue', h: 3 }]
  });
  room('vault hatch', [20.4, 6.2, 20.8, 7.8], { floor: 0, ceiling: 2.6, ...door });
  area('data vault', [20.8, 2, 28.4, 12], {
    floor: 0, ceiling: 3.5, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3.5],
    blocks: [
      { name: 'archive', rect: [27.2, 3, 28.4, 9], top: 2.6, wall: 'rack', w: 1.2, topTex: 'consoleTop' }
    ],
    deco: [{ side: 's', from: 22.4, to: 25.4, tex: 'screen', h: 3.5 }]
  });

  // west, behind the red door: a duct bending north to the cooling plant (pipes and the regen station)
  room('cooling door', [-10.4, 14.2, -10, 15.8], { floor: 0, ceiling: 2.6, ...door });
  room('coolant duct', [-18, 13.8, -10.4, 16.2], { ...hall, wall: 'pipes', ceilingTex: 'ceil' });
  room('coolant bend', [-20.4, 5.8, -18, 16.2], { ...hall, wall: 'pipes', ceilingTex: 'ceil' });
  room('plant hatch', [-20.8, 6.2, -20.4, 7.8], { floor: 0, ceiling: 2.6, ...door });
  area('cooling plant', [-28.4, 2, -20.8, 12], {
    floor: 0, ceiling: 5, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [2, 2.5],
    blocks: [
      { name: 'chiller', rect: [-26.4, 2, -22.8, 3.4], top: 2.2, wall: 'pump', w: 1.4, topTex: 'grate' }
    ],
    deco: [{ side: 'w', from: 5, to: 9, tex: 'blue', h: 5 }]
  });
  // the pipe run curving south-west from the plant to the pump room
  curvedHall(lib, 'pipe run', -35, 12, 7.4, 9.8, 0, 90, 4, { ...hall, wall: 'pipes', ceilingTex: 'ceil' });
  room('pump room', [-44, 15, -35, 25], {
    floor: 0, ceiling: 4.5, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [2, 2.5],
    deco: [
      { side: 'w', from: 16, to: 19, tex: 'pump', h: 4.5 },
      { side: 'w', from: 21, to: 24, tex: 'pump', h: 4.5 },
      { side: 'n', from: -42, to: -38, tex: 'blue', h: 4.5 }
    ]
  });
  // a ramp down south from the pump room, then east to the backup array (the blue keycard)
  ramp('array ramp', [-41, 25, -38.6, 31], 'n', arrayFloor, 0, { ...hall, ceiling: arrayFloor + 3 });
  room('array corridor', [-41, 31, -30, 33.4], {
    ...hall, floor: arrayFloor, ceiling: arrayFloor + 3,
    deco: [{ side: 's', from: -36, to: -35.4, tex: 'blue', h: 3 }]
  });
  room('backup array', [-30, 27, -20, 37], {
    floor: arrayFloor, ceiling: arrayFloor + 4, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 4],
    deco: [
      { side: 'n', from: -29, to: -21, tex: 'rack', h: 2.4 },
      { side: 's', from: -29, to: -21, tex: 'rack', h: 2.4 },
      { side: 'e', from: 29, to: 35, tex: 'screen', h: 4 }
    ]
  });

  // east again, behind the blue door: a corridor bending south to the relay room
  room('relay door', [10, 19.8, 10.4, 21.4], { floor: 0, ceiling: 2.6, ...door });
  room('relay corridor', [10.4, 19.4, 19, 21.8], hall);
  room('relay bend', [19, 19.4, 21.4, 27], hall);
  room('relay room', [16, 27, 25, 35], {
    floor: 0, ceiling: 3.5, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3.5],
    deco: [
      { side: 's', from: 17, to: 24, tex: 'screen', h: 3.5 },
      { side: 'w', from: 28, to: 34, tex: 'rack', h: 2.4 }
    ]
  });
  // east and south to the switching room, eight-sided
  room('switch corridor', [25, 30, 32, 32.4], hall);
  room('switch bend', [32, 30, 34.4, 38], {
    ...hall,
    deco: [{ side: 'e', from: 34, to: 34.6, tex: 'red', h: 3 }]
  });
  roundRoom(lib, 'switching room', 33.2, 42, 4, 8, {
    floor: 0, ceiling: 4, wall: 'wall', floorTex: 'floor', ceilingTex: 'ceil', tile: [2, 4],
    sides: { e: { tex: 'targ' }, w: { tex: 'screen' } }
  });
  // a ramp up south, then west to the fabrication floor behind the core, where ARCHON builds its drones (yellow)
  ramp('fab ramp', [32, 46, 34.4, 52], 's', 0, fabFloor, hall);
  room('fab corridor', [25.4, 52, 34.4, 54.4], {
    ...hall, floor: fabFloor, ceiling: fabFloor + 3,
    ceilingTex: 'ceil',
    deco: [{ side: 'n', from: 28, to: 28.6, tex: 'red', h: 3 }, { side: 's', from: 28, to: 28.6, tex: 'red', h: 3 }]
  });
  room('fabrication floor', [17.4, 49, 25.4, 61], {
    floor: fabFloor, ceiling: fabFloor + 6, wall: 'core', floorTex: 'grate', ceilingTex: 'ceil', tile: [2.5, 2.5],
    deco: [
      { side: 'w', from: 50.5, to: 53.5, tex: 'fab', h: 6 },
      { side: 'w', from: 56.5, to: 59.5, tex: 'fab', h: 6 },
      { side: 's', from: 19, to: 24, tex: 'screen', h: 4 }
    ]
  });

  // the yellow door south, and the passage to the core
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
      { x: 19.2, y: 2.6, z: 14, radius: 6, color: '90A8FF', intensity: 1 },
      { x: 24.4, y: 3, z: 7, radius: 8, color: 'FFD8A0', intensity: 1.1 },
      { x: -19.2, y: 2.6, z: 14, radius: 6, color: '80FFD0', intensity: 1 },
      { x: -24.4, y: 4, z: 7, radius: 8, color: '80FFD0', intensity: 1.1 },
      { x: -29, y: 2.6, z: 18, radius: 7, color: '80FFD0', intensity: 1 },
      { x: -39.5, y: 3.8, z: 20, radius: 8, color: '80FFD0', intensity: 1.1 },
      { x: -39.8, y: 1.1, z: 32.2, radius: 6, color: '90A8FF', intensity: 1 },
      { x: -25, y: 1.9, z: 32, radius: 9, color: '90A8FF', intensity: 1.2 },
      { x: 20.2, y: 2.6, z: 20.6, radius: 6, color: '90A8FF', intensity: 1 },
      { x: 20.5, y: 3, z: 31, radius: 8, color: 'FFD8A0', intensity: 1.1 },
      { x: 33.2, y: 2.6, z: 31.2, radius: 6, color: 'FF6050', intensity: 1 },
      { x: 33.2, y: 3.4, z: 42, radius: 7, color: 'FFD8A0', intensity: 1.1 },
      { x: 33.2, y: 4.1, z: 53.2, radius: 6, color: 'FF6050', intensity: 1 },
      { x: 21.4, y: 6.5, z: 55, radius: 10, color: 'FF4030', intensity: 1.4 },
      { x: 0, y: 2.8, z: 25, radius: 5, color: 'FF3828', intensity: 1.2 },
      { x: 0, y: 6, z: 41, radius: 14, color: 'FF2818', intensity: 1.6 },
      { x: 0, y: 6, z: 31, radius: 10, color: 'FF6050', intensity: 0.9 }
    ],
    pickups: [
      { type: 'ammo', x: 0, z: 6.5 },
      { type: 'ammo', weapon: 'shotgun', x: -5.5, z: 13.3 },
      { type: 'ammo', weapon: 'rifle', x: 5.5, z: 17.2 },
      // the data vault: the red keycard
      { type: 'log', x: 23.4, z: 10.5 },
      { type: 'key', color: 'red', x: 25.9, z: 3.5 },
      { type: 'ammo', weapon: 'machinegun', x: 22.4, z: 3.5 },
      // the cooling plant: a breather past the red door
      { type: 'regen', x: -27.8, z: 7 },
      { type: 'health', x: -22.4, z: 10.5 },
      { type: 'ammo', weapon: 'shotgun', x: -21.5, z: 3 },
      // the backup array: the blue keycard
      { type: 'key', color: 'blue', x: -21, z: 36 },
      { type: 'ammo', weapon: 'machinegun', x: -29, z: 28 },
      // the relay room: a breather past the blue door
      { type: 'health', x: 24, z: 28 },
      { type: 'ammo', x: 17, z: 28 },
      // the fabrication floor: the yellow keycard and a regen station before ARCHON
      { type: 'key', color: 'yellow', x: 18.5, z: 60, floor: 1.5 },
      { type: 'regen', x: 24.8, z: 59, floor: 1.5 },
      { type: 'health', x: 18.2, z: 50, floor: 1.5 },
      { type: 'ammo', weapon: 'rifle', x: 24.5, z: 50, floor: 1.5 },
      // the core: supplies in its corners for the fight
      { type: 'health', x: -9, z: 28.2 },
      { type: 'health', x: 9, z: 28.2 },
      { type: 'ammo', x: -9, z: 35 },
      { type: 'ammo', x: 9, z: 35 },
      { type: 'ammo', weapon: 'machinegun', x: -7, z: 41 },
      { type: 'ammo', weapon: 'rifle', x: 7, z: 41 },
      { type: 'ammo', weapon: 'shotgun', x: 0, z: 29 }
    ],
    doors: [
      { room: 'cooling door', key: 'red' },
      { room: 'relay door', key: 'blue' },
      { room: 'core door', key: 'yellow' }
    ],
    // a sawtooth: each wing ramps to a peak (its keycard), the next drops back and peaks higher
    drones: [
      // the hall and the data vault
      { x: 0, y: 2, z: 5 },
      { x: -6, y: 3, z: 13 },
      { x: 6, y: 3, z: 13 },
      { x: 0, y: 2.2, z: 17, type: 'bobber' },
      { x: 23.4, y: 2.2, z: 5, type: 'gunner' },
      { x: 22.4, y: 2, z: 8, type: 'bobber' },
      { x: 24.4, y: 1.6, z: 9.5, type: 'rammer' },
      // the cooling plant, the pump room and the backup array
      { x: -19.2, y: 2, z: 9 },
      { x: -24.4, y: 2.6, z: 9 },
      { x: -24.4, y: 2.4, z: 5.5, type: 'bobber' },
      { x: -39.5, y: 1.6, z: 18, type: 'rammer' },
      { x: -39.5, y: 2.4, z: 22.5, type: 'gunner' },
      { x: -25, y: 0.1, z: 30, type: 'striker' },
      { x: -22, y: 0.9, z: 34, type: 'gunner' },
      { x: -27, y: -0.75, z: 34.5, type: 'heavy' },
      // the relay room, the switching room and the fabrication floor
      { x: 20.5, y: 2.2, z: 29.5 },
      { x: 18.5, y: 2.2, z: 33, type: 'bobber' },
      { x: 33.2, y: 2, z: 35, type: 'gunner' },
      { x: 33.2, y: 1.6, z: 40, type: 'striker' },
      { x: 34.5, y: 1.6, z: 44, type: 'rammer' },
      { x: 21.4, y: 2.25, z: 58, type: 'spreader' },
      { x: 19.5, y: 2.25, z: 53, type: 'heavy' },
      { x: 23, y: 3.1, z: 55, type: 'striker' }
    ],
    tour: [
      [4, -2.5, 20, 0], [0, -2, 180, 2], [0, 6, 180, 2.5], [0, 13.4, 180, 2], [0, 13.4, -90, 1.5],
      // the data vault
      [9.2, 13.4, -90, 2.5], [9.2, 15, -90, 1], [19.2, 15, 0, 3], [19.2, 7, 0, 2.5], [19.2, 7, -90, 1.5],
      [24.4, 7, -90, 2], [24.4, 7, 90, 2], [19.2, 7, 180, 2], [19.2, 15, 90, 2.5], [9.2, 15, 90, 3],
      // the west wing
      [9.2, 17, 90, 1], [-9.2, 17, 90, 5], [-9.2, 15, 90, 1], [-19.2, 15, 0, 3], [-19.2, 7, 0, 2.5],
      [-19.2, 7, 90, 1.5], [-24.4, 7, 90, 2], [-24.4, 7, 180, 1.5], [-26.4, 11, 180, 1.5],
      [-27.55, 16.3, 160, 1.5], [-30.7, 19.45, 130, 1.5], [-35, 20.6, 100, 1.5], [-39.8, 20.6, 180, 2],
      [-39.8, 32.2, -90, 3.5], [-25, 32.2, -90, 4], [-25, 32.2, 90, 2], [-39.8, 32.2, 0, 4],
      [-39.8, 20.6, -90, 3.5], [-35, 20.6, -80, 1.5], [-30.7, 19.45, -50, 1.5], [-27.55, 16.3, -20, 1.5],
      [-26.4, 11, 0, 1.5], [-24.4, 7, -90, 1.5], [-19.2, 7, 180, 2], [-19.2, 15, -90, 2.5],
      // the east wing past the blue door
      [-9.2, 15, -90, 3], [-9.2, 20.7, -90, 1.5], [9.2, 20.7, -90, 5], [20.2, 20.6, 180, 3],
      [20.2, 29, 180, 2.5], [20.2, 31.2, -90, 1], [33.2, 31.2, 180, 3.5], [33.2, 42, 180, 3],
      [33.2, 53.2, 90, 3], [21.4, 53.2, 90, 3.5], [21.4, 55, 0, 2], [33.2, 53.2, 0, 3.5],
      [33.2, 31.2, 90, 6], [20.2, 31.2, 0, 3.5], [20.2, 20.6, 90, 3],
      // the core, and back to the pad
      [0, 20.6, 180, 5.5], [0, 30, 180, 3], [0, 30, 0, 2], [0, 6, 0, 6.5], [0, -2, 0, 2]
    ]
  });
};
