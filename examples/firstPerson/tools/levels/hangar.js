// Level 2: the Meridian's docking hangar. You step off your shuttle (the starfighter model) in
// its octagonal docking bay, open to space behind a railing, and up the docking tube into the
// hangar: a loading platform by the west wall, a crate stack, a gantry along the north wall up a
// stairwell, the control room behind it looking down through its windows, a cargo store off the
// west side with a round fuel depot past it and a curved hall back into the hangar, and a
// corridor to the freight lift (the exit). Props sit against the walls: one in the middle of a
// room cuts it into four rooms, which the walls stage pays for in every frame that sees them.
const { shipLevel, curvedHall, roundRoom } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, stairs, poly } = lib;
  const hangarCeiling = 7;
  const gantryTop = 3;
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceilGrid' };

  // the docking bay: an octagon (a middle area round the shuttle's plinth and an angled wing
  // either side), its south side open to space behind a railing
  const bay = { floor: 0, ceiling: 6, wall: 'wall', floorTex: 'deck', ceilingTex: 'ceilGrid', tile: [2.5, 3] };
  area('docking bay', [-3, 7.4, 5.4, 19.4], {
    ...bay,
    sides: { s: { openingBottom: 1 } },
    blocks: [
      // under your shuttle: solid, so nothing walks or flies through the model
      { name: 'shuttle plinth', rect: [-2, 11.4, 4.4, 16.8], top: 0.2, wall: 'hazard', w: 2, h: 0.2, topTex: 'crateTop', properties: { solid: true } }
    ],
    deco: [
      { side: 'n', from: -2.4, to: -1.9, tex: 'strip', h: 6 },
      { side: 'n', from: 4.3, to: 4.8, tex: 'strip', h: 6 }
    ]
  });
  poly('bay west', [[-3, 7.4], [-3, 19.4], [-6, 16.4], [-6, 10.4]], { ...bay,
    edges: [{ index: 2, wallTexture: 'comp1' }, { index: 3, wallTexture: 'hatch' }] });
  poly('bay east', [[5.4, 7.4], [8.4, 10.4], [8.4, 16.4], [5.4, 19.4]], { ...bay,
    edges: [{ index: 0, wallTexture: 'strip' }, { index: 1, wallTexture: 'hatch' }] });
  room('space south', [-30, 19.4, 32, 60], { floor: -20, ceiling: 20, sky: true, space: true });
  room('bay hatch', [0.4, 7, 2.0, 7.4], { floor: 0, ceiling: 2.5, ...door });
  room('docking tube', [0, 0, 2.4, 7], { floor: 0, ceiling: 2.8, wall: 'ribs', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [1.2, 2.8] });
  room('tube door', [0.4, -0.4, 2.0, 0], { floor: 0, ceiling: 2.5, ...door });

  area('hangar', [-8, -14.4, 8, -0.4], {
    floor: 0, ceiling: hangarCeiling, sky: true, wall: 'wall', floorTex: 'deck', tile: [2.5, 2.5],
    blocks: [
      { name: 'gantry', rect: [-8, -14.4, 8, -12], top: gantryTop, wall: 'hazard', w: 2, topTex: 'deck' },
      { name: 'loading platform', rect: [-6.6, -9.8, -2.2, -3.2], top: 0.5, wall: 'hazard', w: 2, h: 0.5, topTex: 'crateTop' },
      { name: 'crates', rect: [6.8, -1.6, 8, -0.4], top: 1.2, wall: 'crateG', topTex: 'crateTop' },
      { name: 'crate stack', rect: [6.8, -2.8, 8, -1.6], top: 2.4, wall: 'crateY', w: 1.2, h: 1.2, topTex: 'crateTop' }
    ],
    deco: [
      // light strips up the walls, between the panels
      { side: 's', from: -5, to: -4.5, tex: 'strip', h: 7 },
      { side: 's', from: 4.5, to: 5, tex: 'strip', h: 7 },
      { side: 'w', from: -11, to: -10.5, tex: 'strip', h: 7 }
    ]
  });
  // the stairwell up to the gantry, behind the hangar's east wall
  room('stairwell door', [8, -6.8, 8.4, -5.2], { floor: 0, ceiling: 2.6, ...door });
  room('stairwell foot', [8.4, -7, 10.4, -5], { floor: 0, ceiling: 3, wall: 'stairSide', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [2, 2] });
  stairs('gantry stairs', [8.4, -12, 10.4, -7], 'n', 0, 6, { wall: 'stairSide', floorTex: 'grate', ceilingTex: 'ceilGrid', headroom: 3, tile: [2, 2] });
  room('stairwell head', [8.4, -14.4, 10.4, -12], { floor: gantryTop, ceiling: gantryTop + 3, wall: 'stairSide', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [2, 2] });
  room('gantry door', [8, -14, 8.4, -12.4], { floor: gantryTop, ceiling: gantryTop + 2.6, ...door });

  // the control room, looking down over the gantry through two windows either side of its door
  area('control room', [-3, -18.8, 3, -14.4], {
    floor: gantryTop, ceiling: gantryTop + 2.8, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 2.8],
    blocks: [
      { name: 'console', rect: [-2.4, -18.8, 2.4, -18], top: 1, wall: 'console', w: 1.6, topTex: 'crateTop' }
    ],
    deco: [
      { side: 's', from: -3, to: -0.8, openingBottom: gantryTop + 0.9, openingTop: gantryTop + 2.3, glassTexture: 'glass' },
      { side: 's', from: -0.8, to: 0.8, openingTop: gantryTop + 2.4 },
      { side: 's', from: 0.8, to: 3, openingBottom: gantryTop + 0.9, openingTop: gantryTop + 2.3, glassTexture: 'glass' },
      { side: 'w', from: -18.8, to: -16.8, tex: 'comp2', h: 2.8 }
    ]
  });
  room('control door', [3, -17.4, 3.4, -15.8], { floor: gantryTop, ceiling: gantryTop + 2.5, ...door });
  room('service corridor', [3.4, -17.6, 10, -15.6], { floor: gantryTop, ceiling: gantryTop + 2.8, wall: 'ribs', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [1.2, 2.8],
    deco: [{ side: 'n', from: 6, to: 8, tex: 'comp1', h: 2.8 }] });
  room('freight lift', [10, -17.6, 12.6, -15.6], { floor: gantryTop, ceiling: gantryTop + 2.8, wall: 'liftWall', floorTex: 'pad', ceilingTex: 'lightCeil', tile: [1.3, 2.8] });

  // the cargo store, off the hangar's west side
  room('store door', [-8.4, -2.8, -8, -1.2], { floor: 0, ceiling: 2.6, ...door });
  area('cargo store', [-12.4, -4.4, -8.4, -0.4], {
    floor: 0, ceiling: 3, wall: 'trim', floorTex: 'deck', ceilingTex: 'ceilGrid', tile: [2, 3],
    blocks: [
      { name: 'rack', rect: [-12, -0.8, -9.6, -0.4], top: 2.2, wall: 'shelf', w: 1.1, topTex: 'crateTop' }
    ]
  });
  // the fuel depot past it: twelve-sided
  room('depot door', [-12.8, -3.2, -12.4, -1.6], { floor: 0, ceiling: 2.6, ...door });
  roundRoom(lib, 'fuel depot', -18.8, -2.4, 6, 12, {
    floor: 0, ceiling: 5, wall: 'trim', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [2, 2.5]
  });
  // and a curved hall from the store's north side round into the hangar's west side
  room('bend door', [-12, -4.8, -10.4, -4.4], { floor: 0, ceiling: 2.6, ...door });
  curvedHall(lib, 'west bend', -8.4, -4.8, 2, 3.6, 180, 270, 4, {
    floor: 0, ceiling: 2.8, wall: 'ribs', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [1.2, 2.8]
  });
  room('bend hangar door', [-8.4, -8.4, -8, -6.8], { floor: 0, ceiling: 2.6, ...door });

  return shipLevel(lib, {
    title: 'DOCKING HANGAR',
    objective: 'Clear the hangar, then take the freight lift',
    defaults: { wallTileWidth: 2.5, wallTileHeight: 2.5, floorTileSize: 2, ceilingTileSize: 2 },
    textures: {
      glass: 'glass',
      wall: 'tile186', trim: 'tile197', ribs: 'tile154', hazard: 'tile30', stairSide: 'tile181',
      hatch: 'bigdoor22', crateG: 'bigdoor5', crateY: 'bigdoor7', crateTop: 'tile164',
      deck: 'tile189', floor: 'tile1510', grate: 'tile105', ceilGrid: 'tile167', lightCeil: 'lightile15',
      comp1: 'tile210', comp2: 'tile211', console: 'tile214', shelf: 'tile217',
      liftWall: 'tile339', pad: 'teleport_light', strip: 'lightstripe2'
    },
    // your shuttle, nose to space, on its plinth in the docking bay; you start beside it
    props: [{ model: 'starfighter', x: 1.2, z: 13.5, yaw: 180, lift: 0.4 }],
    player: { x: -4.2, z: 13.2, heading: -20 },
    exit: 'freight lift',
    ambient: { color: '8090B0', intensity: 0.42 },
    lights: [
      { x: 1.2, y: 5, z: 13.4, radius: 11, color: 'CFE0FF', intensity: 1.2 },
      { x: 1.2, y: 2, z: 19, radius: 6, color: '6080FF', intensity: 0.9 },
      { x: -18.8, y: 4, z: -2.4, radius: 9, color: 'FFB060', intensity: 1.2 },
      { x: -10, y: 2.4, z: -7.6, radius: 5, color: '8CA8E0', intensity: 1.0 },
      { x: 1.2, y: 2.6, z: 3.5, radius: 8, color: 'B0C8FF', intensity: 1.1 },
      { x: 0, y: 6, z: -7, radius: 15, color: 'CFE0FF', intensity: 1.25 },
      { x: -5, y: 5, z: -2, radius: 10, color: 'B0C8FF', intensity: 0.9 },
      { x: 9.4, y: 4, z: -9.5, radius: 6, color: 'FFD8A0', intensity: 1.1 },
      { x: 0, y: 5.4, z: -16.5, radius: 8, color: 'FFD8A0', intensity: 1.2 },
      { x: -10.4, y: 2.6, z: -2.4, radius: 7, color: 'FFA040', intensity: 1.1 },
      { x: 6.5, y: 5.4, z: -16.6, radius: 7, color: '8CA8E0', intensity: 1.0 },
      { x: 11.3, y: 5.4, z: -16.6, radius: 6, color: '60FFB0', intensity: 1.3 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: -2.2, z: -17.2, floor: 3 },
      { type: 'ammo', x: -1.4, z: -9 },
      { type: 'key', color: 'red', x: -9.6, z: -3.6 },
      { type: 'health', x: 9.8, z: -5.6 },
      { type: 'health', x: -23.4, z: -2.4 },
      { type: 'ammo', x: -18.8, z: 0.4 },
      { type: 'regen', x: 6.5, z: -17.2, floor: 3 },
      { type: 'ammo', x: 2.4, z: -17.4, floor: 3 },
      // guns, and boxes of one gun's ammo
      { type: 'weapon', weapon: 'rifle', x: 0, z: -6 },
      { type: 'ammo', weapon: 'shotgun', x: 1.2, z: 3.5 }
    ],
    // the gantry, and the control room and freight lift past it, need the red keycard
    doors: [{ room: 'gantry door', key: 'red' }],
    drones: [
      { x: 0, y: 2.2, z: -6 },
      { x: 3, y: 0.75, z: -9.6, type: 'heavy' },
      { x: -5, y: 4, z: -2 },
      { x: -4, y: 4.8, z: -13.2 },
      { x: 3, y: 4.8, z: -13.2 },
      { x: -10, y: 1.6, z: -2.4, type: 'rammer' },
      { x: -21.6, y: 2.4, z: -5.4 },
      { x: -16, y: 2.4, z: 0.8 },
      { x: -10.4, y: 1.6, z: -6.8, type: 'rammer' },
      { x: 0, y: 4.8, z: -16 },
      { x: 8, y: 4.8, z: -16.6, type: 'rammer' }
    ],
    tour: [
      [-4.2, 13.2, -20, 0], [-4.2, 13.2, -150, 2], [-4.2, 13.2, -20, 2], [-4.2, 10.4, 0, 1], [1.2, 9, 0, 1.5], [1.2, 5.5, 0, 1.5], [1.2, -1.5, 0, 3], [1.2, -1.5, 60, 1.5],
      [-7.2, -2.2, 90, 3], [-10.4, -2.2, 90, 2], [-14, -2.4, 90, 2], [-14, -2.4, -90, 2], [-11.2, -2.2, 0, 1.5], [-11.2, -5.4, 0, 1.5],
      [-10, -7.6, -90, 2], [-7.2, -7.6, -90, 1.5], [-7.2, -2.2, -90, 2], [-1.4, -2.2, -90, 2.5], [-1.4, -10.4, 0, 3], [-1.4, -10.4, -90, 1.5], [6, -6, -90, 2.5],
      [9.4, -6, -90, 1.5], [9.4, -6, 0, 1], [9.4, -13.2, 0, 3], [9.4, -13.2, 90, 1.5], [0, -13.2, 90, 3.5], [0, -13.2, 0, 1],
      [0, -16.5, 0, 2], [0, -16.5, -90, 1.5], [6.5, -16.6, -90, 2.5], [11.3, -16.6, -90, 2], [11.3, -16.6, 90, 2]
    ]
  });
};
