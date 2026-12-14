// Level 4: the coolant tunnels, under the locked-down route to the reactor. Down the service
// shaft into a dark intake tunnel, a pump junction, the vent gallery off it to the west (radiation
// vents, and the red keycard), then a cold dogleg tunnel north and east to the turbine hall, sunk
// a step below, and the turbine access lift up to the reactor (the exit).
const { shipLevel } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, stairs } = lib;
  const hallFloor = -1;
  const lift = { wall: 'liftWall', floorTex: 'pad', ceilingTex: 'lightCeil', tile: [1.3, 2.8] };
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceil' };
  const tunnel = { floor: 0, ceiling: 2.6, wall: 'pipesH', floorTex: 'grate', ceilingTex: 'ceil', tile: [2.4, 2.6] };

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
    deco: [{ side: 'e', from: -12.6, to: -10.6, tex: 'dials', h: 2 }]
  });

  // the vent gallery, west: radiation vents along its walls, the red keycard at the far end
  room('vent door', [-3.4, -13.4, -3, -11.8], { floor: 0, ceiling: 2.5, ...door });
  area('vent gallery', [-12, -16, -3.4, -9], {
    floor: 0, ceiling: 4, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2.5, 2.5],
    blocks: [
      { name: 'vent stack', rect: [-12, -16, -10, -14], top: 3, wall: 'tank', w: 1, h: 1.5, topTex: 'grate' }
    ],
    deco: [
      { side: 'n', from: -8.6, to: -8, tex: 'vent', h: 4 },
      { side: 'n', from: -6, to: -5.4, tex: 'vent', h: 4 },
      { side: 's', from: -8.6, to: -8, tex: 'vent', h: 4 },
      { side: 's', from: -6, to: -5.4, tex: 'vent', h: 4 },
      { side: 'w', from: -12, to: -10, tex: 'panel', h: 4 }
    ]
  });

  // north, then a dogleg east: a cold tunnel to the turbine hall
  room('tunnel door', [0, -15.4, 2, -15], { floor: 0, ceiling: 2.5, ...door });
  room('cold tunnel', [-0.2, -24, 2.2, -15.4], {
    ...tunnel,
    deco: [{ side: 'w', from: -20, to: -19.4, tex: 'cold', h: 2.6 }]
  });
  room('dogleg', [2.2, -24, 8, -21.6], tunnel);
  room('east tunnel', [5.6, -32, 8, -24], {
    ...tunnel,
    deco: [{ side: 'e', from: -29, to: -28.4, tex: 'cold', h: 2.6 }]
  });

  // the turbine hall, a step down behind a red-keyed door
  room('turbine door', [5.8, -32.4, 7.8, -32], { floor: 0, ceiling: 2.5, ...door });
  stairs('hall steps', [5.8, -33.6, 7.8, -32.4], 's', hallFloor, 1, { wall: 'rust', floorTex: 'grate', ceilingTex: 'ceil', headroom: 3 });
  area('turbine hall', [0, -44, 12, -33.6], {
    floor: hallFloor, ceiling: 5, wall: 'rust', floorTex: 'plate', ceilingTex: 'ceil', tile: [2.5, 2.5],
    blocks: [
      { name: 'turbine west', rect: [0, -42, 2.4, -36], top: 1.6, wall: 'pump', w: 2.4, topTex: 'grate' },
      { name: 'turbine east', rect: [9.6, -42, 12, -36], top: 1.6, wall: 'pump', w: 2.4, topTex: 'grate' }
    ],
    deco: [
      { side: 'n', from: 2, to: 2.6, tex: 'amber', h: 6 },
      { side: 'n', from: 9.4, to: 10, tex: 'amber', h: 6 },
      { side: 'w', from: -36, to: -34, tex: 'dials', h: 2.5 }
    ]
  });
  room('turbine access', [5, -46.6, 7, -44], { floor: hallFloor, ceiling: hallFloor + 2.8, ...lift });

  return shipLevel(lib, {
    title: 'COOLANT TUNNELS',
    objective: 'Find the red keycard, clear the tunnels, then take the turbine access up to the reactor',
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
      { x: -7.5, y: 3, z: -12.5, radius: 9, color: '60FF40', intensity: 1.6 },
      { x: 1, y: 2.2, z: -20, radius: 7, color: '80C0FF', intensity: 1.2 },
      { x: 6.8, y: 2.2, z: -28, radius: 7, color: '80C0FF', intensity: 1.2 },
      { x: 6, y: 3.5, z: -39, radius: 12, color: 'FF9040', intensity: 1.4 },
      { x: 6, y: 1.4, z: -45.3, radius: 6, color: '60FFB0', intensity: 1.4 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: -9.2, z: -9.8 },
      { type: 'ammo', x: -2.4, z: -14.4 },
      { type: 'key', color: 'red', x: -9.5, z: -10 },
      { type: 'regen', x: -11.5, z: -12.5 },
      { type: 'health', x: 1, z: -22.5 },
      { type: 'ammo', x: 7.4, z: -25 },
      { type: 'health', x: 6, z: -36, floor: -1 },
      // boxes of one gun's ammo
      { type: 'ammo', weapon: 'machinegun', x: 4, z: -12.8 },
      { type: 'ammo', weapon: 'shotgun', x: -5, z: -15.4 },
      { type: 'ammo', weapon: 'rifle', x: 11, z: -43, floor: -1 }
    ],
    // the turbine hall needs the red keycard, from the vent gallery
    doors: [{ room: 'turbine door', key: 'red' }],
    drones: [
      { x: 1, y: 1.6, z: -6, type: 'rammer' },
      { x: -1.5, y: 2.6, z: -12 },
      { x: 3.5, y: 2.6, z: -11 },
      { x: -6, y: 2.8, z: -11 },
      { x: -9, y: 2.8, z: -14, type: 'rammer' },
      { x: 1, y: 1.6, z: -19 },
      { x: 6.8, y: 1.6, z: -27, type: 'rammer' },
      { x: 6, y: -0.25, z: -38, type: 'heavy' },
      { x: 4, y: 2.5, z: -42 },
      { x: 8, y: 2.5, z: -42 }
    ],
    tour: [
      [1, 1.6, 0, 0], [1, -9, 0, 3], [1, -12.5, 0, 1.5], [1, -12.5, 90, 1.5], [-6, -12.6, 90, 2],
      [-9, -12.6, 90, 1.5], [-9, -12.6, -90, 2], [1, -12.6, -90, 3], [1, -12.6, 0, 1], [1, -22.8, 0, 3],
      [1, -22.8, -90, 1.5], [6.8, -22.8, -90, 2], [6.8, -22.8, 0, 1], [6.8, -35, 0, 3.5], [6, -39, 0, 2],
      [6, -39, 90, 2], [6, -39, -90, 2], [6, -45.3, 0, 2.5], [6, -45.3, 180, 2]
    ]
  });
};
