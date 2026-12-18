// Level 5: the reactor. Up the turbine access into a pipe-lined access corridor, with passages
// west to an octagonal generator hall (the red keycard) and east to a pump room. The red door
// at the corridor's end drops into a steam duct bending round to the sunken reactor chamber: the
// glowing core in the middle, coolant tanks in the far corners, a raised control platform (the
// blue keycard) up a flight of stairs on the west wall. The blue door on the east wall opens a
// curved coolant loop, a riser, a condenser room and a passage to the heat exchanger (the yellow
// keycard). The yellow door behind the core opens the coolant tunnel, a round valve room off its
// west side, and a passage to the lift hall and the transit lift (the exit), up to command.
const { shipLevel, octagon, curvedHall, roundRoom } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, stairs } = lib;
  const chamberFloor = -1;
  const lift = { wall: 'liftWall', floorTex: 'pad', ceilingTex: 'lightCeil', tile: [1.3, 2.8] };
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceil' };
  const lowDoor = { floor: chamberFloor, ceiling: chamberFloor + 2.5, ...door };
  const hall = { floor: 0, ceiling: 2.8, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [1.6, 2.8] };
  const loop = { floor: chamberFloor, ceiling: chamberFloor + 2.8, wall: 'pipesH', floorTex: 'grate', ceilingTex: 'ceil', tile: [2.4, 2.8] };
  const plant = { floor: chamberFloor, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2, 2] };

  room('turbine access', [0, 0, 2, 2.6], { floor: 0, ceiling: 2.8, ...lift });
  room('lift door', [0.2, -0.4, 1.8, 0], { floor: 0, ceiling: 2.5, ...door });
  room('access corridor', [-0.6, -8, 2.6, -0.4], {
    floor: 0, ceiling: 3, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [1.6, 3],
    deco: [
      { side: 'w', from: -6, to: -4, tex: 'panel', h: 3 },
      { side: 'e', from: -3, to: -2.4, tex: 'warn', h: 3 }
    ]
  });

  // west: a passage bending south to the generator hall, an octagon
  room('generator door', [-1, -3, -0.6, -1.4], { floor: 0, ceiling: 2.5, ...door });
  room('generator passage 1', [-6.4, -3.2, -1, -0.8], hall);
  room('generator passage 2', [-8.8, -3.2, -6.4, 3.6], hall);
  room('generator hall door', [-9.2, 1.2, -8.8, 2.8], { floor: 0, ceiling: 2.5, ...door });
  octagon(lib, 'generator hall', [-18.6, -2, -9.2, 6.4], 2.4, {
    floor: 0, ceiling: 4, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2, 2],
    sides: { n: { tex: 'pump', w: 2.4 }, s: { tex: 'pump', w: 2.4 }, w: { tex: 'dials', h: 2 }, nw: { tex: 'pipes' }, sw: { tex: 'pipes' } }
  });

  // east: a passage bending south to the pump room
  room('pump door', [2.6, -6, 3, -4.4], { floor: 0, ceiling: 2.5, ...door });
  room('pump passage 1', [3, -6.4, 8, -4], hall);
  room('pump passage 2', [8, -6.4, 10.4, 2], hall);
  room('pump room door', [10.4, -0.4, 10.8, 1.2], { floor: 0, ceiling: 2.5, ...door });
  area('pump room', [10.8, -3, 16.4, 2], {
    floor: 0, ceiling: 3.5, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2, 2],
    blocks: [
      { name: 'pump', rect: [11.8, -3, 14.2, -1.6], top: 2, wall: 'pump', w: 2.4, topTex: 'grate' },
      { name: 'pump tank', rect: [15.2, -3, 16.4, -1.6], top: 2.8, wall: 'tank', w: 1.4, h: 1.4, topTex: 'grate' }
    ],
    deco: [{ side: 'e', from: -1, to: 1, tex: 'dials', h: 2 }]
  });

  // the red door, down a step into the steam duct, bending east and north to the chamber
  room('chamber door', [0, -8.4, 2, -8], { floor: 0, ceiling: 2.6, ...door });
  stairs('chamber steps', [0, -9.6, 2, -8.4], 's', chamberFloor, 1, { wall: 'rust', floorTex: 'grate', ceilingTex: 'ceil', headroom: 3 });
  room('steam duct 1', [0, -14, 2, -9.6], loop);
  room('steam duct 2', [2, -14, 7.4, -11.6], loop);
  room('steam duct 3', [5, -18, 7.4, -14], loop);
  room('chamber gate', [5.2, -18.4, 7.2, -18], lowDoor);

  area('reactor chamber', [-6, -32.4, 8, -18.4], {
    floor: chamberFloor, ceiling: 7, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2.5, 2.5],
    blocks: [
      // the core, floor to ceiling
      { rect: [0, -26.4, 2, -24.4], wall: 'core', w: 2, h: 2.7 },
      { name: 'tank west', rect: [-6, -32.4, -4, -30.4], top: 4, wall: 'tank', w: 1, h: 2, topTex: 'grate' },
      { name: 'tank east', rect: [6, -32.4, 8, -30.4], top: 4, wall: 'tank', w: 1, h: 2, topTex: 'grate' },
      { name: 'control platform', rect: [-6, -27.4, -3.6, -22.8], top: 1.5, wall: 'warnStripe', w: 2.3, topTex: 'plate' },
      // the platform's stairs (their own rooms, below)
      { rect: [-6, -22.8, -4.6, -19.8], wall: 'rust', w: 1.5, h: 1.5 }
    ],
    deco: [
      { side: 'w', from: -27.4, to: -25.4, tex: 'dials', h: 2.5 },
      { side: 'e', from: -26.8, to: -26.2, tex: 'amber', h: 8 },
      { side: 'e', from: -24.2, to: -23.6, tex: 'amber', h: 8 },
      { side: 'n', from: -2, to: -1.4, tex: 'amber', h: 8 },
      { side: 'n', from: 3.4, to: 4, tex: 'amber', h: 8 }
    ]
  });
  stairs('platform stairs', [-6, -22.8, -4.6, -19.8], 'n', chamberFloor, 3, { ceiling: 7, wall: 'rust', floorTex: 'grate', ceilingTex: 'ceil' });

  // the blue door: the coolant loop, a quarter ring out of the chamber's east wall, a riser north
  // to the condenser room, and a passage bending north to the heat exchanger
  room('loop door', [8, -21, 8.4, -19.4], lowDoor);
  curvedHall(lib, 'coolant loop', 8.4, -24.8, 3.6, 5.6, 90, 0, 3, { ...loop, outer: { tex: 'pipes', w: 1.6, h: 3 } });
  room('loop riser', [12, -30, 14, -24.8], loop);
  room('condenser room', [10.8, -35.6, 16.4, -30], {
    ...plant, ceiling: chamberFloor + 4,
    deco: [
      { side: 'w', from: -34.6, to: -31, tex: 'tank', w: 1.2, h: 2 },
      { side: 'n', from: 12, to: 15, tex: 'dials', h: 2 }
    ]
  });
  room('condenser door', [16.4, -34, 16.8, -32], lowDoor);
  room('exchanger passage 1', [16.8, -34.4, 22, -32], loop);
  room('exchanger passage 2', [19.6, -41.6, 22, -34.4], loop);
  room('exchanger gate', [19.8, -42, 21.8, -41.6], lowDoor);
  area('heat exchanger', [15, -48, 22, -42], {
    ...plant, ceiling: chamberFloor + 4.5,
    blocks: [
      { name: 'exchanger unit west', rect: [15, -48, 17.6, -46.6], top: 2.4, wall: 'pump', w: 2.4, topTex: 'grate' },
      { name: 'exchanger unit east', rect: [19, -48, 22, -46.6], top: 2.4, wall: 'pump', w: 2.4, topTex: 'grate' }
    ],
    deco: [
      { side: 'w', from: -45.6, to: -43, tex: 'pipes', h: 3 },
      { side: 'e', from: -45.3, to: -44.7, tex: 'amber', h: 5.5 }
    ]
  });

  // the yellow door behind the core: the coolant tunnel, a round valve room off its west side,
  // and a passage bending to the lift hall and the transit lift
  room('tunnel door', [0, -32.8, 2, -32.4], lowDoor);
  room('coolant tunnel', [-0.2, -39.8, 2.2, -32.8], {
    ...loop,
    deco: [{ side: 'e', from: -36.8, to: -36.2, tex: 'warn', h: 2.8 }]
  });
  room('valve door', [-0.6, -37.1, -0.2, -35.5], lowDoor);
  roundRoom(lib, 'valve room', -4.1, -36.3, 3.5, 12, {
    ...plant, ceiling: chamberFloor + 3.5,
    sides: { n: { tex: 'dials', h: 2 }, w: { tex: 'tank', w: 1, h: 2 }, s: { tex: 'panel', h: 3 } }
  });
  room('lift passage 1', [-0.2, -42.4, 6, -39.8], loop);
  room('lift passage 2', [3.6, -46.6, 6, -42.4], loop);
  room('lift hall door', [3.8, -47, 5.8, -46.6], lowDoor);
  area('lift hall', [0, -54, 8, -47], {
    ...plant, ceiling: chamberFloor + 5,
    blocks: [
      { name: 'lift tank west', rect: [0, -54, 2, -52], top: 3, wall: 'tank', w: 1, h: 2, topTex: 'grate' },
      { name: 'lift tank east', rect: [6, -54, 8, -52], top: 3, wall: 'tank', w: 1, h: 2, topTex: 'grate' }
    ],
    deco: [
      { side: 'w', from: -51, to: -49, tex: 'dials', h: 2.5 },
      { side: 'e', from: -50.3, to: -49.7, tex: 'amber', h: 5 },
      { side: 'n', from: 2.2, to: 2.8, tex: 'amber', h: 5 },
      { side: 'n', from: 5.2, to: 5.8, tex: 'amber', h: 5 }
    ]
  });
  room('transit lift', [3, -56.6, 5, -54], { floor: chamberFloor, ceiling: chamberFloor + 2.8, ...lift });

  return shipLevel(lib, {
    title: 'REACTOR',
    objective: 'Find the keycards, clear the reactor, then reach the transit lift behind the core',
    defaults: { wallTileWidth: 2.5, wallTileHeight: 2.5, floorTileSize: 2, ceilingTileSize: 2 },
    textures: {
      rust: 'tile304', pipes: 'tile505', pipesH: 'tile510', pump: 'tile504', tank: 'tile503',
      core: 'lightsquare2', panel: 'tile216', dials: 'tile215', warn: 'light12', amber: 'lightstripe3',
      warnStripe: 'tile174', hazard: 'tile30',
      plate: 'tile326', grate: 'tile323', ceil: 'tile329', lightCeil: 'lightile15',
      liftWall: 'tile339', pad: 'teleport_light'
    },
    player: { x: 1, z: 1.6, heading: 0 },
    exit: 'transit lift',
    ambient: { color: '806858', intensity: 0.4 },
    lights: [
      { x: 1, y: 2.6, z: -4, radius: 9, color: 'FFB060', intensity: 1.1 },
      { x: -7.6, y: 2.4, z: -2, radius: 6, color: 'FFB060', intensity: 1 },
      { x: -13.9, y: 3.4, z: 2.2, radius: 9, color: 'FFB060', intensity: 1.2 },
      { x: 9.2, y: 2.4, z: -2, radius: 6, color: 'FF8030', intensity: 1 },
      { x: 13.8, y: 3, z: 0, radius: 8, color: 'FF8030', intensity: 1.25 },
      { x: 4.7, y: 1.2, z: -12.8, radius: 7, color: 'FF8030', intensity: 1.1 },
      { x: 1, y: 2.5, z: -25.4, radius: 14, color: '60E0FF', intensity: 1.7 },
      { x: -4.8, y: 2.6, z: -25.1, radius: 7, color: 'FFD8A0', intensity: 1.1 },
      { x: 5, y: 5, z: -20.8, radius: 9, color: 'FF9040', intensity: 0.9 },
      { x: 12.4, y: 1.4, z: -22.4, radius: 6, color: '60E0FF', intensity: 1.2 },
      { x: 13.6, y: 2.4, z: -32.8, radius: 7, color: 'FF8030', intensity: 1.1 },
      { x: 20.8, y: 1.4, z: -36, radius: 6, color: 'FFB060', intensity: 1 },
      { x: 18.5, y: 2.8, z: -44.5, radius: 8, color: '60E0FF', intensity: 1.4 },
      { x: 1, y: 1.4, z: -36.3, radius: 7, color: 'FF3020', intensity: 1.5 },
      { x: -4.1, y: 2.2, z: -36.3, radius: 7, color: 'FF3020', intensity: 1.3 },
      { x: 3, y: 1.4, z: -41.1, radius: 6, color: 'FF8030', intensity: 1 },
      { x: 4, y: 3.2, z: -50.5, radius: 9, color: 'FF5030', intensity: 1.5 },
      { x: 4, y: 1.4, z: -55.3, radius: 6, color: '60FFB0', intensity: 1.4 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: 15.6, z: -0.8 },
      { type: 'ammo', x: -0.2, z: -2 },
      { type: 'health', x: 12.8, z: 1.4 },
      { type: 'ammo', x: -17.2, z: 2.2 },
      { type: 'health', x: -13.9, z: 5.6 },
      // the red keycard, at the far side of the generator hall
      { type: 'key', color: 'red', x: -16.6, z: 4 },
      // a breather at the foot of the steps
      { type: 'health', x: 1, z: -11, floor: -1 },
      { type: 'ammo', x: 1, z: -13, floor: -1 },
      { type: 'ammo', x: 6.5, z: -28.8, floor: -1 },
      { type: 'regen', x: -5.2, z: -26.6, floor: 0.5 },
      // the blue keycard, on the control platform
      { type: 'key', color: 'blue', x: -4.4, z: -23.6, floor: 0.5 },
      { type: 'health', x: 11.6, z: -21.6, floor: -1 },
      { type: 'ammo', x: 13, z: -26.5, floor: -1 },
      { type: 'regen', x: 21.6, z: -38, floor: -1 },
      // the yellow keycard, between the heat exchanger's units
      { type: 'key', color: 'yellow', x: 18.3, z: -47.4, floor: -1 },
      { type: 'health', x: 1, z: -34.8, floor: -1 },
      { type: 'ammo', x: -6.8, z: -36.3, floor: -1 },
      { type: 'regen', x: 5.6, z: -44.5, floor: -1 },
      // boxes of one gun's ammo
      { type: 'ammo', weapon: 'machinegun', x: 1, z: -5 },
      { type: 'ammo', weapon: 'shotgun', x: 12.8, z: 0.6 },
      { type: 'ammo', weapon: 'rifle', x: -3, z: -20.8, floor: -1 },
      { type: 'ammo', weapon: 'machinegun', x: 13, z: -27.5, floor: -1 },
      { type: 'ammo', weapon: 'shotgun', x: 1, z: -38.6, floor: -1 }
    ],
    drones: [
      // the upper deck: the pump room, then the generator hall
      { x: 12.8, y: 2.6, z: 1 },
      { x: 15.5, y: 1.9, z: 0.6, type: 'bobber' },
      { x: -7.6, y: 1.8, z: 1.5 },
      { x: -16.8, y: 1.6, z: 4, type: 'rammer' },
      { x: -13.9, y: 2.4, z: 0.4, type: 'gunner' },
      { x: -12, y: 2.4, z: 4.5 },
      // past the red door: the steam duct, then the chamber
      { x: 6.2, y: 0.8, z: -15.5 },
      { x: 5, y: -0.25, z: -23.8, type: 'heavy' },
      { x: -2, y: 2.5, z: -29.8, type: 'gunner' },
      { x: 4, y: 0.6, z: -29, type: 'striker' },
      // past the blue door: the loop, the condenser room, the passage, the heat exchanger
      { x: 12.4, y: 0.8, z: -22.4 },
      { x: 12.2, y: 1.2, z: -34, type: 'bobber' },
      { x: 15, y: 1.5, z: -31.5, type: 'gunner' },
      { x: 20.8, y: 0.6, z: -39.5, type: 'rammer' },
      { x: 18, y: -0.25, z: -44.5, type: 'spreader' },
      { x: 16, y: 0.6, z: -43, type: 'striker' },
      { x: 20.5, y: 1.8, z: -45.5, type: 'gunner' },
      // past the yellow door: the tunnel, the valve room, the passage, the lift hall
      { x: 1, y: 0.8, z: -38.5 },
      { x: -5.5, y: 1.3, z: -35, type: 'bobber' },
      { x: -4.1, y: -0.25, z: -37.4, type: 'heavy' },
      { x: 4.5, y: 0.6, z: -41.1, type: 'striker' },
      { x: 4, y: -0.25, z: -51, type: 'spreader' },
      { x: 1.8, y: -0.25, z: -49, type: 'heavy' },
      { x: 6.3, y: 1.8, z: -51.2, type: 'gunner' }
    ],
    // a keycard opens the next stretch: red to the chamber, blue to the coolant loop, yellow to the tunnel
    doors: [
      { room: 'chamber door', key: 'red' },
      { room: 'loop door', key: 'blue' },
      { room: 'tunnel door', key: 'yellow' }
    ],
    tour: [
      [1, 1.6, 0, 0], [1, -2.2, 0, 2], [1, -2.2, 90, 1], [-3.7, -2, 90, 2], [-7.6, -2, 90, 1.5], [-7.6, -2, 180, 1],
      [-7.6, 2, 180, 1.5], [-7.6, 2, 90, 1], [-13.9, 2, 90, 2.5], [-13.9, 2, -90, 2], [-7.6, 2, -90, 2.5], [-7.6, 2, 0, 1],
      [-7.6, -2, 0, 1.5], [-7.6, -2, -90, 1], [1, -2.2, -90, 3], [1, -5.2, -90, 1.5], [5.5, -5.2, -90, 2], [9.2, -5.2, -90, 1.5],
      [9.2, -5.2, 180, 1], [9.2, 0.4, 180, 2], [9.2, 0.4, -90, 1], [13.5, 0.4, -90, 2], [13.5, 0.4, 90, 2], [9.2, 0.4, 90, 2],
      [9.2, 0.4, 0, 1], [9.2, -5.2, 0, 2], [9.2, -5.2, 90, 1], [1, -5.2, 90, 3], [1, -5.2, 0, 1], [1, -12.8, 0, 3],
      [1, -12.8, -90, 1], [6.2, -12.8, -90, 2], [6.2, -12.8, 0, 1], [6.2, -20, 0, 2.5], [6.2, -20, 45, 1.5], [-3.5, -21.3, 90, 3],
      [-5.3, -21.3, 0, 1.2], [-5.3, -25.1, 0, 3], [-5.3, -25.1, -90, 1.5], [-3, -28.8, 0, 2.5], [1, -30.8, -90, 2], [5, -27.8, 180, 2],
      [5, -20.2, 180, 2.5], [7.2, -20.2, -90, 1], [8.4, -20.2, -90, 0.6], [10.7, -20.8, -75, 1.2], [12.4, -22.5, -45, 1.2],
      [13, -24.8, 0, 1.2], [13, -30.5, 0, 2], [13.6, -32.8, -90, 1.5], [17.2, -33.2, -90, 2], [20.8, -33.2, -90, 1.5],
      [20.8, -33.2, 0, 1], [20.8, -42.2, 0, 3], [20.8, -42.2, 45, 1], [18.3, -44.6, 45, 1.5], [18.3, -44.6, 180, 2],
      [20.8, -42.2, 180, 1.5], [20.8, -33.2, 180, 3], [20.8, -33.2, 90, 1], [13.6, -32.8, 90, 2.5], [13, -30.5, 180, 1.5],
      [13, -24.8, 180, 2], [12.4, -22.5, 135, 1.2], [10.7, -20.8, 105, 1.2], [8.4, -20.2, 90, 1.2], [5, -20.2, 90, 1.5],
      [1, -30.8, 0, 3], [1, -36.3, 0, 2.2], [1, -36.3, 90, 1], [-4.1, -36.3, 90, 2.5], [-4.1, -36.3, -90, 2], [1, -36.3, -90, 2.5],
      [1, -41.1, 0, 2], [1, -41.1, -90, 1], [4.8, -41.1, -90, 1.5], [4.8, -41.1, 0, 1], [4.8, -50, 0, 3], [4, -55.3, 0, 2.2],
      [4, -55.3, 180, 2]
    ]
  });
};
