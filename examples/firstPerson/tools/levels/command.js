// Level 6: the command deck, in four stretches each behind a keycard door. Off the transit lift
// into the command corridor, a passage east to the briefing room, and on round a bend to a
// round observation lounge looking out on space (the red keycard). Back in the corridor, the red
// door opens a passage west to the armory; south of it, the security office, and west of that an
// octagonal war room (the blue keycard). Its blue door opens the officers' corridor, ramping up north to the
// officers' mess, and from it a curved hall round to the captain's ready room (the yellow
// keycard). Its yellow door opens the captain's passage, ramping back down east to the comms room, and north of
// that the bridge: consoles down both sides, windows across its front onto open space, and the
// captain's lift in the middle. Clear the deck and take the lift to win.
const { shipLevel, octagon, roundRoom, curvedHall } = require('../ship-objects.js');

module.exports = (lib) => {
  const { room, area, ramp } = lib;
  // the officers' deck, between the two ramps
  const officers = 1.5;
  const lift = { wall: 'liftWall', floorTex: 'pad', ceilingTex: 'lightCeil', tile: [1.3, 2.8] };
  const door = { wall: 'hazard', floorTex: 'grate', ceilingTex: 'ceil' };
  const hall = { floor: 0, ceiling: 2.8, wall: 'trim', floorTex: 'grate', ceilingTex: 'lightCeil', tile: [2, 2.8] };
  const officersHall = { ...hall, floor: officers, ceiling: officers + 2.8 };

  room('transit lift', [0, 0, 2, 2.6], { floor: 0, ceiling: 2.8, ...lift });
  room('lift door', [0.2, -0.4, 1.8, 0], { floor: 0, ceiling: 2.5, ...door });
  room('command corridor', [-0.6, -8, 2.6, -0.4], {
    floor: 0, ceiling: 3.2, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3.2],
    deco: [
      { side: 'w', from: -7.4, to: -6.8, tex: 'blue', h: 3.2 },
      { side: 'e', from: -7.4, to: -6.8, tex: 'blue', h: 3.2 },
      { side: 'n', from: -0.6, to: 2.6, tex: 'screen', h: 3.2 }
    ]
  });

  // east: a passage to the briefing room, and round a bend to the observation lounge
  room('east passage', [2.6, -5, 8.6, -3], hall);
  room('briefing door', [8.6, -4.8, 9, -3.2], { floor: 0, ceiling: 2.6, ...door });
  area('briefing room', [9, -7, 14.5, -1.4], {
    floor: 0, ceiling: 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3],
    blocks: [
      { name: 'briefing desk', rect: [13.3, -5.4, 14.5, -3], top: 0.9, wall: 'trim', w: 1.2, topTex: 'consoleTop' }
    ],
    deco: [
      { side: 'n', from: 10, to: 12, tex: 'screen', h: 3 },
      { side: 'e', from: -7, to: -5.4, tex: 'targ', h: 3 }
    ]
  });
  room('lounge passage', [11, -1.4, 13, 4.6], hall);
  room('lounge walk', [13, 2.6, 18.5, 4.6], hall);
  room('lounge door', [18.5, 2.8, 18.9, 4.4], { floor: 0, ceiling: 2.6, ...door });
  // twelve-sided, a window onto space
  roundRoom(lib, 'observation lounge', 23.3, 3.6, 4.4, 12, {
    floor: 0, ceiling: 4, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 4],
    sides: { e: { openingBottom: 0.8, openingTop: 3.4, glassTexture: 'glass' }, n: { tex: 'screen' }, s: { tex: 'blue' } }
  });
  room('space east', [27.7, -16, 50, 24], { floor: -20, ceiling: 20, sky: true, space: true });

  // west, behind the red door: the armory, the security office south of it, the war room west
  room('armory door', [-1, -4.8, -0.6, -3.2], { floor: 0, ceiling: 2.6, ...door });
  room('armory passage', [-7, -5, -1, -3], hall);
  area('armory', [-13, -7.4, -7, -1.4], {
    floor: 0, ceiling: 3, wall: 'trim', floorTex: 'grate', ceilingTex: 'ceil', tile: [2, 3],
    blocks: [
      { name: 'weapon rack', rect: [-13, -7, -12.2, -1.8], top: 2.2, wall: 'rack', w: 1.2, topTex: 'consoleTop' },
      { name: 'ammo crates', rect: [-8.6, -7.4, -7, -6.2], top: 1.2, wall: 'crate', topTex: 'consoleTop' }
    ],
    deco: [{ side: 'n', from: -12.2, to: -10.2, tex: 'locker', h: 3 }]
  });
  room('security passage', [-10, -1.4, -8, 4.6], { ...hall, ceiling: 3, tile: [2, 3] });
  room('security office', [-11, 4.6, -4, 9.6], {
    floor: 0, ceiling: 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'ceil', tile: [2, 3],
    deco: [
      { side: 'n', from: -7, to: -5, tex: 'screen', h: 3 },
      { side: 's', from: -9, to: -6, tex: 'console', h: 3 },
      { side: 'e', from: 5.6, to: 8.6, tex: 'locker', h: 3 }
    ]
  });
  room('war room hall', [-17, 6, -11, 8], hall);
  octagon(lib, 'war room', [-25, 3, -17, 11], 2.4, {
    floor: 0, ceiling: 3.5, wall: 'trim', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3.5],
    sides: { ne: { tex: 'screen' }, nw: { tex: 'screen' }, w: { tex: 'targ' }, s: { tex: 'console' }, se: { tex: 'blue' }, sw: { tex: 'blue' } }
  });

  // behind the blue door: the officers' corridor and a ramp up north to the mess, a curve round to the ready room
  room('officers door', [-21.8, 2.6, -20.2, 3], { floor: 0, ceiling: 2.6, ...door });
  room('officers corridor', [-22, 1, -20, 2.6], hall);
  ramp('officers ramp', [-22, -5.4, -20, 1], 'n', 0, officers, {
    ...hall, ceiling: 2.8, headroom: 2.8,
    deco: [{ side: 'e', from: -2, to: -1.4, tex: 'blue', h: 2.8 }]
  });
  room('officers mess', [-25, -11.4, -17, -5.4], {
    floor: officers, ceiling: officers + 3.2, wall: 'wall', floorTex: 'floor', ceilingTex: 'ceil', tile: [2, 3.2],
    deco: [
      { side: 'e', from: -10, to: -7, tex: 'locker', h: 3.2 },
      { side: 'w', from: -9.4, to: -7.4, tex: 'screen', h: 3.2 }
    ]
  });
  curvedHall(lib, 'officers bend', -17, -11.4, 3, 5, 180, 270, 4, officersHall);
  area('ready room', [-17, -19.4, -10, -13.4], {
    floor: officers, ceiling: officers + 3, wall: 'wall', floorTex: 'floor', ceilingTex: 'ceil', tile: [2, 3],
    blocks: [
      { name: 'chart table', rect: [-12.6, -19.4, -10, -18.6], top: 0.9, wall: 'trim', w: 1.2, topTex: 'consoleTop' }
    ],
    deco: [
      { side: 'n', from: -16, to: -14, tex: 'locker', h: 3 },
      { side: 'w', from: -19.4, to: -17.8, tex: 'targ', h: 3 }
    ]
  });

  // behind the yellow door: the captain's passage, a ramp down east to the comms room, and north to the bridge
  room('ready room door', [-12.8, -13.4, -11.2, -13], { floor: officers, ceiling: officers + 2.6, ...door });
  room("captain's passage", [-13, -13, -11, -11], officersHall);
  ramp("captain's ramp", [-11, -13, -5, -11], 'w', 0, officers, { ...hall, ceiling: 2.8, headroom: 2.8 });
  room('comms room', [-5, -14, 3, -9], {
    floor: 0, ceiling: 3.2, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2, 3.2],
    deco: [
      { side: 's', from: -4, to: -1, tex: 'console', h: 3.2 },
      { side: 'e', from: -13, to: -10, tex: 'screen', h: 3.2 }
    ]
  });
  room('bridge passage', [0, -20, 2, -14], hall);
  room('bridge door', [0.2, -20.4, 1.8, -20], { floor: 0, ceiling: 2.8, ...door });
  area('bridge', [-6, -31, 8, -20.4], {
    floor: 0, ceiling: 4.5, wall: 'wall', floorTex: 'floor', ceilingTex: 'lightCeil', tile: [2.25, 2.25],
    blocks: [
      { name: 'consoles west', rect: [-6, -28.4, -5.2, -23.4], top: 1, wall: 'console', w: 1.25, topTex: 'consoleTop' },
      { name: 'consoles east', rect: [7.2, -28.4, 8, -23.4], top: 1, wall: 'console', w: 1.25, topTex: 'consoleTop' },
      // the lift's shaft: a pillar, so the bridge cuts round it as it did round the old helm
      { name: 'lift shaft', rect: [0, -26.4, 2, -24.4], wall: 'liftWall', w: 1.3, h: 2.8 }
    ],
    deco: [
      { side: 'n', from: -4, to: 6, openingBottom: 1, openingTop: 3.8, glassTexture: 'glass' },
      // the wall either side of the windows
      { side: 'n', from: -6, to: -4, solid: true },
      { side: 'n', from: 6, to: 8, solid: true },
      { side: 's', from: -4, to: -3.4, tex: 'blue', h: 4.5 },
      { side: 's', from: 5.4, to: 6, tex: 'blue', h: 4.5 }
    ]
  });
  // the captain's lift in the shaft, open to the south (the bridge door) between two jambs
  room("captain's lift", [0, -26.4, 2, -24.4], {
    floor: 0, ceiling: 2.8, ...lift,
    sides: { n: { solid: true }, e: { solid: true }, w: { solid: true } },
    deco: [{ side: 's', from: 0, to: 0.2, solid: true }, { side: 's', from: 1.8, to: 2, solid: true }]
  });
  // open space past the windows (untextured, so the skybox shows)
  room('space north', [-30, -72, 32, -31], { floor: -20, ceiling: 20, sky: true, space: true });

  return shipLevel(lib, {
    title: 'COMMAND DECK',
    objective: "Clear the command deck, then take the captain's lift on the bridge",
    defaults: { wallTileWidth: 2.5, wallTileHeight: 2.5, floorTileSize: 2, ceilingTileSize: 2 },
    textures: {
      glass: 'glass',
      wall: 'tile328', trim: 'tile114', hazard: 'tile30', blue: 'light5', locker: 'tile151', rack: 'tile217',
      crate: 'bigdoor6', console: 'comp101', screen: 'comp100', targ: 'targcomp',
      floor: 'tile356', grate: 'tile105', ceil: 'tile167', lightCeil: 'lightile13', consoleTop: 'tile1510',
      liftWall: 'tile339', pad: 'teleport_light'
    },
    player: { x: 1, z: 1.6, heading: 0 },
    exit: "captain's lift",
    ambient: { color: '7080C0', intensity: 0.43 },
    lights: [
      { x: 1, y: 2.8, z: -4, radius: 9, color: '90A8FF', intensity: 1.1 },
      { x: 11.8, y: 2.6, z: -4.2, radius: 8, color: 'FFD8A0', intensity: 1.25 },
      { x: 13, y: 2.4, z: 3.6, radius: 6, color: '8CA8E0', intensity: 1.0 },
      { x: 23.3, y: 3.5, z: 3.6, radius: 8, color: '90A8FF', intensity: 1.2 },
      { x: -10, y: 2.6, z: -4.4, radius: 8, color: 'FF9050', intensity: 1.1 },
      { x: -7.5, y: 2.6, z: 7.1, radius: 7, color: '8CA8E0', intensity: 1.1 },
      { x: -21, y: 3, z: 7, radius: 8, color: 'FF9050', intensity: 1.2 },
      { x: -21, y: 4.1, z: -8.4, radius: 7, color: 'FFD8A0', intensity: 1.1 },
      { x: -19.8, y: 3.9, z: -14.2, radius: 6, color: '8CA8E0', intensity: 1.0 },
      { x: -13.5, y: 4.1, z: -16.4, radius: 7, color: 'FFD8A0', intensity: 1.2 },
      { x: -1, y: 2.8, z: -11.5, radius: 8, color: '90A8FF', intensity: 1.1 },
      // in front of the captain's lift, not over it: a light inside the shaft lights none of its faces
      { x: 1, y: 4, z: -23, radius: 13, color: '6080FF', intensity: 1.4 },
      { x: -4, y: 3.5, z: -30, radius: 7, color: 'FF3828', intensity: 1.25 },
      { x: 6, y: 3.5, z: -30, radius: 7, color: 'FF3828', intensity: 1.25 }
    ],
    pickups: [
      // the level's crew log (src/source/Comms/CrewLogs.bs)
      { type: 'log', x: 12.5, z: -6.2 },
      { type: 'health', x: 13, z: -2 },
      { type: 'ammo', weapon: 'shotgun', x: 10.4, z: -2.4 },
      { type: 'ammo', weapon: 'machinegun', x: 12, z: 0 },
      { type: 'key', color: 'red', x: 24.8, z: 1.6 },
      // the armory, past the red door
      { type: 'health', x: -11.4, z: -6.6 },
      { type: 'ammo', x: -8, z: -2.4 },
      { type: 'ammo', weapon: 'rifle', x: -11, z: -3 },
      { type: 'ammo', weapon: 'shotgun', x: -4.8, z: 8.8 },
      { type: 'key', color: 'blue', x: -21, z: 9.6 },
      { type: 'health', x: -19, z: 4.6 },
      // the officers' corridor, past the blue door
      { type: 'health', x: -21, z: 1.6 },
      { type: 'ammo', x: -21, z: -4.4, floor: 1.3 },
      { type: 'regen', x: -18, z: -11, floor: 1.5 },
      { type: 'ammo', weapon: 'rifle', x: -24, z: -6.4, floor: 1.5 },
      { type: 'key', color: 'yellow', x: -11, z: -14.2, floor: 1.5 },
      { type: 'ammo', weapon: 'shotgun', x: -16.4, z: -18.8, floor: 1.5 },
      // the captain's passage, past the yellow door
      { type: 'health', x: -8, z: -12, floor: 0.8 },
      { type: 'ammo', x: -6, z: -12 },
      { type: 'regen', x: -3, z: -13.6 },
      { type: 'ammo', weapon: 'machinegun', x: 2, z: -9.6 },
      { type: 'health', x: -4.5, z: -29.5 },
      { type: 'ammo', x: 6.5, z: -29.5 }
    ],
    // each stretch's keycard opens the next: red from the lounge, blue from the war room,
    // yellow from the ready room
    doors: [
      { room: 'armory door', key: 'red' },
      { room: 'officers door', key: 'blue' },
      { room: 'ready room door', key: 'yellow' }
    ],
    drones: [
      // the corridor, briefing room and lounge
      { x: 1, y: 2.2, z: -6.5 },
      { x: 10.5, y: 2.2, z: -5.5 },
      { x: 12.5, y: 2, z: -2.8, type: 'bobber' },
      { x: 12, y: 2, z: 1.6 },
      { x: 22, y: 2.6, z: 1.2, type: 'bobber' },
      { x: 25, y: 2.6, z: 6, type: 'gunner' },
      { x: 23.3, y: 1.6, z: 3.6, type: 'rammer' },
      // the armory, security office and war room
      { x: -10, y: 2.2, z: -4.4 },
      { x: -9, y: 2, z: 1.6, type: 'bobber' },
      { x: -6, y: 1.6, z: 7.6, type: 'rammer' },
      { x: -9.5, y: 2.2, z: 6, type: 'gunner' },
      { x: -21, y: 1.6, z: 7, type: 'striker' },
      { x: -19, y: 0.75, z: 9, type: 'heavy' },
      { x: -23, y: 2.4, z: 5, type: 'gunner' },
      // the officers' corridor, mess and ready room
      { x: -21, y: 2.6, z: -2 },
      { x: -23, y: 3.5, z: -9, type: 'bobber' },
      { x: -19, y: 3.1, z: -7.5, type: 'striker' },
      { x: -19.8, y: 3.5, z: -14.2, type: 'gunner' },
      { x: -12.5, y: 2.25, z: -16, type: 'spreader' },
      { x: -15, y: 3.1, z: -15, type: 'striker' },
      { x: -14, y: 3.7, z: -18, type: 'gunner' },
      // the captain's passage, comms room and bridge
      { x: -8, y: 2.5, z: -12 },
      { x: -3, y: 2.2, z: -11, type: 'gunner' },
      { x: 1.5, y: 1.6, z: -11.5, type: 'striker' },
      { x: 1, y: 2, z: -17 },
      { x: -3, y: 0.75, z: -26, type: 'spreader' },
      { x: 5, y: 0.75, z: -26, type: 'spreader' },
      { x: 1, y: 0.75, z: -22.4, type: 'heavy' }
    ],
    tour: [
      [1, 1.6, 0, 0], [1, -4, 0, 3], [1, -4, -90, 1.5], [8, -4, -90, 2.5], [11.8, -4, -90, 1.5], [12, -4, 180, 1.5],
      [12, 3.6, 180, 2.5], [12, 3.6, -90, 1.5], [18.7, 3.6, -90, 2.5], [23.3, 3.6, -90, 2],
      [23.3, 3.6, 0, 1.5], [23.3, 3.6, 180, 1.5], [23.3, 3.6, 90, 1.5],
      [12, 3.6, 90, 4], [12, 3.6, 0, 1.5], [12, -4, 0, 2.5], [12, -4, 90, 1.5], [1, -4, 90, 4],
      [-9, -4, 90, 3.5], [-9, -4, 180, 1.5], [-9, 7, 180, 4], [-9, 7, 90, 1.5], [-21, 7, 90, 4], [-21, 7, 0, 1.5],
      [-21, -8.4, 0, 5], [-21, -11.4, 0, 1], [-19.8, -14.2, -45, 1.5], [-17, -15.4, -90, 1.5], [-13.5, -15.4, -90, 1.5],
      [-12, -15.4, 180, 1.5], [-12, -12, 180, 1.5], [-12, -12, -90, 1], [1, -12, -90, 4], [1, -12, 0, 1.5],
      [1, -22.4, 0, 3.5], [1, -22.4, 60, 1.5], [1, -22.4, -60, 2],
      [4.5, -23, 0, 1.5], [4.5, -29, 0, 2], [4.5, -29, 90, 2]
    ]
  });
};
