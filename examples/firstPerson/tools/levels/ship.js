// Level 1: the freighter, a hauler from the Meridian's convoy that ARCHON's drones have taken.
// Through the airlock into the cargo bay, with a round cargo silo off its west side and a curved
// hall from the silo down to the lower halls, then east to the engine room and on into the
// octagonal aft hold. Up a flight from the hold to the crew deck, along the aft hall and round a
// curve to the med bay, or up from the lower hall to the crew deck (bunks, mess, med bay), up
// another to the bridge over the cargo bay, its window looking out over the launch pad. The bay
// door opens onto the pad, open to space behind a railing, where your shuttle waits; the pad is
// the exit, across to the Meridian. Props sit against the walls: one in the middle of a room cuts
// it into four rooms, which the walls stage pays for in every frame that sees them.
const { shipLevel, curvedHall, octagon, roundRoom } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, stairs, poly } = lib;
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceilGrid' };
  const hall = { wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil' };
  const crew = 3.5;
  const bridgeFloor = 7;

  // outside: the pad, behind a railing (a sill 1 m up) onto the space rooms
  room('launch pad', [-10, -24, 10, -10], {
    floor: 0, ceiling: 10, sky: true, wall: 'hull', floorTex: 'pad', tile: [2.5, 2.5],
    sides: { e: { openingBottom: 1 }, n: { openingBottom: 1 }, w: { openingBottom: 1 } },
    deco: [
      // light strips up the hull either side of the bay door
      { side: 's', from: -5.5, to: -5, tex: 'strip', h: 10 },
      { side: 's', from: 5, to: 5.5, tex: 'strip', h: 10 }
    ]
  });
  room('space north', [-10, -60, 10, -24], { floor: -20, ceiling: 20, sky: true, space: true });
  room('space east', [10, -24, 46, -10], { floor: -20, ceiling: 20, sky: true, space: true });
  room('space west', [-46, -24, -10, -10], { floor: -20, ceiling: 20, sky: true, space: true });

  room('bay door', [-3, -10, 3, -9.5], { floor: 0, ceiling: 5, ...door });
  area('cargo bay', [-6, -9.5, 6, 0], {
    floor: 0, ceiling: 7, wall: 'wall', floorTex: 'deck', ceilingTex: 'ceilGrid',
    blocks: [
      { name: 'bay crates', rect: [-6, -2.4, -4.8, -1.2], top: 1.2, wall: 'crateG', topTex: 'deck' },
      { name: 'bay crate stack', rect: [-6, -1.2, -4.8, 0], top: 2.4, wall: 'crateG', w: 1.2, h: 1.2, topTex: 'deck' },
      { name: 'bay container', rect: [-6, -9.5, -4.8, -7.1], top: 2.4, wall: 'hull', w: 2.4, topTex: 'deck' }
    ],
    deco: [
      { side: 'n', from: -3.6, to: -3.1, tex: 'strip', h: 7 },
      { side: 'n', from: 3.1, to: 3.6, tex: 'strip', h: 7 },
      { side: 's', from: -4, to: -2, tex: 'pipes', h: 2.5 },
      { side: 'e', from: -8.5, to: -6.5, tex: 'pipes', h: 2.5 },
      { side: 'e', from: -3.5, to: -3, tex: 'strip', h: 7 }
    ]
  });
  room('airlock door', [6, -5.8, 6.4, -4.2], { floor: 0, ceiling: 2.5, ...door });
  room('airlock', [6.4, -7, 9.4, -3], {
    floor: 0, ceiling: 3, wall: 'trim', floorTex: 'grate', ceilingTex: 'lightCeil',
    deco: [{ side: 'e', from: -6, to: -4, tex: 'hatch', h: 3 }]
  });
  room('bay aft door', [3.2, 0, 4.8, 0.4], { floor: 0, ceiling: 2.5, ...door });
  // the cargo silo off the bay's west side, and a curved hall from its south side round to the
  // lower hall west
  room('silo door', [-6.4, -5.6, -6, -4], { floor: 0, ceiling: 2.8, ...door });
  roundRoom(lib, 'cargo silo', -11.4, -4.8, 5, 12, {
    floor: 0, ceiling: 7, wall: 'trim', floorTex: 'deck', ceilingTex: 'ceilGrid', tile: [2, 3.5],
    sides: { w: { tex: 'pipes', h: 2.5 }, n: { tex: 'strip', h: 7 } }
  });
  room('silo aft door', [-12.2, 0.2, -10.6, 0.6], { floor: 0, ceiling: 2.5, ...door });
  curvedHall(lib, 'silo bend', -6.4, 0.6, 3.6, 5.8, 180, 90, 4, {
    floor: 0, ceiling: 3, ...hall, tile: [1.4, 3]
  });
  room('silo bend door', [-6.4, 4.2, -6, 5.8], { floor: 0, ceiling: 2.5, ...door });

  // the lower deck
  room('lower hall', [2.8, 0.4, 5.2, 6], { floor: 0, ceiling: 3, ...hall,
    deco: [{ side: 'e', from: 4.2, to: 5.6, tex: 'comp1', h: 3 }] });
  room('lower hall west', [-6, 3.6, 2.8, 6], { floor: 0, ceiling: 3, ...hall,
    deco: [
      { side: 'n', from: -5, to: -3, tex: 'comp1', h: 3 },
      { side: 'n', from: 0, to: 0.5, tex: 'strip', h: 3 },
      { side: 's', from: -1, to: 1, tex: 'monitor', h: 3 }
    ] });
  room('engine door', [5.2, 2, 5.6, 3.6], { floor: 0, ceiling: 2.5, ...door });
  area('engine room', [5.6, 0.4, 15.6, 8.4], {
    floor: 0, ceiling: 6, wall: 'trim', floorTex: 'grate', ceilingTex: 'ceilGrid', tile: [2.5, 3],
    blocks: [
      // the engine core, floor to ceiling
      { rect: [13.6, 0.4, 15.6, 3.2], wall: 'core', w: 2.8, h: 3 },
      { name: 'engine pump', rect: [12, 7.2, 14.4, 8.4], top: 2, wall: 'pump', w: 2.4, topTex: 'grate' },
      { name: 'engine tank', rect: [14.4, 7.2, 15.6, 8.4], top: 2.8, wall: 'pump', w: 1.2, h: 1.4, topTex: 'grate' }
    ],
    deco: [
      { side: 'n', from: 6.4, to: 13.6, tex: 'pipes', w: 2.4, h: 2.5 },
      { side: 'e', from: 4.6, to: 5.2, tex: 'strip', h: 6 },
      { side: 's', from: 7, to: 9.4, tex: 'pipes', h: 2.5 }
    ]
  });

  // the aft hold, an octagon east of the engine room, and a flight up from it to the crew deck
  room('hold door', [15.6, 4.4, 16, 6], { floor: 0, ceiling: 2.8, ...door });
  octagon(lib, 'aft hold', [16, -1, 28, 10], 3, {
    floor: 0, ceiling: 6, wall: 'wall', floorTex: 'deck', ceilingTex: 'ceilGrid', tile: [2.5, 3],
    sides: { e: { tex: 'hatch', w: 5, h: 5 }, n: { tex: 'pipes', h: 2.5 }, ne: { tex: 'crateG', w: 2.4, h: 2.4 } }
  });
  stairs('stair3', [20, 10, 22.4, 13.6], 's', 0, 6, { wall: 'stairSide', floorTex: 'grate', ceilingTex: 'ceilGrid', headroom: 3 });

  // up to the crew deck
  stairs('stair1', [-6, 6, -3.6, 9.6], 's', 0, 6, { wall: 'stairSide', floorTex: 'grate', ceilingTex: 'ceilGrid', headroom: 3 });
  room('upper hall', [-6, 9.6, 6, 12], { floor: crew, ceiling: crew + 3, ...hall,
    deco: [
      { side: 'n', from: -3.2, to: -2, tex: 'locker', h: 3 },
      { side: 's', from: -5, to: -3, tex: 'monitor', h: 3 },
      { side: 's', from: 2, to: 4, tex: 'comp1', h: 3 }
    ] });
  room('bunks door', [-1.6, 9.2, 0, 9.6], { floor: crew, ceiling: crew + 2.5, ...door });
  area('bunk room', [-3.4, 5.4, 2.4, 9.2], {
    floor: crew, ceiling: crew + 3, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil',
    blocks: [
      { name: 'bunks', rect: [-3.4, 5.4, 2.4, 6.4], top: 0.9, wall: 'bunk', w: 1.93, topTex: 'deck' }
    ],
    deco: [
      { side: 'w', from: 6.6, to: 9, tex: 'locker', w: 1.2, h: 3 },
      { side: 'e', from: 6.8, to: 8.8, tex: 'locker', w: 1.2, h: 3 }
    ]
  });
  room('mess door', [-0.8, 12, 0.8, 12.4], { floor: crew, ceiling: crew + 2.5, ...door });
  area('mess', [-4, 12.4, 4, 18.4], {
    floor: crew, ceiling: crew + 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil',
    blocks: [
      { name: 'mess counter', rect: [-4, 17.6, 4, 18.4], top: 1, wall: 'bunk', w: 1.6, h: 1, topTex: 'floor' }
    ],
    deco: [
      { side: 'w', from: 14, to: 16, tex: 'monitor', h: 3 },
      { side: 'e', from: 14, to: 16, tex: 'monitor', h: 3 },
      { side: 'n', from: -3.5, to: -3, tex: 'strip', h: 3 },
      { side: 'n', from: 3, to: 3.5, tex: 'strip', h: 3 }
    ]
  });
  room('med bay door', [6, 10, 6.4, 11.6], { floor: crew, ceiling: crew + 2.5, ...door });
  area('med bay', [6.4, 9.4, 12.4, 14.4], {
    floor: crew, ceiling: crew + 3, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil',
    blocks: [
      { name: 'med beds', rect: [11.2, 9.4, 12.4, 14.4], top: 0.8, wall: 'bunk', w: 1.67, h: 0.8, topTex: 'deck' }
    ],
    deco: [
      { side: 's', from: 10.4, to: 10.9, tex: 'strip', h: 3 },
      { side: 'n', from: 7.4, to: 9.4, tex: 'comp1', h: 3 }
    ]
  });

  // the crew deck's aft end: from the top of stair3 west along the aft hall, round a curve to the
  // med bay's south side
  room('stair3 head', [20, 13.6, 22.4, 18.8], { floor: crew, ceiling: crew + 3, wall: 'stairSide', floorTex: 'grate', ceilingTex: 'ceilGrid' });
  room('aft hall', [12, 16.8, 20, 18.8], { floor: crew, ceiling: crew + 3, ...hall,
    deco: [
      { side: 'n', from: 14, to: 16, tex: 'locker', h: 3 },
      { side: 's', from: 15.5, to: 17.5, tex: 'comp1', h: 3 }
    ] });
  curvedHall(lib, 'med bend', 12, 14.8, 2, 4, 90, 180, 3, {
    floor: crew, ceiling: crew + 3, ...hall, tile: [1.4, 3]
  });
  room('med aft door', [8.2, 14.4, 9.8, 14.8], { floor: crew, ceiling: crew + 2.5, ...door });

  // up to the bridge, over the cargo bay
  room('stair2 foot', [2.8, 7.2, 5.2, 9.6], { floor: crew, ceiling: crew + 3, wall: 'stairSide', floorTex: 'grate', ceilingTex: 'ceilGrid' });
  stairs('stair2', [2.8, 3.6, 5.2, 7.2], 'n', crew, 6, { wall: 'stairSide', floorTex: 'grate', ceilingTex: 'ceilGrid', headroom: 3 });
  room('bridge hall', [2.8, -1.6, 5.2, 3.6], { floor: bridgeFloor, ceiling: bridgeFloor + 3, ...hall,
    deco: [{ side: 'w', from: 0, to: 2, tex: 'comp1', h: 3 }] });
  room('bridge door', [3.2, -2, 4.8, -1.6], { floor: bridgeFloor, ceiling: bridgeFloor + 2.5, ...door });
  // edges from the back wall clockwise: 1 and 5 the sides (banks of displays, two high), 2 and 4
  // the angled consoles, 3 the window
  const fit = { verticalAnchor: 'bottom', horizontalAnchor: 'start' };
  const console = { wallTexture: 'console', wallTileWidth: 2.121, wallTileHeight: 3, wallTextureFit: fit };
  const displays = { wallTexture: 'displays', wallTileWidth: 1.625, wallTileHeight: 1.5, wallTextureFit: fit };
  poly('bridge', [[-5, -2], [5, -2], [5, -8.5], [3.5, -10], [-3.5, -10], [-5, -8.5]], {
    floor: bridgeFloor, ceiling: bridgeFloor + 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil',
    edges: [
      { index: 1, ...displays },
      { index: 2, ...console },
      { index: 3, openingBottom: bridgeFloor + 1, openingTop: bridgeFloor + 2.5, glassTexture: 'glass' },
      { index: 4, ...console },
      { index: 5, ...displays }
    ]
  });

  return shipLevel(lib, {
    title: 'THE FREIGHTER',
    objective: 'Clear the freighter of drones, then get back to your shuttle on the launch pad',
    defaults: { wallTileWidth: 2.5, wallTileHeight: 2.5, floorTileSize: 2, ceilingTileSize: 2 },
    textures: {
      glass: 'glass',
      hull: 'tile319', wall: 'tile186', trim: 'tile197', stairSide: 'tile181', hazard: 'tile30',
      hatch: 'bigdoor22', crateG: 'bigdoor5',
      pipes: 'tile505', pump: 'tile504', core: 'lightsquare2',
      strip: 'lightstripe2', comp1: 'tile210', monitor: 'monitor',
      locker: 'tile151', bunk: 'tile152',
      console: 'targcomp', displays: 'tile222',
      deck: 'tile189', floor: 'tile1510', pad: 'tile138', grate: 'tile105', ceilGrid: 'tile167', lightCeil: 'lightile15'
    },
    // your shuttle on the pad, nose out to space (nothing stops you walking through it: walking
    // onto the pad once the drones are down ends the level)
    props: [{ model: 'starfighter', x: 0, z: -18.5, yaw: 0, lift: 0.45 }],
    player: { x: 8.6, z: -5, heading: 90 },
    exit: 'launch pad',
    ambient: { color: '8090B0', intensity: 0.28 },
    lights: [
      { x: 0, y: 6, z: -5, radius: 12, color: '8CA8E0', intensity: 0.55 },
      { x: 0, y: 6, z: -17, radius: 18, color: 'C0D0FF', intensity: 0.8 },
      { x: 8, y: 2.5, z: -5, radius: 6, color: 'FFFFFF', intensity: 0.8 },
      { x: 4, y: 2.6, z: 3, radius: 9, color: 'B0C8FF', intensity: 0.9 },
      { x: 10.6, y: 4.5, z: 4.4, radius: 12, color: 'FFA040', intensity: 1.2 },
      // the engine core's glow
      { x: 12.6, y: 3, z: 2.4, radius: 7, color: '60E0FF', intensity: 1.3 },
      { x: -4.8, y: 4, z: 8, radius: 8, color: 'B0C8FF', intensity: 0.8 },
      { x: 0, y: 6, z: 10.8, radius: 10, color: 'B0C8FF', intensity: 0.9 },
      { x: -0.5, y: 6, z: 7.3, radius: 7, color: 'FFD8A0', intensity: 0.8 },
      { x: 0, y: 6, z: 15.4, radius: 9, color: 'FFD8A0', intensity: 0.9 },
      { x: 9.4, y: 6, z: 11.9, radius: 8, color: 'C0FFF0', intensity: 0.9 },
      { x: 4, y: 7, z: 4.5, radius: 8, color: 'B0C8FF', intensity: 0.8 },
      { x: 0, y: 9.8, z: -6, radius: 8, color: 'FF3828', intensity: 1.3 },
      // the silo and its bend
      { x: -11.4, y: 5, z: -4.8, radius: 9, color: 'FFC070', intensity: 0.9 },
      { x: -9.6, y: 2.5, z: 3.8, radius: 6, color: 'B0C8FF', intensity: 0.8 },
      // the aft hold, its stair and the aft hall
      { x: 22, y: 4.5, z: 4.5, radius: 11, color: '90E0C0', intensity: 0.9 },
      { x: 21.2, y: 4.5, z: 14.5, radius: 7, color: 'B0C8FF', intensity: 0.8 },
      { x: 16, y: 6, z: 17.8, radius: 7, color: 'B0C8FF', intensity: 0.9 },
      { x: 10.2, y: 6, z: 16.6, radius: 6, color: 'C0FFF0', intensity: 0.8 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: 3.8, z: -3.2, floor: 7 },
      { type: 'ammo', x: 5.2, z: -8.6 },
      { type: 'health', x: 7, z: 7.6 },
      { type: 'health', x: -3, z: 14.5, floor: 3.5 },
      { type: 'regen', x: 8.5, z: 9.8, floor: 3.5 },
      { type: 'ammo', x: -4, z: -3, floor: 7 },
      // guns, and boxes of one gun's ammo
      { type: 'weapon', weapon: 'shotgun', x: 0, z: -3 },
      { type: 'ammo', weapon: 'shotgun', x: 10, z: 3 },
      { type: 'health', x: -14.5, z: -4.8 },
      { type: 'ammo', x: -9.4, z: 3.2 },
      { type: 'ammo', weapon: 'shotgun', x: 26, z: 4.5 },
      { type: 'health', x: 18.5, z: 17.8, floor: 3.5 }
    ],
    drones: [
      { x: -3, y: 2.5, z: -6 },
      { x: 3, y: 4, z: -3 },
      { x: -5, y: 2, z: -18 },
      { x: 10, y: 2, z: 3 },
      { x: 13, y: 3, z: 6.5 },
      { x: -2, y: 1.6, z: 4.8 },
      { x: 3, y: 5.2, z: 10.8 },
      { x: -1, y: 5.2, z: 7 },
      { x: -2, y: 5.2, z: 16 },
      { x: 2.5, y: 5.2, z: 14 },
      { x: 10, y: 5.2, z: 12 },
      { x: -2, y: 8.8, z: -6 },
      { x: 2.5, y: 8.8, z: -4 },
      { x: -10, y: 3, z: -7 },
      { x: -13, y: 2.2, z: -2.5 },
      { x: -8.4, y: 1.6, z: 4.4 },
      { x: 20, y: 2.5, z: 2 },
      { x: 24.5, y: 3, z: 7 },
      { x: 15, y: 5.2, z: 17.8 }
    ],
    tour: [
      [8.6, -5, 90, 0], [5, -5, 90, 1.5], [0, -4, 90, 2], [0, -4, 0, 1.5], [0, -10.5, 0, 2.5], [0, -14, 0, 2],
      [0, -14, 180, 2], [0, -4.8, 180, 3.5], [0, -4.8, 90, 1], [-11.4, -4.8, 90, 4], [-11.4, -4.8, 180, 1.5],
      [-11.4, 1.4, 180, 2.5], [-9.7, 3.9, -145, 1.5], [-6.4, 5, -108, 1.5], [-4.8, 4.8, -90, 1], [4, 4.8, -90, 3.5],
      [4, 4.8, 0, 1], [4, 2.8, 0, 1], [4, 2.8, -90, 1], [8, 2.8, -90, 1.5], [12, 5.2, -90, 1.5],
      [22, 5.2, -90, 3.5], [22, 5.2, 0, 1.5], [22, 5.2, 180, 2], [21.2, 8, 180, 1.5], [21.2, 13.6, 180, 2],
      [21.2, 17.8, 180, 1.5], [21.2, 17.8, 90, 1], [12.6, 17.8, 90, 3], [9.9, 16.9, 72, 1.2], [9, 14.8, 22, 1.2],
      [9, 12.4, 0, 1.2], [9, 12.4, 90, 1], [6.6, 10.8, 90, 1.5], [4, 10.8, 90, 1], [-0.8, 10.8, 90, 2],
      [0, 10.8, 180, 1], [0, 15, 180, 2.5], [0, 15, 0, 2], [-0.8, 10.8, 0, 2], [-0.8, 7.5, 0, 2], [-0.8, 7.5, 180, 2],
      [-0.8, 10.8, 180, 2], [-0.8, 10.8, -90, 1], [4, 10.8, -90, 2], [4, 10.8, 0, 1], [4, 8, 0, 1.5], [4, 3, 0, 3],
      [4, -3, 0, 3], [0, -6, 45, 2.5], [0, -8, 0, 2], [0, -8, 0, 3]
    ]
  });
};
