// A small level for the helper tests: a corridor with a window, a room with a crate, stairs,
// a concave courtyard, a spawn and an exit.
module.exports = ({ room, area, stairs, poly, deco, sides, object, properties }) => {
  room('corridor', [0, 0, 2, -8], {
    floor: 0, ceiling: 3, wall: 'pipes', floorTex: 'plate',
    deco: [deco('e', -6, -4, { tex: 'panel', h: 3 })],
    sides: sides({ w: { openingBottom: 1, openingTop: 2 } })
  });
  area('store', [2, -2, 6, -6], {
    floor: 0, ceiling: 3, wall: 'pipes',
    blocks: [{ name: 'crate', rect: [4, -5, 5, -6], top: 1, wall: 'panel' }]
  });
  stairs('steps', [0, -8, 2, -10], 'n', 0, 2, { rise: 0.25, wall: 'pipes' });
  poly('yard', [[6, 0], [12, 0], [12, -6], [9, -3], [6, -6]], { floor: 0, ceiling: 5, sky: true, space: true });
  object('spawn', { name: 'start', x: 1, y: 0, z: -1, heading: 0 });
  object('exit', { room: 'yard', properties: { scene: 'next' } });
  properties({ title: 'Sample' });
  return {
    unitsPerMetre: 32,
    textures: { pipes: 'textures/pipes.png', plate: 'textures/plate.png', panel: 'textures/panel.png', unused: 'textures/unused.png' },
    defaults: { wallTileHeight: 2.5 }
  };
};
