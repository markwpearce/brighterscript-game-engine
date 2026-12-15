// Level 5: the reactor. Up the turbine access into a pipe-lined access corridor, with an octagonal
// generator hall west of it and a pump room east, then down steps into the sunken reactor
// chamber: the glowing core in the middle, coolant tanks in the far corners, a raised control
// platform up a flight of stairs on the west wall, and a curved coolant loop bowing out of the
// east wall and back. The coolant tunnel behind the core, past a round valve room, leads to the
// transit lift (the exit), up to command.
const { shipLevel, octagon, curvedHall, roundRoom } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, stairs } = lib;
  const chamberFloor = -1;
  const lift = { wall: 'liftWall', floorTex: 'pad', ceilingTex: 'lightCeil', tile: [1.3, 2.8] };
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceil' };

  room('turbine access', [0, 0, 2, 2.6], { floor: 0, ceiling: 2.8, ...lift });
  room('lift door', [0.2, -0.4, 1.8, 0], { floor: 0, ceiling: 2.5, ...door });
  room('access corridor', [-0.6, -8, 2.6, -0.4], {
    floor: 0, ceiling: 3, wall: 'pipes', floorTex: 'grate', ceilingTex: 'ceil', tile: [1.6, 3],
    deco: [
      { side: 'w', from: -6, to: -4, tex: 'panel', h: 3 },
      { side: 'e', from: -3, to: -2.4, tex: 'warn', h: 3 }
    ]
  });

  // the generator hall, an octagon west of the corridor
  room('generator door', [-1, -3, -0.6, -1.4], { floor: 0, ceiling: 2.5, ...door });
  octagon(lib, 'generator hall', [-10.4, -7, -1, 1.4], 2.4, {
    floor: 0, ceiling: 4, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2, 2],
    sides: { n: { tex: 'pump', w: 2.4 }, s: { tex: 'pump', w: 2.4 }, w: { tex: 'dials', h: 2 }, nw: { tex: 'pipes' }, sw: { tex: 'pipes' } }
  });

  // the pump room, east of the corridor
  room('pump door', [2.6, -6, 3, -4.4], { floor: 0, ceiling: 2.5, ...door });
  area('pump room', [3, -8, 8.6, -3], {
    floor: 0, ceiling: 3.5, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2, 2],
    blocks: [
      { name: 'pump', rect: [4, -8, 6.4, -6.6], top: 2, wall: 'pump', w: 2.4, topTex: 'grate' },
      { name: 'pump tank', rect: [7.4, -8, 8.6, -6.6], top: 2.8, wall: 'tank', w: 1.4, h: 1.4, topTex: 'grate' }
    ],
    deco: [{ side: 'e', from: -6, to: -4, tex: 'dials', h: 2 }]
  });

  // down into the chamber
  room('chamber door', [0, -8.4, 2, -8], { floor: 0, ceiling: 2.6, ...door });
  stairs('chamber steps', [0, -9.6, 2, -8.4], 's', chamberFloor, 1, { wall: 'rust', floorTex: 'grate', ceilingTex: 'ceil', headroom: 3 });

  area('reactor chamber', [-6, -23.6, 8, -9.6], {
    floor: chamberFloor, ceiling: 7, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2.5, 2.5],
    blocks: [
      // the core, floor to ceiling
      { rect: [0, -17.6, 2, -15.6], wall: 'core', w: 2, h: 2.7 },
      { name: 'tank west', rect: [-6, -23.6, -4, -21.6], top: 4, wall: 'tank', w: 1, h: 2, topTex: 'grate' },
      { name: 'tank east', rect: [6, -23.6, 8, -21.6], top: 4, wall: 'tank', w: 1, h: 2, topTex: 'grate' },
      { name: 'control platform', rect: [-6, -18.6, -3.6, -14], top: 1.5, wall: 'warnStripe', w: 2.3, topTex: 'plate' },
      // the platform's stairs (their own rooms, below)
      { rect: [-6, -14, -4.6, -11], wall: 'rust', w: 1.5, h: 1.5 }
    ],
    deco: [
      { side: 'w', from: -18.6, to: -16.6, tex: 'dials', h: 2.5 },
      { side: 'e', from: -18, to: -17.4, tex: 'amber', h: 8 },
      { side: 'e', from: -15.4, to: -14.8, tex: 'amber', h: 8 },
      { side: 'n', from: -2, to: -1.4, tex: 'amber', h: 8 },
      { side: 'n', from: 3.4, to: 4, tex: 'amber', h: 8 }
    ]
  });
  stairs('platform stairs', [-6, -14, -4.6, -11], 'n', chamberFloor, 3, { ceiling: 7, wall: 'rust', floorTex: 'grate', ceilingTex: 'ceil' });

  // the coolant loop: a half ring bowing out of the chamber's east wall and back in
  const loop = { floor: chamberFloor, ceiling: chamberFloor + 2.8, wall: 'pipesH', floorTex: 'grate', ceilingTex: 'ceil', tile: [2.4, 2.8] };
  room('loop north door', [8, -21.4, 8.4, -19.8], { floor: chamberFloor, ceiling: chamberFloor + 2.5, ...door });
  room('loop south door', [8, -12.2, 8.4, -10.6], { floor: chamberFloor, ceiling: chamberFloor + 2.5, ...door });
  curvedHall(lib, 'coolant loop', 8.4, -16, 3.6, 5.6, 90, -90, 6, { ...loop, outer: { tex: 'pipes', w: 1.6, h: 3 } });

  // behind the core: the coolant tunnel to the transit lift, a round valve room off its west side
  room('tunnel door', [0, -24, 2, -23.6], { floor: chamberFloor, ceiling: chamberFloor + 2.5, ...door });
  room('coolant tunnel', [-0.2, -31, 2.2, -24], {
    ...loop,
    deco: [{ side: 'e', from: -28, to: -27.4, tex: 'warn', h: 2.8 }]
  });
  room('valve door', [-0.6, -28.3, -0.2, -26.7], { floor: chamberFloor, ceiling: chamberFloor + 2.5, ...door });
  roundRoom(lib, 'valve room', -4.1, -27.5, 3.5, 12, {
    floor: chamberFloor, ceiling: chamberFloor + 3.5, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2, 2],
    sides: { n: { tex: 'dials', h: 2 }, w: { tex: 'tank', w: 1, h: 2 }, s: { tex: 'panel', h: 3 } }
  });
  room('transit lift', [0, -33.6, 2, -31], { floor: chamberFloor, ceiling: chamberFloor + 2.8, ...lift });

  return shipLevel(lib, {
    title: 'REACTOR',
    objective: 'Clear the reactor, then reach the transit lift behind the core',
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
      { x: 6, y: 3, z: -5, radius: 8, color: 'FF8030', intensity: 1.25 },
      { x: 1, y: 2.5, z: -16.6, radius: 14, color: '60E0FF', intensity: 1.7 },
      { x: -4.8, y: 2.6, z: -16.3, radius: 7, color: 'FFD8A0', intensity: 1.1 },
      { x: 5, y: 5, z: -12, radius: 9, color: 'FF9040', intensity: 0.9 },
      { x: 1, y: 1.4, z: -27.5, radius: 7, color: 'FF3020', intensity: 1.5 },
      { x: 1, y: 1.4, z: -32.3, radius: 6, color: '60FFB0', intensity: 1.4 },
      { x: -5.7, y: 3.4, z: -2.8, radius: 9, color: 'FFB060', intensity: 1.2 },
      { x: 12.4, y: 1.4, z: -13.4, radius: 6, color: '60E0FF', intensity: 1.2 },
      { x: 12.4, y: 1.4, z: -18.6, radius: 6, color: 'FF8030', intensity: 1.1 },
      { x: -4.1, y: 2.2, z: -27.5, radius: 7, color: 'FF3020', intensity: 1.3 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: 7.8, z: -5.8 },
      { type: 'ammo', x: -0.2, z: -2 },
      { type: 'health', x: 5, z: -3.6 },
      { type: 'regen', x: -5.2, z: -17.8, floor: 0.5 },
      { type: 'ammo', x: 6.5, z: -20, floor: -1 },
      { type: 'health', x: 1, z: -26, floor: -1 },
      { type: 'ammo', x: -9, z: -2.8 },
      { type: 'health', x: -5.7, z: 0.6 },
      { type: 'health', x: 13, z: -16, floor: -1 },
      { type: 'ammo', x: -6.8, z: -27.5, floor: -1 },
      // boxes of one gun's ammo
      { type: 'ammo', weapon: 'machinegun', x: 1, z: -5 },
      { type: 'ammo', weapon: 'rifle', x: -3, z: -12, floor: -1 },
      { type: 'ammo', weapon: 'shotgun', x: 5, z: -4 },
      { type: 'ammo', weapon: 'machinegun', x: 10.7, z: -20, floor: -1 }
    ],
    drones: [
      { x: 1, y: 1.8, z: -5, type: 'rammer' },
      { x: 5, y: 2.6, z: -4 },
      { x: -3, y: 2.5, z: -12 },
      { x: 5, y: -0.25, z: -15, type: 'heavy' },
      { x: -2, y: 3.5, z: -21 },
      { x: 4, y: 4, z: -21 },
      { x: -4.8, y: 2.8, z: -16.3 },
      { x: 1, y: 0.6, z: -28, type: 'rammer' },
      { x: -5.7, y: 2.4, z: -4.6 },
      { x: -8.6, y: 1.6, z: -1, type: 'rammer' },
      { x: 12.4, y: 0.8, z: -14 },
      { x: 11.4, y: 0.6, z: -19.4, type: 'rammer' },
      { x: -4.1, y: -0.25, z: -28.6, type: 'heavy' }
    ],
    tour: [
      [1, 1.6, 0, 0], [1, -2.2, 0, 2], [1, -2.2, 90, 1], [-5.7, -2.2, 90, 3], [-5.7, -2.2, -90, 2],
      [1, -2.2, -90, 3], [1, -2.2, 0, 1], [1, -5.2, 0, 1.5], [1, -5.2, -90, 1.5], [5.5, -5, -90, 2], [5.5, -5, 90, 2],
      [1, -5.2, 90, 2], [1, -5.2, 0, 1], [1, -11, 0, 2.5], [1, -11, 45, 1.5], [-3.5, -12.5, 90, 2],
      [-5.3, -12.5, 0, 1.2], [-5.3, -16.3, 0, 3], [-5.3, -16.3, -90, 1.5], [-3, -20, 0, 2.5],
      [1, -22, -90, 2], [5, -19, 180, 2], [5, -12, 180, 2.5], [7.2, -11.4, -105, 1], [8.4, -11.4, -90, 0.8],
      [10.7, -12, -75, 1.2], [12.4, -13.7, -45, 1.2], [13, -16, -15, 1.2], [12.4, -18.3, 15, 1.2], [10.7, -20, 45, 1.2],
      [8.4, -20.6, 75, 1.2], [6.5, -20.6, 90, 1], [1, -22.6, 70, 2.7], [1, -22.6, 0, 1], [1, -27.5, 0, 2.2],
      [1, -27.5, 90, 1], [-4.1, -27.5, 90, 2.5], [-4.1, -27.5, -90, 2], [1, -27.5, -90, 2.5], [1, -27.5, 0, 1],
      [1, -32.3, 0, 2.5], [1, -32.3, 180, 2]
    ]
  });
};
