// Level 3: the habitat ring. Off the freight lift along a concourse into the atrium, a
// garden under a glass roof; the hydroponics bay (planter beds under grow lights) to the west,
// the lab (a bench, a specimen tank) to the east, and north past the crew quarters to the
// service shaft (the exit), down to the coolant tunnels. West off the concourse, a passage to
// the octagonal commons, and the ring walk curving from it up to the observatory, a round dome
// under a glass roof, whose east door comes back into the hydroponics bay.
const { shipLevel, octagon, roundRoom, curvedHall } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area } = lib;
  const lift = { wall: 'liftWall', floorTex: 'pad', ceilingTex: 'lightCeil', tile: [1.3, 2.8] };
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceilGrid' };

  room('freight lift', [0, 0, 2, 2.6], { floor: 0, ceiling: 2.8, ...lift });
  room('lift door', [0.2, -0.4, 1.8, 0], { floor: 0, ceiling: 2.5, ...door });
  room('concourse', [-0.6, -6, 2.6, -0.4], {
    floor: 0, ceiling: 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3],
    deco: [{ side: 'w', from: -4.4, to: -2.4, tex: 'comp1', h: 3 }]
  });

  // west off the concourse: a passage to the commons, an octagon
  room('commons door', [-1, -2.2, -0.6, -0.6], { floor: 0, ceiling: 2.6, ...door });
  room('commons passage', [-4, -2.2, -1, -0.6], { floor: 0, ceiling: 2.8, wall: 'ribs', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [1.2, 2.8] });
  octagon(lib, 'commons', [-11.6, -5.4, -4, 1.4], 1.6, {
    floor: 0, ceiling: 3.2, wall: 'trim', floorTex: 'floor', ceilingTex: 'ceilGrid', tile: [2.5, 3.2],
    sides: { n: { tex: 'comp2' }, ne: { tex: 'monitor' }, sw: { tex: 'comp1' } }
  });
  // the ring walk: a quarter of the ring, curving from the commons north to the observatory
  room('ring door', [-12, -3.6, -11.6, -2], { floor: 0, ceiling: 2.6, ...door });
  curvedHall(lib, 'ring walk', -12, -7.5, 3.6, 6, 90, 180, 4, {
    floor: 0, ceiling: 2.8, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 2.8],
    outer: { tex: 'ribs' }
  });
  // the observatory: a twelve-sided dome with a glass roof onto the stars
  room('dome door', [-17.7, -7.9, -16.1, -7.5], { floor: 0, ceiling: 2.6, ...door });
  roundRoom(lib, 'observatory', -16.9, -12.4, 4.5, 12, {
    floor: 0, ceiling: 5, wall: 'trim', floorTex: 'grate', ceilingTex: 'roof', tile: [2.5, 2.5],
    sides: { n: { tex: 'grow' }, w: { tex: 'monitor' } }
  });
  room('observatory door', [-12.4, -13.2, -12, -11.6], { floor: 0, ceiling: 2.6, ...door });

  // the atrium: a glass roof onto the stars, ringed by 6 m walls
  area('atrium', [-4, -15, 6, -6], {
    floor: 0, ceiling: 6, wall: 'trim', floorTex: 'floor', ceilingTex: 'roof', tile: [2.5, 3],
    blocks: [
      { name: 'garden', rect: [0, -12, 2, -9], top: 0.8, wall: 'planter', w: 1.5, topTex: 'leaves' }
    ],
    deco: [
      { side: 'n', from: -2.6, to: -2, tex: 'grow', h: 6 },
      { side: 'n', from: 4, to: 4.6, tex: 'grow', h: 6 }
    ]
  });

  // hydroponics, west
  room('hydro door', [-4.4, -11.4, -4, -9.8], { floor: 0, ceiling: 2.6, ...door });
  area('hydroponics', [-12, -14.4, -4.4, -6.6], {
    floor: 0, ceiling: 3.5, wall: 'wall', floorTex: 'grate', ceilingTex: 'growCeil', tile: [2, 3.5],
    blocks: [
      { name: 'beds north', rect: [-11.6, -14.4, -5, -13.2], top: 0.9, wall: 'planter', w: 1.1, topTex: 'leaves' },
      { name: 'beds south', rect: [-11.6, -7.8, -5, -6.6], top: 0.9, wall: 'planter', w: 1.1, topTex: 'leaves' }
    ],
    deco: [
      { side: 'n', from: -10, to: -7.8, tex: 'grow', w: 1.1, h: 3.5 },
      { side: 'w', from: -10.6, to: -8.6, tex: 'comp2', h: 3.5 }
    ]
  });

  // the lab, east
  room('lab door', [6, -11.4, 6.4, -9.8], { floor: 0, ceiling: 2.6, ...door });
  area('lab', [6.4, -14, 12.4, -7], {
    floor: 0, ceiling: 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3],
    blocks: [
      { name: 'bench', rect: [7, -14, 10.6, -13.2], top: 1, wall: 'bench', w: 1.2, topTex: 'benchTop' },
      { name: 'specimen tank', rect: [11, -8.4, 12.4, -7], top: 2.4, wall: 'specimen', w: 1.4, topTex: 'benchTop' }
    ],
    deco: [
      { side: 'e', from: -12.4, to: -10.4, tex: 'monitor', h: 3 },
      { side: 's', from: 7, to: 9, tex: 'comp2', h: 3 }
    ]
  });

  // north: the crew corridor, the quarters off it, and the service shaft
  room('north door', [0, -15.4, 2, -15], { floor: 0, ceiling: 2.6, ...door });
  room('crew corridor', [-0.2, -22, 2.2, -15.4], { floor: 0, ceiling: 2.8, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 2.8] });
  room('quarters door', [2.2, -20, 2.6, -18.4], { floor: 0, ceiling: 2.5, ...door });
  area('crew quarters', [2.6, -22, 7, -16.4], {
    floor: 0, ceiling: 2.8, wall: 'trim', floorTex: 'floor', ceilingTex: 'ceilGrid', tile: [2.5, 2.8],
    blocks: [
      { name: 'bunk', rect: [5.8, -22, 7, -19.6], top: 0.6, wall: 'bunk', w: 1.2, topTex: 'benchTop' }
    ]
  });
  room('service shaft', [0.2, -24.6, 2.2, -22], { floor: 0, ceiling: 2.8, ...lift });

  return shipLevel(lib, {
    title: 'HABITAT RING',
    objective: 'Clear the habitat, then take the service shaft down to the coolant tunnels',
    defaults: { wallTileWidth: 2.5, wallTileHeight: 2.5, floorTileSize: 2, ceilingTileSize: 2 },
    textures: {
      wall: 'tile192', trim: 'tile187', hazard: 'tile30', planter: 'tile176', grow: 'lightstripe6',
      specimen: 'light7', bench: 'tile215', bunk: 'tile152', comp1: 'tile210', comp2: 'tile213', monitor: 'monitor',
      floor: 'tile138', grate: 'tile105', ceilGrid: 'tile167', lightCeil: 'lightile14', growCeil: 'lightile12',
      leaves: 'alienpipe', benchTop: 'tile1510', ribs: 'tile154', liftWall: 'tile339', pad: 'teleport_light', roof: 'glass_roof'
    },
    player: { x: 1, z: 1.6, heading: 0 },
    exit: 'service shaft',
    ambient: { color: '8098A0', intensity: 0.43 },
    lights: [
      { x: 1, y: 2.6, z: -3, radius: 9, color: 'E0F0FF', intensity: 1.1 },
      { x: 1, y: 5, z: -10.5, radius: 13, color: 'D0FFE0', intensity: 1.25 },
      { x: -8.2, y: 3.2, z: -10.5, radius: 9, color: '80FF90', intensity: 1.4 },
      { x: 9.4, y: 2.7, z: -10.5, radius: 9, color: 'C0E0FF', intensity: 1.25 },
      { x: 1, y: 2.5, z: -18.5, radius: 8, color: 'E0F0FF', intensity: 1.0 },
      { x: 4.8, y: 2.5, z: -19.2, radius: 7, color: 'FFD8A0', intensity: 1.1 },
      { x: 1.2, y: 2.5, z: -23.3, radius: 6, color: '60FFB0', intensity: 1.4 },
      { x: -2.5, y: 2.5, z: -1.4, radius: 5, color: 'E0F0FF', intensity: 1.0 },
      { x: -7.8, y: 2.9, z: -2, radius: 9, color: 'FFD8A0', intensity: 1.2 },
      { x: -15.4, y: 2.5, z: -4.1, radius: 7, color: '8CA8E0', intensity: 1.1 },
      { x: -16.9, y: 4.5, z: -12.4, radius: 10, color: 'A0B8FF', intensity: 1.2 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: 5, z: -21.2 },
      { type: 'ammo', x: -3.4, z: -14.4 },
      { type: 'health', x: -6, z: -10 },
      { type: 'regen', x: -11.5, z: -9.2 },
      { type: 'key', color: 'blue', x: 11.8, z: -11 },
      { type: 'ammo', x: 4, z: -17 },
      { type: 'health', x: -10.4, z: 0.2 },
      { type: 'ammo', x: -13.8, z: -3.1 },
      { type: 'health', x: -20.6, z: -12.4 },
      // a gun, and boxes of one gun's ammo
      { type: 'weapon', weapon: 'machinegun', x: 1, z: -4 },
      { type: 'ammo', weapon: 'shotgun', x: 4.4, z: -18 },
      { type: 'ammo', weapon: 'rifle', x: 9, z: -9 },
      { type: 'ammo', weapon: 'shotgun', x: -5.2, z: -4.2 }
    ],
    // north to the crew deck and the service shaft needs the blue keycard, from the lab
    doors: [{ room: 'north door', key: 'blue' }],
    drones: [
      { x: 1, y: 1.8, z: -4 },
      { x: -2.5, y: 3, z: -8 },
      { x: 4, y: 0.75, z: -13, type: 'heavy' },
      { x: -8, y: 2.2, z: -9 },
      { x: -10, y: 2.2, z: -11.5, type: 'rammer' },
      { x: 9, y: 2, z: -9 },
      { x: 11.4, y: 2, z: -12 },
      { x: 4.4, y: 1.8, z: -18 },
      { x: 1, y: 1.8, z: -20.5, type: 'rammer' },
      { x: -7.8, y: 2, z: -2 },
      { x: -9.6, y: 1.6, z: -3.6, type: 'rammer' },
      { x: -15.4, y: 1.6, z: -4.1 },
      { x: -16.9, y: 3, z: -14 },
      { x: -18.4, y: 0.75, z: -11, type: 'heavy' }
    ],
    tour: [
      [1, 1.6, 0, 0], [1, -1.4, 0, 2], [1, -1.4, 90, 1], [-2.5, -1.4, 90, 2], [-7.8, -1.4, 90, 2.5],
      [-12, -2.7, 70, 2], [-13.84, -3.06, 45, 1], [-15.39, -4.11, 25, 1], [-16.43, -5.66, 10, 1],
      [-16.9, -11.4, 0, 2.5], [-16.9, -11.4, 180, 2], [-16.9, -11.4, -90, 1.5], [-10.6, -12.4, -90, 2.5],
      [-8.2, -10.4, -90, 1.5], [-6, -10.6, -90, 1], [-6, -10.6, -45, 1],
      [3.5, -13.5, -90, 3], [5.4, -10.6, -90, 1.5], [8, -10.6, -90, 2], [9.4, -10.4, 0, 1.5], [9.4, -10.4, 180, 2],
      [7, -10.6, 90, 1.5], [1, -14, 0, 2.5], [1, -18.8, 0, 2], [1, -18.8, -90, 1.5], [4.2, -19, -90, 1.5],
      [4.2, -19, 90, 2], [1, -18.8, 0, 1.5], [1.2, -23.3, 0, 2], [1.2, -23.3, 180, 2]
    ]
  });
};
