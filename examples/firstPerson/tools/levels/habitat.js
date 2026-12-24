// Level 3: the habitat ring, in three stretches, each harder than the last.
// 1. Off the freight lift along a concourse, west down a passage to the octagonal commons, and
//    the ring walk curving from it up to the observatory, a round dome under a glass roof (the
//    yellow keycard).
// 2. Through the observatory's locked east door, a bent hall to the hydroponics bay (planter
//    beds under grow lights), the garden walk to the atrium (a garden under a glass roof), and an
//    L-shaped passage east, ramping down to the lab (a bench, a specimen tank, the blue keycard).
// 3. Through the atrium's locked north door, a ramp up to the crew corridor, past the crew quarters to the
//    galley, a walk round to the barricaded mess hall, and the service shaft (the exit) off it,
//    down to the coolant tunnels.
const { shipLevel, octagon, roundRoom, curvedHall } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, ramp } = lib;
  const labFloor = -1.5;
  const crewDeck = 1.2;
  const lift = { wall: 'liftWall', floorTex: 'pad', ceilingTex: 'lightCeil', tile: [1.3, 2.8] };
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceilGrid' };
  const hall = { floor: 0, ceiling: 2.8, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 2.8] };
  const deckHall = { ...hall, floor: crewDeck, ceiling: crewDeck + 2.8 };

  room('freight lift', [0, 0, 2, 2.6], { floor: 0, ceiling: 2.8, ...lift });
  room('lift door', [0.2, -0.4, 1.8, 0], { floor: 0, ceiling: 2.5, ...door });
  room('concourse', [-0.6, -6, 2.6, -0.4], {
    floor: 0, ceiling: 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3],
    deco: [{ side: 'w', from: -6, to: -4, tex: 'comp1', h: 3 }]
  });

  // west off the concourse: a passage to the commons, an octagon
  room('commons door', [-1, -2.4, -0.6, -0.8], { floor: 0, ceiling: 2.6, ...door });
  room('commons passage', [-8, -2.7, -1, -0.5], { floor: 0, ceiling: 2.8, wall: 'ribs', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [1.2, 2.8] });
  octagon(lib, 'commons', [-15.6, -5.4, -8, 1.4], 1.6, {
    floor: 0, ceiling: 3.2, wall: 'trim', floorTex: 'floor', ceilingTex: 'ceilGrid', tile: [2.5, 3.2],
    sides: { n: { tex: 'comp2' }, ne: { tex: 'monitor' }, sw: { tex: 'comp1' } }
  });
  // the ring walk: a quarter of the ring, curving from the commons north to the observatory
  room('ring door', [-16, -3.6, -15.6, -2], { floor: 0, ceiling: 2.6, ...door });
  curvedHall(lib, 'ring walk', -16, -7.5, 3.6, 6, 90, 180, 4, { ...hall, outer: { tex: 'ribs' } });
  // the observatory: a twelve-sided dome with a glass roof onto the stars
  room('dome door', [-21.7, -7.9, -20.1, -7.5], { floor: 0, ceiling: 2.6, ...door });
  roundRoom(lib, 'observatory', -20.9, -12.4, 4.5, 12, {
    floor: 0, ceiling: 5, wall: 'trim', floorTex: 'grate', ceilingTex: 'roof', tile: [2.5, 2.5],
    sides: { n: { tex: 'grow' }, w: { tex: 'monitor' } }
  });

  // locked (yellow): the observatory's east door, a bent hall down to hydroponics
  room('observatory door', [-16.4, -13.2, -16, -11.6], { floor: 0, ceiling: 2.6, ...door });
  room('hydro hall 1', [-16, -13.2, -12.8, -11], hall);
  room('hydro hall 2', [-12.8, -13.2, -10.6, -8.2], { ...hall, wall: 'ribs', tile: [1.2, 2.8] });
  room('hydro door', [-10.6, -10.4, -10.2, -8.8], { floor: 0, ceiling: 2.6, ...door });
  area('hydroponics', [-10.2, -14.4, -2.6, -6.6], {
    floor: 0, ceiling: 3.5, wall: 'wall', floorTex: 'grate', ceilingTex: 'growCeil', tile: [2, 3.5],
    blocks: [
      { name: 'beds north', rect: [-9.8, -14.4, -3.2, -13.2], top: 0.9, wall: 'planter', w: 1.1, topTex: 'leaves' },
      { name: 'beds south', rect: [-9.8, -7.8, -3.2, -6.6], top: 0.9, wall: 'planter', w: 1.1, topTex: 'leaves' }
    ],
    deco: [{ side: 'n', from: -8.2, to: -6, tex: 'grow', w: 1.1, h: 3.5 }]
  });

  // the garden walk: east, then north to the atrium
  room('garden door', [-2.6, -11.4, -2.2, -9.8], { floor: 0, ceiling: 2.6, ...door });
  room('garden walk 1', [-2.2, -11.6, 3, -9.4], hall);
  room('garden walk 2', [3, -16, 5.2, -9.4], { ...hall, deco: [{ side: 'w', from: -15, to: -13, tex: 'comp1', h: 2.8 }] });
  room('atrium door', [5.2, -15.8, 5.6, -14.2], { floor: 0, ceiling: 2.6, ...door });
  // the atrium: a glass roof onto the stars, ringed by 6 m walls
  area('atrium', [5.6, -20, 15.6, -11], {
    floor: 0, ceiling: 6, wall: 'trim', floorTex: 'floor', ceilingTex: 'roof', tile: [2.5, 3],
    blocks: [
      { name: 'garden', rect: [9.6, -17, 11.6, -14], top: 0.8, wall: 'planter', w: 1.5, topTex: 'leaves' }
    ],
    deco: [
      { side: 'n', from: 7, to: 7.6, tex: 'grow', h: 6 },
      { side: 'n', from: 13.6, to: 14.2, tex: 'grow', h: 6 }
    ]
  });

  // the lab, east round an L-shaped passage and down its ramp
  room('lab door', [15.6, -14, 16, -12.4], { floor: 0, ceiling: 2.6, ...door });
  room('lab passage 1', [16, -14.2, 22, -12], hall);
  ramp('lab ramp', [19.8, -12, 22, -6], 'n', labFloor, 0, { ...hall, ceiling: labFloor + 2.8, headroom: 2.8, wall: 'ribs', tile: [1.2, 2.8] });
  area('lab', [18, -6, 24, 1], {
    floor: labFloor, ceiling: labFloor + 3.4, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3.4],
    blocks: [
      { name: 'bench', rect: [18, -5, 18.8, -1.4], top: 1, wall: 'bench', w: 1.2, topTex: 'benchTop' },
      { name: 'specimen tank', rect: [22.6, -0.4, 24, 1], top: 2.4, wall: 'specimen', w: 1.4, topTex: 'benchTop' }
    ],
    deco: [
      { side: 'e', from: -5, to: -3, tex: 'monitor', h: 3.4 },
      { side: 's', from: 18.6, to: 20.6, tex: 'comp2', h: 3.4 }
    ]
  });

  // locked (blue): north off the atrium, a ramp up to the crew corridor and the quarters off it
  room('north door', [9.6, -20.4, 11.6, -20], { floor: 0, ceiling: 2.6, ...door });
  ramp('crew ramp', [9.4, -24, 11.8, -20.4], 'n', 0, crewDeck, { ...hall, ceiling: 2.8, headroom: 2.8 });
  room('crew corridor', [9.4, -28, 11.8, -24], deckHall);
  room('quarters door', [11.8, -26, 12.2, -24.4], { floor: crewDeck, ceiling: crewDeck + 2.5, ...door });
  area('crew quarters', [12.2, -28, 16.6, -22.4], {
    floor: crewDeck, ceiling: crewDeck + 2.8, wall: 'trim', floorTex: 'floor', ceilingTex: 'ceilGrid', tile: [2.5, 2.8],
    blocks: [
      { name: 'bunk', rect: [15.4, -28, 16.6, -25.6], top: 0.6, wall: 'bunk', w: 1.2, topTex: 'benchTop' }
    ]
  });
  // the galley, a walk west and north round to the mess hall, the service shaft off it
  room('galley door', [9.6, -28.4, 11.6, -28], { floor: crewDeck, ceiling: crewDeck + 2.6, ...door });
  area('galley', [6, -35, 15, -28.4], {
    floor: crewDeck, ceiling: crewDeck + 3.2, wall: 'wall', floorTex: 'floor', ceilingTex: 'ceilGrid', tile: [2, 3.2],
    blocks: [
      { name: 'counter', rect: [10, -35, 14.4, -34.2], top: 1, wall: 'bench', w: 1.2, topTex: 'benchTop' }
    ],
    deco: [{ side: 'n', from: 6.6, to: 9, tex: 'comp2', h: 3.2 }]
  });
  room('galley west door', [5.6, -32.6, 6, -31], { floor: crewDeck, ceiling: crewDeck + 2.6, ...door });
  room('mess walk 1', [2, -32.8, 5.6, -30.6], deckHall);
  room('mess walk 2', [-0.2, -36, 2, -30.6], { ...deckHall, wall: 'ribs', tile: [1.2, 2.8] });
  room('mess door', [-0.6, -35.8, -0.2, -34.2], { floor: crewDeck, ceiling: crewDeck + 2.6, ...door });
  area('mess hall', [-8.6, -38, -0.6, -29], {
    floor: crewDeck, ceiling: crewDeck + 3.4, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2.5, 3.4],
    blocks: [
      { name: 'serving line', rect: [-7, -38, -2.6, -37.2], top: 1, wall: 'bench', w: 1.2, topTex: 'benchTop' }
    ],
    deco: [{ side: 's', from: -7, to: -5, tex: 'monitor', h: 3.4 }]
  });
  room('shaft door', [-9, -34.2, -8.6, -32.6], { floor: crewDeck, ceiling: crewDeck + 2.5, ...door });
  room('service shaft', [-11.4, -34.8, -9, -32], { floor: crewDeck, ceiling: crewDeck + 2.8, ...lift });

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
      { x: -4.5, y: 2.5, z: -1.6, radius: 6, color: 'E0F0FF', intensity: 1.0 },
      { x: -11.8, y: 2.9, z: -2, radius: 9, color: 'FFD8A0', intensity: 1.2 },
      { x: -19.4, y: 2.5, z: -4.1, radius: 7, color: '8CA8E0', intensity: 1.1 },
      { x: -20.9, y: 4.5, z: -12.4, radius: 10, color: 'A0B8FF', intensity: 1.2 },
      { x: -12.6, y: 2.5, z: -11.6, radius: 6, color: '80FF90', intensity: 1.0 },
      { x: -6.4, y: 3.2, z: -10.5, radius: 9, color: '80FF90', intensity: 1.4 },
      { x: 2.5, y: 2.5, z: -11, radius: 7, color: 'E0F0FF', intensity: 1.0 },
      { x: 10.6, y: 5, z: -15.5, radius: 13, color: 'D0FFE0', intensity: 1.25 },
      { x: 20.4, y: 2.5, z: -11, radius: 7, color: 'C0E0FF', intensity: 1.0 },
      { x: 21, y: 1.4, z: -2.5, radius: 9, color: 'C0E0FF', intensity: 1.25 },
      { x: 10.6, y: 3.6, z: -24.4, radius: 8, color: 'E0F0FF', intensity: 1.0 },
      { x: 14.4, y: 3.7, z: -25.2, radius: 7, color: 'FFD8A0', intensity: 1.1 },
      { x: 10.5, y: 4.1, z: -31.5, radius: 9, color: 'FFD8A0', intensity: 1.15 },
      { x: 1.6, y: 3.7, z: -32.6, radius: 7, color: 'E0F0FF', intensity: 1.0 },
      { x: -4.6, y: 4.3, z: -33.5, radius: 10, color: 'FFB090', intensity: 1.2 },
      { x: -10.2, y: 3.7, z: -33.4, radius: 6, color: '60FFB0', intensity: 1.4 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: 14.6, z: -27.2, floor: 1.2 },
      // 1: concourse, commons, ring walk (the machine gun, past the commons' fight), observatory
      { type: 'weapon', weapon: 'machinegun', x: -20.4, z: -6 },
      { type: 'ammo', weapon: 'shotgun', x: -9.2, z: -4.2 },
      { type: 'health', x: -14.4, z: 0.2 },
      { type: 'ammo', x: -17.8, z: -3.1 },
      { type: 'health', x: -24.6, z: -12.4 },
      { type: 'key', color: 'yellow', x: -23.5, z: -15.2 },
      // 2: hydroponics (a breather), atrium, lab
      { type: 'health', x: -4, z: -10 },
      { type: 'ammo', x: -8, z: -10.5 },
      { type: 'ammo', x: 6.2, z: -19.4 },
      { type: 'regen', x: 21.8, z: -13.1 },
      { type: 'ammo', weapon: 'rifle', x: 21, z: -3 },
      { type: 'key', color: 'blue', x: 23.4, z: -3 },
      // 3: crew deck (a breather), galley, mess hall
      { type: 'health', x: 10.6, z: -22.5, floor: 0.7 },
      { type: 'ammo', x: 13.6, z: -23, floor: 1.2 },
      { type: 'ammo', weapon: 'shotgun', x: 14, z: -24, floor: 1.2 },
      { type: 'regen', x: 1.8, z: -33.6, floor: 1.2 },
      { type: 'ammo', x: 0.9, z: -31.4, floor: 1.2 }
    ],
    // the yellow keycard (observatory) opens the way to hydroponics; the blue (lab) the crew deck
    doors: [{ room: 'observatory door', key: 'yellow' }, { room: 'north door', key: 'blue' }],
    drones: [
      // 1: a drone, then two, then the observatory's three
      { x: 1, y: 1.8, z: -4 },
      { x: -11.8, y: 2, z: -2 },
      { x: -13.6, y: 1.6, z: -3.6, type: 'rammer' },
      { x: -19.4, y: 1.6, z: -4.1 },
      { x: -20.9, y: 3, z: -14 },
      { x: -22.4, y: 1.6, z: -11, type: 'rammer' },
      { x: -19, y: 1.6, z: -10, type: 'rammer' },
      // 2: a drone, two bobbers in the atrium, then the lab
      { x: -6, y: 2.2, z: -9.5 },
      { x: 8, y: 2.5, z: -13, type: 'bobber' },
      { x: 13.5, y: 2.5, z: -18, type: 'bobber' },
      { x: 20.9, y: 1, z: -9 },
      { x: 21, y: 0.5, z: -2.5, type: 'bobber' },
      { x: 22.5, y: 0.1, z: -4.5, type: 'rammer' },
      { x: 20, y: -0.75, z: -1, type: 'heavy' },
      // 3: a drone in the quarters, the galley, then the mess hall's barricade
      { x: 14, y: 3, z: -24 },
      { x: 8, y: 3.2, z: -31, type: 'bobber' },
      { x: 12.5, y: 2.8, z: -30, type: 'rammer' },
      { x: -4.6, y: 3.2, z: -35, type: 'gunner' },
      { x: -6.5, y: 1.95, z: -31.5, type: 'heavy' },
      { x: -3, y: 1.95, z: -32, type: 'heavy' }
    ],
    tour: [
      [1, 1.6, 0, 0], [1, -1.6, 0, 2], [1, -1.6, 90, 1], [-4.5, -1.6, 90, 2], [-11.8, -1.6, 90, 3],
      [-15.8, -2.8, 70, 2], [-17.84, -3.07, 45, 1], [-19.39, -4.11, 25, 1], [-20.43, -5.66, 10, 1],
      [-20.9, -11.4, 0, 2.5], [-20.9, -11.4, 180, 2], [-20.9, -11.4, -90, 1.5], [-16.2, -12.4, -90, 2],
      [-11.7, -12.1, -90, 2], [-11.7, -12.1, 180, 1], [-11.7, -9.6, 180, 1.5], [-11.7, -9.6, -90, 1],
      [-6.4, -10.4, -90, 2], [-6.4, -10.4, -45, 1], [-2.4, -10.6, -90, 2], [4.1, -10.5, -90, 2.5],
      [4.1, -10.5, 0, 1], [4.1, -15, 0, 2], [4.1, -15, -90, 1], [7, -15, -90, 1.5], [7, -15, 0, 1.5],
      [7, -12.6, -90, 1.5], [17, -13.1, -90, 3], [20.9, -13.1, -90, 1], [20.9, -13.1, 180, 1],
      [20.9, -6, 180, 2], [21, -2.5, 180, 1.5], [21, -2.5, -90, 1.5], [21, -2.5, 0, 1.5],
      [20.9, -13.1, 0, 3], [20.9, -13.1, 90, 1], [13, -13.1, 90, 2.5], [13, -13.1, 0, 1], [13, -19, 0, 2],
      [10.6, -19, 0, 1], [10.6, -24, 0, 2.5], [10.6, -25.2, -90, 1], [14, -25.2, -90, 1.5], [14, -25.2, 90, 1.5],
      [10.6, -25.2, 0, 1.5], [10.6, -31.5, 0, 2.5], [10.6, -31.8, 90, 1], [3.8, -31.8, 90, 2.5],
      [0.9, -31.8, 90, 1], [0.9, -31.8, 0, 1], [0.9, -35, 0, 1.5], [0.9, -35, 90, 1], [-4.6, -35, 90, 2],
      [-4.6, -35, 0, 1], [-4.6, -33.4, 90, 1], [-10.2, -33.4, 90, 2], [-10.2, -33.4, -90, 2]
    ]
  });
};
