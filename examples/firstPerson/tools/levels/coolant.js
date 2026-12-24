// Level 4: the coolant tunnels, under the locked-down route to the reactor. Down the service
// shaft into a dark intake tunnel and a pump junction; a hall east to the pump room, and a hall
// ramping down south from it to the round settling chamber (the blue keycard). The pump room's north door is
// blue-locked: a curved bend and a dogleg west to the cold tunnel and the octagonal valve room,
// a hall west from it to the vent gallery (radiation vents, and the red keycard). North of the
// valve room, a tunnel ramping down to the red-locked turbine door and the condenser room, a
// tunnel and a bend up into the turbine hall, and the turbine access lift up to the reactor
// (the exit). Three fights that each build up: to the settling chamber, the vent gallery and the
// turbine hall.
const { shipLevel, octagon, roundRoom, curvedHall } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, ramp } = lib;
  const hallFloor = -1;
  const lift = { wall: 'liftWall', floorTex: 'pad', ceilingTex: 'lightCeil', tile: [1.3, 2.8] };
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceil' };
  const tunnel = { floor: 0, ceiling: 2.6, wall: 'pipesH', floorTex: 'grate', ceilingTex: 'ceil', tile: [2.4, 2.6] };
  const lowTunnel = { ...tunnel, floor: hallFloor, ceiling: hallFloor + 2.6 };

  room('service shaft', [0, 0, 2, 2.6], { floor: 0, ceiling: 2.8, ...lift });
  room('shaft door', [0.2, -0.4, 1.8, 0], { floor: 0, ceiling: 2.5, ...door });
  room('intake tunnel', [-0.2, -10, 2.2, -0.4], {
    ...tunnel,
    deco: [
      { side: 'w', from: -4, to: -3.4, tex: 'warn', h: 2.6 },
      { side: 'e', from: -8, to: -7.4, tex: 'warn', h: 2.6 }
    ]
  });

  area('pump junction', [-3, -15, 5, -10], {
    floor: 0, ceiling: 3.5, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [1.6, 3],
    blocks: [
      { name: 'junction pump', rect: [3, -15, 5, -13.4], top: 2, wall: 'pump', w: 2, topTex: 'grate' }
    ],
    deco: [{ side: 'w', from: -15, to: -13.6, tex: 'dials', h: 2 }]
  });

  // east: a hall to the pump room
  room('east door', [5, -12.6, 5.4, -11], { floor: 0, ceiling: 2.5, ...door });
  room('east hall', [5.4, -12.8, 12, -10.8], {
    ...tunnel,
    deco: [{ side: 'n', from: 8.4, to: 9, tex: 'warn', h: 2.6 }]
  });
  room('pump door', [12, -12.6, 12.4, -11], { floor: 0, ceiling: 2.5, ...door });
  area('pump room', [12.4, -17, 19.6, -8], {
    floor: 0, ceiling: 3.5, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [1.6, 3],
    blocks: [
      { name: 'pump stack', rect: [17.6, -17, 19.6, -15], top: 2.2, wall: 'pump', w: 2, topTex: 'grate' }
    ],
    deco: [
      { side: 'e', from: -13, to: -10, tex: 'pump', h: 3 },
      { side: 'w', from: -16.6, to: -14.6, tex: 'dials', h: 2 }
    ]
  });

  // south from the pump room, a hall ramping down and jogging east to the settling chamber: twelve-sided, coolant tanks
  // all round
  room('tank door', [15.2, -8, 16.8, -7.6], { floor: 0, ceiling: 2.5, ...door });
  ramp('tank hall', [14.8, -7.6, 17, -3.4], 'n', hallFloor, 0, { ...lowTunnel, headroom: 2.6 });
  room('tank hall bend', [14.8, -3.4, 21.6, -1.2], {
    ...lowTunnel,
    deco: [{ side: 'n', from: 18.6, to: 19.2, tex: 'cold', h: 2.6 }]
  });
  room('chamber door', [20, -1.2, 21.6, -0.8], { floor: hallFloor, ceiling: hallFloor + 2.5, ...door });
  roundRoom(lib, 'settling chamber', 20.8, 4.6, 5.4, 12, {
    floor: hallFloor, ceiling: hallFloor + 5, wall: 'tank', floorTex: 'plate', ceilingTex: 'ceil', tile: [2, 2.5],
    sides: { e: { tex: 'dials' }, s: { tex: 'panel' } }
  });

  // out the pump room's north side (blue-locked), a curved bend round west to the dogleg
  room('bend door', [13.4, -17.4, 15, -17], { floor: 0, ceiling: 2.5, ...door });
  room('chamber neck', [13, -20, 15.4, -17.4], tunnel);
  curvedHall(lib, 'coolant bend', 11.4, -20, 1.6, 4, 360, 270, 4, {
    ...tunnel, outer: { tex: 'pipes' }
  });
  room('dogleg door', [11, -23.6, 11.4, -22], { floor: 0, ceiling: 2.5, ...door });
  room('dogleg', [2.2, -24, 11, -21.6], tunnel);
  room('cold tunnel', [-0.2, -24, 2.2, -19.6], {
    ...tunnel,
    deco: [{ side: 'e', from: -21.4, to: -20.8, tex: 'cold', h: 2.6 }]
  });

  // the valve room: octagonal, the hub of the middle tunnels
  room('valve tunnel door', [-0.6, -21.6, -0.2, -20], { floor: 0, ceiling: 2.5, ...door });
  octagon(lib, 'valve room', [-9.6, -25.4, -0.6, -16.4], 2.6, {
    floor: 0, ceiling: 4.5, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [1.6, 3],
    sides: { s: { tex: 'panel' }, w: { tex: 'dials' }, ne: { tex: 'pump' }, nw: { tex: 'pump' } }
  });

  // west, then south: a hall to the vent gallery, radiation vents along its walls, the red
  // keycard at the far end
  room('valve door', [-10, -21.6, -9.6, -20], { floor: 0, ceiling: 2.5, ...door });
  room('vent hall', [-16.4, -21.8, -10, -19.8], {
    ...tunnel,
    deco: [{ side: 's', from: -13.4, to: -12.8, tex: 'vent', h: 2.6 }]
  });
  room('vent hall bend', [-16.4, -19.8, -14.4, -16.4], tunnel);
  room('vent door', [-16.2, -16.4, -14.6, -16], { floor: 0, ceiling: 2.5, ...door });
  area('vent gallery', [-20, -16, -11.4, -9], {
    floor: 0, ceiling: 4, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2.5, 2.5],
    blocks: [
      { name: 'vent stack', rect: [-20, -16, -18, -14], top: 3, wall: 'tank', w: 1, h: 1.5, topTex: 'grate' }
    ],
    deco: [
      { side: 'n', from: -13.2, to: -12.6, tex: 'vent', h: 4 },
      { side: 's', from: -16.6, to: -16, tex: 'vent', h: 4 },
      { side: 's', from: -14, to: -13.4, tex: 'vent', h: 4 },
      { side: 'e', from: -13.6, to: -13, tex: 'vent', h: 4 },
      { side: 'w', from: -12, to: -10, tex: 'panel', h: 4 }
    ]
  });

  // north of the valve room, a tunnel ramping down to the turbine door (red-locked)
  room('north door', [-5.9, -25.8, -4.3, -25.4], { floor: 0, ceiling: 2.5, ...door });
  ramp('north ramp', [-6.2, -31, -3.8, -25.8], 's', hallFloor, 0, { ...lowTunnel, headroom: 2.6 });
  room('north tunnel', [-6.2, -34, -3.8, -31], {
    ...lowTunnel,
    deco: [
      { side: 'e', from: -32.4, to: -31.8, tex: 'cold', h: 2.6 },
      { side: 'w', from: -32.4, to: -31.8, tex: 'warn', h: 2.6 }
    ]
  });
  room('turbine door', [-6, -34.4, -4, -34], { floor: hallFloor, ceiling: hallFloor + 2.5, ...door });
  room('condenser neck', [-6, -35.6, -4, -34.4], { floor: hallFloor, ceiling: hallFloor + 3, wall: 'rust', floorTex: 'grate', ceilingTex: 'ceil' });

  // the condenser room; east, a tunnel and a bend up into the turbine hall
  area('condenser room', [-10, -43.6, 0, -35.6], {
    floor: hallFloor, ceiling: 3.5, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [1.6, 3],
    blocks: [
      { name: 'condenser tank', rect: [-10, -43.6, -8, -41.6], top: 1.5, wall: 'tank', w: 1, topTex: 'grate' }
    ],
    deco: [
      { side: 'n', from: -5.6, to: -5, tex: 'cold', h: 4.5 },
      { side: 'n', from: -2.6, to: -2, tex: 'cold', h: 4.5 },
      { side: 'e', from: -43.6, to: -41.6, tex: 'dials', h: 2.5 }
    ]
  });
  room('condenser door', [0, -39.4, 0.4, -37.6], { floor: hallFloor, ceiling: hallFloor + 2.5, ...door });
  room('turbine tunnel', [0.4, -39.6, 6, -37.2], lowTunnel);
  curvedHall(lib, 'turbine bend', 6, -41.2, 1.6, 4, 90, 0, 4, {
    ...lowTunnel, outer: { tex: 'pipes' }
  });
  area('turbine hall', [4, -51.6, 16, -41.2], {
    floor: hallFloor, ceiling: 5, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2.5, 2.5],
    blocks: [
      { name: 'turbine west', rect: [4, -49.6, 6.4, -43.6], top: 1.6, wall: 'pump', w: 2.4, topTex: 'grate' },
      { name: 'turbine east', rect: [13.6, -49.6, 16, -43.6], top: 1.6, wall: 'pump', w: 2.4, topTex: 'grate' }
    ],
    deco: [
      { side: 'n', from: 6, to: 6.6, tex: 'amber', h: 6 },
      { side: 'n', from: 13.4, to: 14, tex: 'amber', h: 6 },
      { side: 'w', from: -43.6, to: -41.6, tex: 'dials', h: 2.5 }
    ]
  });
  room('turbine access', [9, -54.2, 11, -51.6], { floor: hallFloor, ceiling: hallFloor + 2.8, ...lift });

  return shipLevel(lib, {
    title: 'COOLANT TUNNELS',
    objective: 'Find the blue and red keycards, clear the tunnels, then take the turbine access up to the reactor',
    defaults: { wallTileWidth: 2.5, wallTileHeight: 2.5, floorTileSize: 2, ceilingTileSize: 2 },
    textures: {
      rust: 'tile304', pipes: 'tile505', pipesH: 'tile510', pump: 'tile504', tank: 'tile503',
      panel: 'tile216', dials: 'tile215', warn: 'light12', vent: 'lightstripe6', cold: 'lightstripe2',
      amber: 'lightstripe3', hazard: 'tile30',
      plate: 'tile326', grate: 'tile323', ceil: 'tile329', lightCeil: 'lightile15',
      liftWall: 'tile339', pad: 'teleport_light'
    },
    player: { x: 1, z: 1.6, heading: 0 },
    exit: 'turbine access',
    // dark: the tunnels lit only by warning lights, radiation vents and the cold
    ambient: { color: '506058', intensity: 0.3 },
    lights: [
      { x: 1, y: 2.2, z: -5, radius: 7, color: 'FF4020', intensity: 1.2 },
      { x: 1, y: 2.8, z: -12.5, radius: 8, color: 'FFB060', intensity: 1.1 },
      { x: 8.7, y: 2.2, z: -11.8, radius: 5, color: 'FF4020', intensity: 1 },
      { x: 16, y: 3, z: -12.5, radius: 8, color: 'FFB060', intensity: 1.2 },
      { x: 17, y: 1.2, z: -3, radius: 5, color: '80C0FF', intensity: 1 },
      { x: 20.8, y: 3.2, z: 4.6, radius: 10, color: '40C0FF', intensity: 1.4 },
      { x: 13.6, y: 2.2, z: -21.6, radius: 6, color: '80C0FF', intensity: 1.1 },
      { x: 1, y: 2.2, z: -22, radius: 7, color: '80C0FF', intensity: 1.2 },
      { x: -5.1, y: 3.6, z: -20.9, radius: 9, color: 'FFB060', intensity: 1.2 },
      { x: -14, y: 2.2, z: -20, radius: 6, color: '60FF40', intensity: 1.1 },
      { x: -15.5, y: 3, z: -12.5, radius: 9, color: '60FF40', intensity: 1.6 },
      { x: -5, y: 1.4, z: -30, radius: 7, color: '80C0FF', intensity: 1.2 },
      { x: -5, y: 2.4, z: -39.6, radius: 9, color: '80C0FF', intensity: 1.2 },
      { x: 5, y: 1.2, z: -38.6, radius: 6, color: 'FF9040', intensity: 1.1 },
      { x: 10, y: 3.5, z: -46.5, radius: 12, color: 'FF9040', intensity: 1.4 },
      { x: 10, y: 1.4, z: -52.9, radius: 6, color: '60FFB0', intensity: 1.4 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: -17.2, z: -12 },
      { type: 'ammo', x: -2.4, z: -14.4 },
      { type: 'key', color: 'blue', x: 20.8, z: 9 },
      { type: 'health', x: 25.4, z: 4.6 },
      { type: 'ammo', x: 16.4, z: 4.6 },
      { type: 'health', x: 1, z: -22.5 },
      { type: 'ammo', x: 9.6, z: -23.4 },
      { type: 'health', x: -8.8, z: -20.9 },
      { type: 'key', color: 'red', x: -17.5, z: -10 },
      { type: 'regen', x: -19.5, z: -12.5 },
      { type: 'ammo', x: -5, z: -29 },
      { type: 'health', x: -5, z: -37, floor: -1 },
      { type: 'ammo', x: -2, z: -42.5, floor: -1 },
      { type: 'regen', x: -9.5, z: -38.6, floor: -1 },
      { type: 'health', x: 10, z: -42.5, floor: -1 },
      // boxes of one gun's ammo
      { type: 'ammo', weapon: 'machinegun', x: 4, z: -12.8 },
      { type: 'ammo', weapon: 'shotgun', x: -15.4, z: -18 },
      { type: 'ammo', weapon: 'shotgun', x: -2.6, z: -23.4 },
      { type: 'ammo', weapon: 'rifle', x: 15, z: -50.6, floor: -1 }
    ],
    // the middle tunnels need the blue keycard, from the settling chamber; the turbine hall the
    // red, from the vent gallery
    doors: [{ room: 'bend door', key: 'blue' }, { room: 'turbine door', key: 'red' }],
    drones: [
      // to the settling chamber
      { x: 1, y: 1.6, z: -6 },
      { x: -1.5, y: 2.6, z: -12 },
      { x: 3.5, y: 2.6, z: -11 },
      { x: 14.5, y: 2.2, z: -14 },
      { x: 17, y: 1.6, z: -10, type: 'rammer' },
      { x: 18, y: 0.6, z: 2, type: 'rammer' },
      { x: 23.5, y: 2, z: 1.5 },
      { x: 22.6, y: -0.25, z: 7.4, type: 'heavy' },
      // to the vent gallery
      { x: 13.2, y: 1.6, z: -22 },
      { x: -3, y: 3, z: -23, type: 'bobber' },
      { x: -7, y: 1.6, z: -19, type: 'rammer' },
      { x: -13, y: 1.6, z: -20.8, type: 'gunner' },
      { x: -13, y: 1.6, z: -13.5, type: 'striker' },
      { x: -17, y: 2.8, z: -11, type: 'gunner' },
      { x: -15.5, y: 0.75, z: -12, type: 'heavy' },
      // to the turbine hall
      { x: -5, y: 1, z: -40 },
      { x: -7, y: 1.4, z: -38, type: 'bobber' },
      { x: 3, y: 0.6, z: -38.4, type: 'gunner' },
      { x: 10, y: -0.25, z: -45, type: 'heavy' },
      { x: 12.6, y: -0.25, z: -49.4, type: 'heavy' },
      { x: 8, y: 0.6, z: -48.5, type: 'striker' }
    ],
    tour: [
      [1, 1.6, 0, 0], [1, -9, 0, 3], [1, -11.8, 0, 1], [1, -11.8, -90, 1], [11, -11.8, -90, 3],
      [16, -11.8, -90, 1.5], [16, -11.8, 0, 1.5], [16, -11.8, 180, 1.5], [16, -5, 180, 2], [16, -2.3, -90, 1],
      [20.8, -2.3, -90, 1.5], [20.8, -2.3, 180, 1], [20.8, 4.6, 180, 2.5], [20.8, 4.6, 90, 1.5], [20.8, 4.6, -90, 2],
      [20.8, 4.6, 0, 1.5], [20.8, -2.3, 0, 2.5], [20.8, -2.3, 90, 1], [16, -2.3, 90, 1.5], [16, -2.3, 0, 1],
      [16, -12, 0, 3], [14.2, -15.5, 0, 1.5], [14.2, -19.5, 0, 1.5], [13.4, -22, 45, 1], [11.4, -22.8, 90, 1],
      [1, -22.8, 90, 3], [1, -20.8, 180, 1], [1, -20.8, 90, 1], [-5.1, -20.8, 90, 2.5], [-5.1, -20.8, 180, 1.5],
      [-5.1, -20.8, 90, 1], [-11, -20.8, 90, 2], [-15.4, -20.8, 90, 1.5], [-15.4, -20.8, 180, 1], [-15.4, -13, 180, 3],
      [-15.4, -13, 90, 1.5], [-15.4, -13, -90, 2], [-15.4, -13, 0, 1], [-15.4, -20.8, 0, 3], [-15.4, -20.8, -90, 1],
      [-5.1, -20.8, -90, 3], [-5.1, -20.8, 0, 1], [-5, -33, 0, 4], [-5, -35, 0, 1], [-5, -38.4, 0, 1.5],
      [-5, -38.4, 90, 1.5], [-5, -38.4, -90, 2], [5, -38.4, -90, 3], [8, -39.2, -45, 1], [8.8, -42, 0, 1],
      [10, -46, 0, 2], [10, -46, 90, 2], [10, -46, -90, 2], [10, -52.9, 0, 2.5], [10, -52.9, 180, 2]
    ]
  });
};
