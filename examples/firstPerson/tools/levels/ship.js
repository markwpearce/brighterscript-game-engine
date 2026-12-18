// Level 1: the freighter, a hauler from the Meridian's convoy that ARCHON's drones have taken.
// You land on its launch pad and walk a loop that ends back at the shuttle. Three stretches, each
// building from one drone a room to three and easing off after:
// - aft along the lower deck: from the pad into the cargo bay, east through the airlock, down the
//   service hall to the stores, the engine room (the shotgun's in its hall) and the octagonal
//   aft hold
// - up a flight from the hold to the crew deck: the aft hall, round a curve to the med bay, then
//   forward through the rec room and the officers' quarters to the upper hall (bunks, mess, and
//   up a flight to the bridge over the cargo bay, its window looking out over the launch pad).
//   The red keycard's in the mess.
// - down from the upper hall to the lower hall, west through the crane store and round a curved
//   hall to the round cargo silo, then along the silo hall and through its red-locked door back
//   into the cargo bay (the lock stops you starting the loop the wrong way round). The bay door
//   opens onto the pad, open to space behind a railing, where your shuttle waits; the pad is the
//   exit, across to the Meridian.
// Halls with doors or bends between rooms keep sight lines short. Props sit against the walls:
// one in the middle of a room cuts it into four rooms, which the walls stage pays for in every
// frame that sees them.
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
      { side: 'e', from: -6.4, to: -5.9, tex: 'strip', h: 7 },
      { side: 'e', from: -3.5, to: -3, tex: 'strip', h: 7 }
    ]
  });

  // the airlock, east of the bay, opens south onto the service hall
  room('airlock inner door', [6, -5.8, 6.4, -4.2], { floor: 0, ceiling: 2.5, ...door });
  room('airlock', [6.4, -7, 9.4, -3], {
    floor: 0, ceiling: 3, wall: 'trim', floorTex: 'grate', ceilingTex: 'lightCeil',
    deco: [{ side: 'e', from: -6, to: -4, tex: 'hatch', h: 3 }]
  });
  room('airlock door', [7.2, -3, 8.8, -2.6], { floor: 0, ceiling: 2.5, ...door });

  // stretch 1, aft along the lower deck: the service hall bends east to the stores, a hall on
  // to the engine room, and another to the aft hold
  room('service hall', [6.8, -2.6, 9.2, 4.2], { floor: 0, ceiling: 3, ...hall,
    deco: [{ side: 'w', from: -1, to: 1, tex: 'comp1', h: 3 }] });
  room('service hall east', [9.2, 1.8, 15.2, 4.2], { floor: 0, ceiling: 3, ...hall,
    deco: [{ side: 'n', from: 11, to: 13, tex: 'pipes', h: 2.5 }] });
  room('stores door', [15.2, 2.2, 15.6, 3.8], { floor: 0, ceiling: 2.5, ...door });
  area('stores', [15.6, -2, 25.6, 6], {
    floor: 0, ceiling: 4.5, wall: 'wall', floorTex: 'deck', ceilingTex: 'ceilGrid',
    blocks: [
      { name: 'stores crates', rect: [15.6, -2, 17.6, -0.8], top: 1.2, wall: 'crateG', topTex: 'deck' },
      { name: 'stores container', rect: [19.6, -2, 24.4, -0.8], top: 2.4, wall: 'hull', w: 2.4, topTex: 'deck' },
      { name: 'stores crate stack', rect: [24.4, 4.8, 25.6, 6], top: 2.4, wall: 'crateG', w: 1.2, h: 1.2, topTex: 'deck' }
    ],
    deco: [
      { side: 's', from: 17, to: 19, tex: 'pipes', h: 2.5 },
      { side: 's', from: 21, to: 21.5, tex: 'strip', h: 4.5 }
    ]
  });
  room('stores aft door', [25.6, -0.4, 26, 1.2], { floor: 0, ceiling: 2.5, ...door });
  room('engine hall', [26, -0.8, 33, 1.6], { floor: 0, ceiling: 3, ...hall,
    deco: [{ side: 's', from: 28.5, to: 30.5, tex: 'comp1', h: 3 }] });
  room('engine door', [33, -0.4, 33.4, 1.2], { floor: 0, ceiling: 2.5, ...door });
  area('engine room', [33.4, -2, 43.4, 6], {
    floor: 0, ceiling: 6, wall: 'trim', floorTex: 'grate', ceilingTex: 'ceilGrid', tile: [2.5, 3],
    blocks: [
      // the engine core, floor to ceiling
      { rect: [41.4, -2, 43.4, 0.8], wall: 'core', w: 2.8, h: 3 },
      { name: 'engine pump', rect: [39.8, 4.8, 42.2, 6], top: 2, wall: 'pump', w: 2.4, topTex: 'grate' },
      { name: 'engine tank', rect: [42.2, 4.8, 43.4, 6], top: 2.8, wall: 'pump', w: 1.2, h: 1.4, topTex: 'grate' }
    ],
    deco: [
      { side: 'n', from: 34.2, to: 41.4, tex: 'pipes', w: 2.4, h: 2.5 },
      { side: 'e', from: 0.8, to: 1.4, tex: 'strip', h: 6 },
      { side: 's', from: 34.8, to: 37.2, tex: 'pipes', h: 2.5 }
    ]
  });

  // the aft hold, an octagon at the end of the hold hall, and a flight up from it to the crew deck
  room('hold door', [43.4, 2, 43.8, 3.6], { floor: 0, ceiling: 2.8, ...door });
  room('hold hall', [43.8, 1.6, 50.8, 4], { floor: 0, ceiling: 3, ...hall,
    deco: [{ side: 'n', from: 46, to: 48, tex: 'monitor', h: 3 }] });
  room('hold hall door', [50.8, 2, 51.2, 3.6], { floor: 0, ceiling: 2.8, ...door });
  octagon(lib, 'aft hold', [51.2, -3, 63.2, 8], 3, {
    floor: 0, ceiling: 6, wall: 'wall', floorTex: 'deck', ceilingTex: 'ceilGrid', tile: [2.5, 3],
    sides: { e: { tex: 'hatch', w: 5, h: 5 }, n: { tex: 'pipes', h: 2.5 }, ne: { tex: 'crateG', w: 2.4, h: 2.4 } }
  });
  stairs('stair3', [57, 8, 59.4, 11.6], 's', 0, 6, { wall: 'stairSide', floorTex: 'grate', ceilingTex: 'ceilGrid', headroom: 3 });

  // stretch 2, forward along the crew deck: from the top of stair3 west along the aft hall, round
  // a curve to the med bay's south side, then the med hall, the rec room, the crew hall and the
  // officers' quarters to the upper hall
  room('stair3 head', [57, 11.6, 59.4, 16.8], { floor: crew, ceiling: crew + 3, wall: 'stairSide', floorTex: 'grate', ceilingTex: 'ceilGrid' });
  room('aft hall', [49.6, 14.8, 57, 16.8], { floor: crew, ceiling: crew + 3, ...hall,
    deco: [
      { side: 'n', from: 51.6, to: 53.6, tex: 'locker', h: 3 },
      { side: 's', from: 53, to: 55, tex: 'comp1', h: 3 }
    ] });
  curvedHall(lib, 'med bend', 49.6, 12.8, 2, 4, 90, 180, 3, {
    floor: crew, ceiling: crew + 3, ...hall, tile: [1.4, 3]
  });
  room('med aft door', [45.8, 12.4, 47.4, 12.8], { floor: crew, ceiling: crew + 2.5, ...door });
  area('med bay', [44, 7.4, 50, 12.4], {
    floor: crew, ceiling: crew + 3, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil',
    blocks: [
      { name: 'med beds', rect: [48.8, 7.4, 50, 12.4], top: 0.8, wall: 'bunk', w: 1.67, h: 0.8, topTex: 'deck' }
    ],
    deco: [
      { side: 's', from: 44.4, to: 44.9, tex: 'strip', h: 3 },
      { side: 'n', from: 46.4, to: 48.4, tex: 'comp1', h: 3 }
    ]
  });
  room('med bay door', [43.6, 8, 44, 9.6], { floor: crew, ceiling: crew + 2.5, ...door });
  room('med hall', [35.6, 7.6, 43.6, 10], { floor: crew, ceiling: crew + 3, ...hall,
    deco: [{ side: 's', from: 38.6, to: 40.6, tex: 'monitor', h: 3 }] });
  area('rec room', [27.6, 7, 35.6, 14], {
    floor: crew, ceiling: crew + 3, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil',
    blocks: [
      { name: 'rec bench', rect: [28.6, 7, 31.6, 7.8], top: 0.9, wall: 'bunk', w: 1.5, h: 0.9, topTex: 'floor' }
    ],
    deco: [
      { side: 'n', from: 32, to: 34, tex: 'monitor', h: 3 },
      { side: 's', from: 30, to: 32, tex: 'displays', w: 1.625, h: 1.5 },
      { side: 'w', from: 8, to: 10, tex: 'locker', h: 3 }
    ]
  });
  room('rec door', [27.2, 12.2, 27.6, 13.8], { floor: crew, ceiling: crew + 2.5, ...door });
  room('crew hall', [20, 12, 27.2, 14.4], { floor: crew, ceiling: crew + 3, ...hall,
    deco: [{ side: 'n', from: 22.5, to: 24.5, tex: 'comp1', h: 3 }] });
  area('officers\' quarters', [13.6, 8.4, 20, 14.4], {
    floor: crew, ceiling: crew + 3, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil',
    blocks: [
      { name: 'quarters bunks', rect: [13.6, 13.4, 17.6, 14.4], top: 0.9, wall: 'bunk', w: 2, topTex: 'deck' }
    ],
    deco: [
      { side: 'n', from: 15, to: 17.4, tex: 'locker', w: 1.2, h: 3 },
      { side: 'e', from: 9, to: 11, tex: 'monitor', h: 3 }
    ]
  });
  room('crew hall west', [6, 9.6, 13.6, 12], { floor: crew, ceiling: crew + 3, ...hall,
    deco: [{ side: 's', from: 8.5, to: 10.5, tex: 'locker', h: 3 }] });

  // the upper hall: bunks off its north side, the mess off its south, a flight up to the bridge
  // at its east end and one down to the lower hall at its west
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
  room('mess door', [-0.6, 12, 0.8, 12.4], { floor: crew, ceiling: crew + 2.5, ...door });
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

  // stretch 3, the lower deck's west side: from the foot of stair1 (the lower hall's a dead end
  // with a regen station) west through the crane store and round a curved hall to the cargo
  // silo, and along the silo hall to the bay
  room('lower hall', [2.8, 0.4, 5.2, 6], { floor: 0, ceiling: 3, ...hall,
    deco: [{ side: 'e', from: 4.2, to: 5.6, tex: 'comp1', h: 3 }] });
  room('lower hall west', [-6, 3.6, 2.8, 6], { floor: 0, ceiling: 3, ...hall,
    deco: [
      { side: 'n', from: -5, to: -3, tex: 'comp1', h: 3 },
      { side: 'n', from: 0, to: 0.5, tex: 'strip', h: 3 },
      { side: 's', from: -1, to: 1, tex: 'monitor', h: 3 }
    ] });
  room('silo bend door', [-6.4, 4.2, -6, 5.8], { floor: 0, ceiling: 2.5, ...door });
  room('west hall', [-13, 4.2, -6.4, 6.4], { floor: 0, ceiling: 3, ...hall,
    deco: [{ side: 'n', from: -11, to: -9, tex: 'pipes', h: 2.5 }] });
  area('crane store', [-19, 2.6, -13, 8.6], {
    floor: 0, ceiling: 5, wall: 'wall', floorTex: 'deck', ceilingTex: 'ceilGrid',
    blocks: [
      { name: 'crane crates', rect: [-19, 2.6, -17.8, 3.8], top: 1.2, wall: 'crateG', topTex: 'deck' },
      { name: 'crane container', rect: [-17.4, 7.4, -13, 8.6], top: 2.4, wall: 'hull', w: 2.4, topTex: 'deck' }
    ],
    deco: [
      { side: 'n', from: -16.5, to: -14.5, tex: 'pipes', h: 2.5 },
      { side: 'w', from: 7, to: 7.5, tex: 'strip', h: 5 }
    ]
  });
  curvedHall(lib, 'silo bend', -19, 0.6, 3.6, 5.8, 90, 180, 4, {
    floor: 0, ceiling: 3, ...hall, tile: [1.4, 3]
  });
  room('silo aft door', [-24.8, 0.2, -23.2, 0.6], { floor: 0, ceiling: 2.5, ...door });
  roundRoom(lib, 'cargo silo', -24, -4.8, 5, 12, {
    floor: 0, ceiling: 7, wall: 'trim', floorTex: 'deck', ceilingTex: 'ceilGrid', tile: [2, 3.5],
    sides: { w: { tex: 'pipes', h: 2.5 }, n: { tex: 'strip', h: 7 } }
  });
  room('silo hall door', [-19, -5.6, -18.6, -4], { floor: 0, ceiling: 2.5, ...door });
  room('silo hall', [-18.6, -6, -6.4, -3.6], { floor: 0, ceiling: 3, ...hall,
    deco: [
      { side: 'n', from: -15, to: -13, tex: 'comp1', h: 3 },
      { side: 's', from: -11, to: -9, tex: 'pipes', h: 2.5 }
    ] });
  room('silo door', [-6.4, -5.6, -6, -4], { floor: 0, ceiling: 2.8, ...door });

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
    props: [{ model: 'starfighter', x: 0, z: -18.5, yaw: 0, lift: 0.4 }],
    player: { x: 3.4, z: -15.5, heading: 180 },
    exit: 'launch pad',
    ambient: { color: '8090B0', intensity: 0.28 },
    lights: [
      { x: 0, y: 6, z: -5, radius: 12, color: '8CA8E0', intensity: 0.55 },
      { x: 0, y: 6, z: -17, radius: 18, color: 'C0D0FF', intensity: 0.8 },
      { x: 8, y: 2.5, z: -5, radius: 6, color: 'FFFFFF', intensity: 0.8 },
      { x: 4, y: 2.6, z: 3, radius: 9, color: 'B0C8FF', intensity: 0.9 },
      // stretch 1: the service hall, the stores, the engine hall, the engine room and its core's
      // glow, the hold hall and the hold
      { x: 8, y: 2.5, z: 2, radius: 7, color: 'B0C8FF', intensity: 0.8 },
      { x: 20.6, y: 4, z: 2, radius: 9, color: 'FFC070', intensity: 0.9 },
      { x: 29.5, y: 2.5, z: 0.4, radius: 6, color: 'B0C8FF', intensity: 0.8 },
      { x: 38.4, y: 4.5, z: 2, radius: 12, color: 'FFA040', intensity: 1.2 },
      { x: 40.4, y: 3, z: 0, radius: 7, color: '60E0FF', intensity: 1.3 },
      { x: 47.3, y: 2.5, z: 2.8, radius: 6, color: 'B0C8FF', intensity: 0.8 },
      { x: 57.2, y: 4.5, z: 2.5, radius: 11, color: '90E0C0', intensity: 0.9 },
      // stretch 2: stair3, the aft hall, the med bend and bay, the med hall, the rec room, the
      // crew hall, the quarters and the crew hall west
      { x: 58.2, y: 4.5, z: 12.5, radius: 7, color: 'B0C8FF', intensity: 0.8 },
      { x: 53, y: 6, z: 15.8, radius: 7, color: 'B0C8FF', intensity: 0.9 },
      { x: 47.8, y: 6, z: 14.6, radius: 6, color: 'C0FFF0', intensity: 0.8 },
      { x: 47, y: 6, z: 9.9, radius: 8, color: 'C0FFF0', intensity: 0.9 },
      { x: 39.6, y: 6, z: 8.8, radius: 6, color: 'B0C8FF', intensity: 0.8 },
      { x: 31.6, y: 6, z: 10.5, radius: 9, color: 'FFD8A0', intensity: 0.9 },
      { x: 23.6, y: 6, z: 13.2, radius: 6, color: 'B0C8FF', intensity: 0.8 },
      { x: 16.8, y: 6, z: 11.4, radius: 8, color: 'FFD8A0', intensity: 0.8 },
      { x: 9.8, y: 6, z: 10.8, radius: 6, color: 'B0C8FF', intensity: 0.8 },
      // the upper hall, bunks, mess, stairs and bridge
      { x: -4.8, y: 4, z: 8, radius: 8, color: 'B0C8FF', intensity: 0.8 },
      { x: 0, y: 6, z: 10.8, radius: 10, color: 'B0C8FF', intensity: 0.9 },
      { x: -0.5, y: 6, z: 7.3, radius: 7, color: 'FFD8A0', intensity: 0.8 },
      { x: 0, y: 6, z: 15.4, radius: 9, color: 'FFD8A0', intensity: 0.9 },
      { x: 4, y: 7, z: 4.5, radius: 8, color: 'B0C8FF', intensity: 0.8 },
      { x: 0, y: 9.8, z: -6, radius: 8, color: 'FF3828', intensity: 1.3 },
      // stretch 3: the west hall, the crane store, the silo bend, the silo and the silo hall
      { x: -9.7, y: 2.5, z: 5.3, radius: 6, color: 'B0C8FF', intensity: 0.8 },
      { x: -16, y: 4, z: 5.6, radius: 8, color: 'FFC070', intensity: 0.9 },
      { x: -22.2, y: 2.5, z: 3.8, radius: 6, color: 'B0C8FF', intensity: 0.8 },
      { x: -24, y: 5, z: -4.8, radius: 9, color: 'FFC070', intensity: 0.9 },
      { x: -12.5, y: 2.5, z: -4.8, radius: 7, color: 'B0C8FF', intensity: 0.8 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: 3.8, z: -3.2, floor: 7 },
      { type: 'ammo', x: -4, z: -3, floor: 7 },
      // stretch 1: the shotgun in the engine hall, past the bay and the stores
      { type: 'weapon', weapon: 'shotgun', x: 29.5, z: 0.4 },
      { type: 'health', x: 34.4, z: 5.2 },
      { type: 'ammo', weapon: 'shotgun', x: 37.4, z: -1.4 },
      { type: 'ammo', weapon: 'shotgun', x: 61.2, z: 2.5 },
      // stretch 2: a breather at the top of stair3, a regen station in the med bay
      { type: 'health', x: 58.2, z: 15.8, floor: 3.5 },
      { type: 'ammo', x: 58.2, z: 13, floor: 3.5 },
      { type: 'regen', x: 46, z: 7.8, floor: 3.5 },
      { type: 'ammo', weapon: 'shotgun', x: 14.4, z: 9.2, floor: 3.5 },
      { type: 'health', x: -3, z: 14.5, floor: 3.5 },
      { type: 'key', color: 'red', x: 3, z: 16.8, floor: 3.5 },
      // stretch 3: a breather at the foot of stair1, a regen station in the lower hall
      { type: 'health', x: -2, z: 4.8 },
      { type: 'ammo', x: -14, z: 3.4 },
      { type: 'regen', x: 4.9, z: 3.2 },
      { type: 'health', x: -27, z: -4.8 },
      { type: 'ammo', weapon: 'shotgun', x: -9, z: -4.8 },
      { type: 'ammo', x: 5.2, z: -8.6 }
    ],
    // the silo hall's door into the bay: the end of the loop
    doors: [{ room: 'silo door', key: 'red' }],
    // drones a room, start to exit: 1, 2, 2, 3 on the lower deck; 1, 1, 2, 2, 3 on the crew deck;
    // 1, 3 and 1 in the silo hall on the way back to the bay
    drones: [
      // stretch 1: the cargo bay, the stores, the engine room, the aft hold
      { x: 0, y: 3, z: -5 },
      { x: 21, y: 2, z: 2.4 },
      { x: 18, y: 2.2, z: 4 },
      { x: 36, y: 2, z: 2 },
      { x: 39, y: 3, z: 3.2 },
      { x: 55, y: 2.5, z: 0 },
      { x: 59, y: 3, z: 4 },
      { x: 56, y: 2.2, z: 5.6 },
      // stretch 2: the aft hall, the rec room, the quarters, the bridge, the mess
      { x: 52.5, y: 5.2, z: 15.8 },
      { x: 32, y: 5.4, z: 10.5 },
      { x: 17.6, y: 5.2, z: 10 },
      { x: 15, y: 5.4, z: 11.8 },
      { x: -2, y: 8.8, z: -6 },
      { x: 2.5, y: 8.8, z: -4 },
      { x: -2, y: 5.2, z: 16 },
      { x: 2.5, y: 5.2, z: 14 },
      { x: 0, y: 5.4, z: 15.5 },
      // stretch 3: the crane store, the silo, the silo hall
      { x: -16, y: 2, z: 5.6 },
      { x: -23, y: 3, z: -7 },
      { x: -26, y: 2.2, z: -2.5 },
      { x: -21.5, y: 2.5, z: -3.5 },
      { x: -12.5, y: 2, z: -4.8 }
    ],
    tour: [
      // off the pad into the bay, east through the airlock, down the service hall and aft through
      // the stores and the engine room
      [3.4, -15.5, 180, 0], [0, -11, 180, 2], [0, -5, 180, 2.5], [0, -5, -90, 1], [8, -5, -90, 3],
      [8, -5, 180, 1.5], [8, -2.6, 180, 1.5], [8, 3, 180, 2.5], [8, 3, -90, 1],
      [15.4, 3, -90, 3], [20.6, 3, -90, 2], [24, 0.4, -90, 1.5], [33.2, 0.4, -90, 3.5], [37, 0.8, -90, 1.5],
      [38, 2.8, -90, 1], [43.6, 2.8, -90, 2], [51, 2.8, -90, 3], [57.2, 2.8, -90, 2.5], [57.2, 2.8, 0, 1.5],
      // up stair3, the aft hall, round the med bend into the med bay
      [58.2, 5, 180, 2], [58.2, 11.6, 180, 2.5], [58.2, 15.8, 180, 1.5], [58.2, 15.8, 90, 1],
      [49.6, 15.8, 90, 3], [47.5, 14.9, 45, 1.2], [46.6, 12.8, 0, 1.2], [46.6, 8.8, 0, 1.5], [46.6, 8.8, 90, 1],
      // the med hall, the rec room, the crew hall, the quarters
      [43.6, 8.8, 90, 1.5], [35.6, 8.8, 90, 3], [31.6, 9.5, 90, 1.5], [28.8, 13, 90, 1.5], [20, 13, 90, 3],
      [16.8, 12.2, 90, 1.5], [15.6, 10.8, 90, 1], [6, 10.8, 90, 3],
      // up to the bridge and back
      [4, 10.8, 90, 1], [4, 10.8, 0, 1], [4, 8, 0, 1.5], [4, 3, 0, 3], [4, -3, 0, 3], [0, -6, 45, 2.5],
      [0, -6, 180, 1.5], [4, -3, 180, 2], [4, 3, 180, 3], [4, 8, 180, 3], [4, 10.8, 180, 1.5], [4, 10.8, 90, 1],
      // the mess, the bunks
      [0, 10.8, 180, 1.5], [0, 15, 180, 2.5], [0, 15, 0, 2], [0, 12.2, 0, 1.2], [-0.6, 10.8, 0, 1], [-0.6, 7.5, 0, 2],
      [-0.6, 7.5, 180, 2], [-0.6, 10.8, 180, 2], [-0.6, 10.8, 90, 1],
      // down stair1, west to the crane store, round the silo bend into the silo
      [-4.8, 10.8, 90, 1.5], [-4.8, 10.8, 0, 1], [-4.8, 6, 0, 3], [-4.8, 4.8, 0, 1], [-4.8, 4.8, 90, 1],
      [-13, 5.3, 90, 3], [-16, 5.3, 90, 1.5], [-19, 5.3, 90, 1.2], [-22.3, 3.9, 45, 1.5], [-23.7, 0.6, 0, 1.5],
      [-23.7, -3, 0, 1.5], [-24, -4.8, -90, 1.5],
      // along the silo hall into the bay, out onto the pad
      [-12.5, -4.8, -90, 3.5], [0, -4.8, -90, 3], [0, -4.8, 0, 1], [0, -10.5, 0, 2.5], [0, -14, 0, 2],
      [0, -14, 180, 2], [0, -8, 180, 2.5]
    ]
  });
};
